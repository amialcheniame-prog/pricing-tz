import { CartItem, PriceResponse } from '../types';

export async function fetchPrice(
  cart: CartItem[],
  couponCodes: string[],
  region: string,
): Promise<PriceResponse> {
  const res = await fetch('/api/price', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cart, couponCodes, region }),
  });
  if (!res.ok) {
    throw new Error(`Pricing request failed: ${res.status}`);
  }
  return res.json();
}
