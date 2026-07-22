import { RulesService } from './rules.service';
import { TaxService } from './tax.service';
import { PriceRequest, PriceResponse, PromoRule, AppliedRuleResult, ExcludedRuleResult, LineResult } from './types';
import { MAX_STACKABLE_DISCOUNTS } from './policy.config';

export class PricingEngine {
  constructor(
    private readonly rulesService: RulesService,
    private readonly taxService: TaxService,
  ) {}

  calculate(request: PriceRequest): PriceResponse {
    const lines: LineResult[] = request.cart.map((item) => ({
      sku: item.sku,
      category: item.category,
      unitPriceCents: item.unitPriceCents,
      qty: item.qty,
      lineSubtotalCents: item.unitPriceCents * item.qty,
    }));
    const subtotalCents = lines.reduce((sum, l) => sum + l.lineSubtotalCents, 0);

    const couponSet = new Set(request.couponCodes.map((c) => c.toUpperCase()));
    const allRules = this.rulesService.findAll();

    // Only evaluate rules the customer is eligible for
    const participatingRules = allRules.filter((rule) => {
      if (!rule.requiresCode) return true;
      return couponSet.has(rule.code.toUpperCase());
    });

    const appliedRules: AppliedRuleResult[] = [];
    const excludedRules: ExcludedRuleResult[] = [];

    for (const rule of participatingRules) {
      const eval_ = this.evaluateRule(rule, lines, subtotalCents, appliedRules);

      if (eval_.status === 'applied') {
        appliedRules.push(eval_.result as AppliedRuleResult);
      } else {
        excludedRules.push(eval_.result as ExcludedRuleResult);
      }
    }

    const discountTotalCents = appliedRules.reduce((sum, r) => sum + r.discountCents, 0);
    const discountedSubtotalCents = subtotalCents - discountTotalCents;
    const taxCents = this.taxService.calculateTax(discountedSubtotalCents, request.region);
    const shippingWaived = appliedRules.some((r) => r.type === 'FREE_SHIPPING');

    return {
      lines,
      appliedRules,
      excludedRules,
      subtotalCents,
      discountTotalCents,
      discountedSubtotalCents,
      taxCents,
      totalCents: discountedSubtotalCents + taxCents,
      shippingWaived,
    };
  }

  private evaluateRule(
    rule: PromoRule,
    lines: LineResult[],
    subtotalCents: number,
    appliedRules: AppliedRuleResult[],
  ): { status: 'applied' | 'excluded'; result: AppliedRuleResult | ExcludedRuleResult } {
    // 1. Expiration check
    if (rule.expiresAt && new Date(rule.expiresAt) < new Date()) {
      return {
        status: 'excluded',
        result: { code: rule.code, reason: 'expired', detail: 'coupon has expired' },
      };
    }

    // 2. Usage limit check
    if (rule.requiresCode) {
      const usage = this.rulesService.getCouponUsage(rule.code);
      if (usage && usage.usageCount >= usage.usageLimit) {
        return {
          status: 'excluded',
          result: { code: rule.code, reason: 'expired', detail: 'coupon usage limit exhausted' },
        };
      }
    }

    // 3. Conflict check — if any already-applied rule is in this rule's excludes
    for (const applied of appliedRules) {
      if (rule.excludes.includes(applied.code)) {
        return {
          status: 'excluded',
          result: {
            code: rule.code,
            reason: 'conflict',
            detail: `conflicts with applied rule ${applied.code}`,
          },
        };
      }
    }

    // 4. Stacking cap — only counts monetary discounts, not FREE_SHIPPING
    if (rule.type !== 'FREE_SHIPPING') {
      const monetaryDiscounts = appliedRules.filter((r) => r.type !== 'FREE_SHIPPING').length;
      if (monetaryDiscounts >= MAX_STACKABLE_DISCOUNTS) {
        return {
          status: 'excluded',
          result: { code: rule.code, reason: 'cap_reached', detail: `stacking limit of ${MAX_STACKABLE_DISCOUNTS} reached` },
        };
      }
    }

    // 5. Calculate discount
    const discountCents = this.calculateDiscount(rule, lines, subtotalCents);

    if (discountCents > 0 || rule.type === 'FREE_SHIPPING') {
      return {
        status: 'applied',
        result: {
          code: rule.code,
          type: rule.type,
          discountCents: rule.type === 'FREE_SHIPPING' ? 0 : discountCents,
          description: this.describeRule(rule),
        },
      };
    }

    return {
      status: 'excluded',
      result: {
        code: rule.code,
        reason: 'not_applicable_category',
        detail: this.describeNoMatch(rule),
      },
    };
  }

  private calculateDiscount(rule: PromoRule, lines: LineResult[], subtotalCents: number): number {
    switch (rule.type) {
      case 'PERCENT_CATEGORY':
        return this.calcPercentCategory(rule, lines);
      case 'FIXED_ORDER':
        return this.calcFixedOrder(rule, subtotalCents);
      case 'BOGO':
        return this.calcBogo(rule, lines);
      case 'FREE_SHIPPING':
        return this.calcFreeShipping(rule, subtotalCents);
      default:
        return 0;
    }
  }

  private calcPercentCategory(rule: { category: string; percent: number }, lines: LineResult[]): number {
    const eligible = lines.filter((l) => l.category === rule.category);
    return eligible.reduce((sum, l) => sum + Math.round(l.lineSubtotalCents * rule.percent / 100), 0);
  }

  private calcFixedOrder(rule: { minSubtotalCents: number; amountCents: number }, subtotalCents: number): number {
    return subtotalCents >= rule.minSubtotalCents ? rule.amountCents : 0;
  }

  private calcBogo(rule: { scope: { sku: string } | { category: string }; buyQty: number; getQty: number; discountPercent: number }, lines: LineResult[]): number {
    const pool: { unitPriceCents: number; qty: number }[] = [];

    for (const line of lines) {
      const matches =
        'sku' in rule.scope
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
      discountCents += Math.round(take * item.unitPriceCents * rule.discountPercent / 100);
      freeItemsNeeded -= take;
    }

    return discountCents;
  }

  private calcFreeShipping(rule: { minSubtotalCents: number }, subtotalCents: number): number {
    return subtotalCents >= rule.minSubtotalCents ? 1 : 0;
  }

  private describeRule(rule: PromoRule): string {
    switch (rule.type) {
      case 'PERCENT_CATEGORY':
        return `${rule.percent}% off ${rule.category}`;
      case 'FIXED_ORDER':
        return `$${(rule.amountCents / 100).toFixed(2)} off orders over $${(rule.minSubtotalCents / 100).toFixed(2)}`;
      case 'BOGO':
        return `Buy ${rule.buyQty} get ${rule.getQty} free on ${rule.discountPercent}% discount`;
      case 'FREE_SHIPPING':
        return `Free shipping on orders over $${(rule.minSubtotalCents / 100).toFixed(2)}`;
      default:
        return rule.code;
    }
  }

  private describeNoMatch(rule: PromoRule): string {
    switch (rule.type) {
      case 'PERCENT_CATEGORY':
        return `no items in cart belong to category "${rule.category}"`;
      case 'FIXED_ORDER':
        return `cart subtotal is below the minimum of $${(rule.minSubtotalCents / 100).toFixed(2)}`;
      case 'BOGO': {
        const scope = 'sku' in rule.scope ? `SKU "${rule.scope.sku}"` : `category "${rule.scope.category}"`;
        return `insufficient eligible items (${scope}) for buy-${rule.buyQty}-get-${rule.getQty}`;
      }
      case 'FREE_SHIPPING':
        return `cart subtotal is below the minimum of $${(rule.minSubtotalCents / 100).toFixed(2)}`;
      default:
        return 'not applicable';
    }
  }
}
