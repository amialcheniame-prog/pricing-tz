import { PromoRule, CouponUsage } from './types';
import { SEED_RULES, SEED_COUPON_USAGE } from './rules.seed';

export class RulesService {
  private rules: PromoRule[] = [...SEED_RULES];
  private couponUsage: Map<string, CouponUsage> = new Map(
    SEED_COUPON_USAGE.map((usage) => [usage.code, usage]),
  );

  findAll(): PromoRule[] {
    return this.rules;
  }

  getCouponUsage(code: string): CouponUsage | undefined {
    return this.couponUsage.get(code);
  }

  addRule(rule: PromoRule): PromoRule {
    this.rules = [...this.rules, rule];
    if (rule.requiresCode && !this.couponUsage.has(rule.code)) {
      this.couponUsage = new Map(this.couponUsage).set(rule.code, {
        code: rule.code,
        usageLimit: 100,
        usageCount: 0,
      });
    }
    return rule;
  }
}
