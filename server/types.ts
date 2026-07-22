export interface CartItem {
  sku: string;
  category: string;
  unitPriceCents: number;
  qty: number;
}

export type RuleReason = 'conflict' | 'cap_reached' | 'expired' | 'not_applicable_category';

interface BaseRule {
  code: string;
  requiresCode: boolean;
  excludes: string[];
  expiresAt: string | null;
}

export interface PercentCategoryRule extends BaseRule {
  type: 'PERCENT_CATEGORY';
  category: string;
  percent: number;
}

export interface FixedOrderRule extends BaseRule {
  type: 'FIXED_ORDER';
  minSubtotalCents: number;
  amountCents: number;
}

export interface BogoRule extends BaseRule {
  type: 'BOGO';
  scope: { sku: string } | { category: string };
  buyQty: number;
  getQty: number;
  discountPercent: number;
}

export interface FreeShippingRule extends BaseRule {
  type: 'FREE_SHIPPING';
  minSubtotalCents: number;
}

export type PromoRule = PercentCategoryRule | FixedOrderRule | BogoRule | FreeShippingRule;

export interface CouponUsage {
  code: string;
  usageLimit: number;
  usageCount: number;
}

export interface PriceRequest {
  cart: CartItem[];
  couponCodes: string[];
  region: string;
}

export interface LineResult {
  sku: string;
  category: string;
  unitPriceCents: number;
  qty: number;
  lineSubtotalCents: number;
}

export interface AppliedRuleResult {
  code: string;
  type: PromoRule['type'];
  discountCents: number;
  description: string;
}

export interface ExcludedRuleResult {
  code: string;
  reason: RuleReason;
  detail: string;
}

export interface PriceResponse {
  lines: LineResult[];
  appliedRules: AppliedRuleResult[];
  excludedRules: ExcludedRuleResult[];
  subtotalCents: number;
  discountTotalCents: number;
  discountedSubtotalCents: number;
  taxCents: number;
  totalCents: number;
  shippingWaived: boolean;
}
