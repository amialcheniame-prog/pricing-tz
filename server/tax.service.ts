const TAX_RATES: Record<string, number> = {
  'US-CA': 0.0725,
  'US-NY': 0.08,
  'US-OR': 0,
  'EU-DE': 0.19,
};

/** Mock stand-in for a real Tax Calculation API (TaxJar/Avalara-class). */
export class TaxService {
  calculateTax(discountedSubtotalCents: number, region: string): number {
    const rate = TAX_RATES[region] ?? 0;
    return Math.round(discountedSubtotalCents * rate);
  }
}
