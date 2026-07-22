export interface CartItem {
  sku: string;
  category: string;
  unitPriceCents: number;
  qty: number;
}

export type RuleReason = 'conflict' | 'cap_reached' | 'expired' | 'not_applicable_category';

export interface LineResult {
  sku: string;
  category: string;
  unitPriceCents: number;
  qty: number;
  lineSubtotalCents: number;
}

export interface AppliedRuleResult {
  code: string;
  type: string;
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
