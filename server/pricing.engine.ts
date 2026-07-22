import { RulesService } from "./rules.service";
import { TaxService } from "./tax.service";
import {
  PriceRequest,
  PriceResponse,
  PromoRule,
  RuleReason,
  AppliedRuleResult,
  ExcludedRuleResult,
  LineResult,
} from "./types";
import { MAX_STACKABLE_DISCOUNTS } from "./policy.config";

function fmt(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const DESCRIPTIONS: Record<PromoRule["type"], (r: any) => string> = {
  PERCENT_CATEGORY: (r) => `${r.percent}% off ${r.category}`,
  FIXED_ORDER: (r) =>
    `${fmt(r.amountCents)} off orders over ${fmt(r.minSubtotalCents)}`,
  BOGO: (r) =>
    `Buy ${r.buyQty} get ${r.getQty} free on ${r.discountPercent}% discount`,
  FREE_SHIPPING: (r) =>
    `Free shipping on orders over ${fmt(r.minSubtotalCents)}`,
};

const EXCLUSION_REASONS: Record<PromoRule["type"], (r: any) => string> = {
  PERCENT_CATEGORY: (r) =>
    `no items in cart belong to category "${r.category}"`,
  FIXED_ORDER: (r) =>
    `cart subtotal is below the minimum of ${fmt(r.minSubtotalCents)}`,
  BOGO: (r) => {
    const scope =
      "sku" in r.scope
        ? `SKU "${r.scope.sku}"`
        : `category "${r.scope.category}"`;
    return `insufficient eligible items (${scope}) for buy-${r.buyQty}-get-${r.getQty}`;
  },
  FREE_SHIPPING: (r) =>
    `cart subtotal is below the minimum of ${fmt(r.minSubtotalCents)}`,
};

export class PricingEngine {
  constructor(
    private readonly rulesService: RulesService,
    private readonly taxService: TaxService
  ) {}

  calculate(request: PriceRequest): PriceResponse {
    const lines: LineResult[] = request.cart.map((item) => ({
      sku: item.sku,
      category: item.category,
      unitPriceCents: item.unitPriceCents,
      qty: item.qty,
      lineSubtotalCents: item.unitPriceCents * item.qty,
    }));
    const subtotalCents = lines.reduce(
      (sum, l) => sum + l.lineSubtotalCents,
      0
    );

    const eligibleRules = this.filterEligibleRules(request.couponCodes);
    const appliedRules: AppliedRuleResult[] = [];
    const excludedRules: ExcludedRuleResult[] = [];

    for (const rule of eligibleRules) {
      const result = this.evaluateRule(
        rule,
        lines,
        subtotalCents,
        appliedRules
      );
      if (result.status === "applied") {
        appliedRules.push(result.result as AppliedRuleResult);
      } else {
        excludedRules.push(result.result as ExcludedRuleResult);
      }
    }

    const discountTotalCents = appliedRules.reduce(
      (sum, r) => sum + r.discountCents,
      0
    );
    const discountedSubtotalCents = subtotalCents - discountTotalCents;
    const taxCents = this.taxService.calculateTax(
      discountedSubtotalCents,
      request.region
    );

    return {
      lines,
      appliedRules,
      excludedRules,
      subtotalCents,
      discountTotalCents,
      discountedSubtotalCents,
      taxCents,
      totalCents: discountedSubtotalCents + taxCents,
      shippingWaived: appliedRules.some((r) => r.type === "FREE_SHIPPING"),
    };
  }

  private filterEligibleRules(couponCodes: string[]): PromoRule[] {
    const couponSet = new Set(couponCodes.map((c) => c.toUpperCase()));
    return this.rulesService
      .findAll()
      .filter(
        (rule) => !rule.requiresCode || couponSet.has(rule.code.toUpperCase())
      );
  }

  private evaluateRule(
    rule: PromoRule,
    lines: LineResult[],
    subtotalCents: number,
    appliedRules: AppliedRuleResult[]
  ): {
    status: "applied" | "excluded";
    result: AppliedRuleResult | ExcludedRuleResult;
  } {
    const exclusion = this.checkExclusion(rule, appliedRules);
    if (exclusion) {
      return { status: "excluded", result: { code: rule.code, ...exclusion } };
    }

    const discountCents = this.calculateDiscount(rule, lines, subtotalCents);
    const isFreeShipping = rule.type === "FREE_SHIPPING";

    if (discountCents > 0 || isFreeShipping) {
      return {
        status: "applied",
        result: {
          code: rule.code,
          type: rule.type,
          discountCents: isFreeShipping ? 0 : discountCents,
          description: DESCRIPTIONS[rule.type](rule),
        },
      };
    }

    return {
      status: "excluded",
      result: {
        code: rule.code,
        reason: "not_applicable_category",
        detail: EXCLUSION_REASONS[rule.type](rule),
      },
    };
  }

  private checkExclusion(
    rule: PromoRule,
    appliedRules: AppliedRuleResult[]
  ): { reason: RuleReason; detail: string } | null {
    if (rule.expiresAt && new Date(rule.expiresAt) < new Date()) {
      return { reason: "expired", detail: "coupon has expired" };
    }

    if (rule.requiresCode) {
      const usage = this.rulesService.getCouponUsage(rule.code);
      if (usage && usage.usageCount >= usage.usageLimit) {
        return { reason: "expired", detail: "coupon usage limit exhausted" };
      }
    }

    for (const applied of appliedRules) {
      if (rule.excludes.includes(applied.code)) {
        return {
          reason: "conflict",
          detail: `conflicts with applied rule ${applied.code}`,
        };
      }
    }

    if (rule.type !== "FREE_SHIPPING") {
      const monetaryCount = appliedRules.filter(
        (r) => r.type !== "FREE_SHIPPING"
      ).length;
      if (monetaryCount >= MAX_STACKABLE_DISCOUNTS) {
        return {
          reason: "cap_reached",
          detail: `stacking limit of ${MAX_STACKABLE_DISCOUNTS} reached`,
        };
      }
    }

    return null;
  }

  private calculateDiscount(
    rule: PromoRule,
    lines: LineResult[],
    subtotalCents: number
  ): number {
    switch (rule.type) {
      case "PERCENT_CATEGORY": {
        const eligible = lines.filter((l) => l.category === rule.category);
        return eligible.reduce(
          (sum, l) =>
            sum + Math.round((l.lineSubtotalCents * rule.percent) / 100),
          0
        );
      }
      case "FIXED_ORDER":
        return subtotalCents >= rule.minSubtotalCents ? rule.amountCents : 0;
      case "BOGO":
        return this.calcBogo(rule, lines);
      case "FREE_SHIPPING":
        return subtotalCents >= rule.minSubtotalCents ? 1 : 0;
      default:
        return 0;
    }
  }

  private calcBogo(
    rule: {
      scope: { sku: string } | { category: string };
      buyQty: number;
      getQty: number;
      discountPercent: number;
    },
    lines: LineResult[]
  ): number {
    const pool: { unitPriceCents: number; qty: number }[] = [];

    for (const line of lines) {
      const matches =
        "sku" in rule.scope
          ? line.sku === rule.scope.sku
          : line.category === rule.scope.category;
      if (matches) {
        pool.push({ unitPriceCents: line.unitPriceCents, qty: line.qty });
      }
    }

    pool.sort((a, b) => a.unitPriceCents - b.unitPriceCents);

    const totalEligible = pool.reduce((sum, p) => sum + p.qty, 0);
    const groupSize = rule.buyQty + rule.getQty;
    if (totalEligible < groupSize) return 0;

    const numGroups = Math.floor(totalEligible / groupSize);
    let freeItemsNeeded = numGroups * rule.getQty;

    let discountCents = 0;
    for (const item of pool) {
      if (freeItemsNeeded <= 0) break;
      const take = Math.min(item.qty, freeItemsNeeded);
      discountCents += Math.round(
        (take * item.unitPriceCents * rule.discountPercent) / 100
      );
      freeItemsNeeded -= take;
    }

    return discountCents;
  }
}
