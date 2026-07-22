import { useState } from 'react';
import { CartItem } from '../types';

interface CartBuilderProps {
  onSubmit: (cart: CartItem[], couponCodes: string[], region: string) => void;
}

const REGIONS = ['US-CA', 'US-NY', 'US-OR', 'EU-DE'];

export function CartBuilder({ onSubmit }: CartBuilderProps) {
  const [items, setItems] = useState<CartItem[]>([
    { sku: 'LAPTOP-1', category: 'electronics', unitPriceCents: 120000, qty: 1 },
  ]);
  const [couponInput, setCouponInput] = useState('');
  const [region, setRegion] = useState(REGIONS[0]);

  function updateItem(index: number, patch: Partial<CartItem>): void {
    setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function addItem(): void {
    setItems([...items, { sku: '', category: '', unitPriceCents: 0, qty: 1 }]);
  }

  function removeItem(index: number): void {
    setItems(items.filter((_, i) => i !== index));
  }

  function handleSubmit(): void {
    const couponCodes = couponInput
      .split(',')
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean);
    onSubmit(items, couponCodes, region);
  }

  const inputClass =
    'rounded-md border border-(--color-border) bg-(--color-surface-raised) px-2.5 py-1.5 text-sm text-(--color-ink) placeholder:text-(--color-ink-muted) focus:border-(--color-accent) focus:outline-none focus:ring-2 focus:ring-(--color-accent)/20';

  return (
    <section className="rounded-xl border border-(--color-border) bg-(--color-surface-raised) p-6 shadow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-(--color-ink-muted)">
        Cart
      </h2>

      <div className="mt-4 space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              placeholder="SKU"
              value={item.sku}
              onChange={(e) => updateItem(index, { sku: e.target.value })}
              className={`${inputClass} w-32`}
            />
            <input
              placeholder="Category"
              value={item.category}
              onChange={(e) => updateItem(index, { category: e.target.value })}
              className={`${inputClass} w-32`}
            />
            <input
              type="number"
              placeholder="Unit price (cents)"
              value={item.unitPriceCents}
              onChange={(e) => updateItem(index, { unitPriceCents: Number(e.target.value) })}
              className={`${inputClass} w-36 font-mono`}
            />
            <input
              type="number"
              placeholder="Qty"
              value={item.qty}
              onChange={(e) => updateItem(index, { qty: Number(e.target.value) })}
              className={`${inputClass} w-20 font-mono`}
            />
            <button
              type="button"
              onClick={() => removeItem(index)}
              className="ml-auto rounded-md px-2.5 py-1.5 text-sm text-(--color-ink-muted) hover:bg-black/5 hover:text-(--color-ink)"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addItem}
        className="mt-3 rounded-md border border-dashed border-(--color-border) px-3 py-1.5 text-sm text-(--color-ink-muted) hover:border-(--color-accent) hover:text-(--color-accent)"
      >
        + Add line item
      </button>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-(--color-ink-muted)">
          Coupon codes (comma-separated)
          <input
            value={couponInput}
            onChange={(e) => setCouponInput(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-(--color-ink-muted)">
          Region
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className={inputClass}
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={handleSubmit}
        className="mt-6 rounded-md bg-(--color-accent) px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-(--color-accent-hover)"
      >
        Calculate price
      </button>
    </section>
  );
}
