import { useEffect, useState } from 'react';
import { CartBuilder } from './components/CartBuilder';
import { ResultsPanel } from './components/ResultsPanel';
import { fetchPrice } from './api/client';
import { connectSocket } from './api/socket';
import { CartItem, PriceResponse } from './types';

export function App() {
  const [result, setResult] = useState<PriceResponse | null>(null);
  const [rulesChangedNotice, setRulesChangedNotice] = useState(false);

  useEffect(() => {
    connectSocket(() => setRulesChangedNotice(true));
  }, []);

  async function handleSubmit(cart: CartItem[], couponCodes: string[], region: string) {
    setRulesChangedNotice(false);
    const price = await fetchPrice(cart, couponCodes, region);
    setResult(price);
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-(--color-ink)">
          Pricing Debugger
        </h1>
        <p className="mt-1 text-sm text-(--color-ink-muted)">
          Build a cart, apply codes, see exactly why a discount did or didn&apos;t land.
        </p>
      </header>

      {rulesChangedNotice && (
        <p
          role="alert"
          className="mb-6 rounded-lg border border-(--color-warn)/30 bg-(--color-warn)/10 px-4 py-3 text-sm text-(--color-warn)"
        >
          Promo rules changed — recalculate to see the latest pricing.
        </p>
      )}

      <div className="space-y-6">
        <CartBuilder onSubmit={handleSubmit} />
        <ResultsPanel result={result} />
      </div>
    </main>
  );
}
