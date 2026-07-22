import { PriceResponse } from '../types';

interface ResultsPanelProps {
  result: PriceResponse | null;
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function ReasonBadge({ reason }: { reason: string }) {
  const styles: Record<string, string> = {
    conflict: 'bg-amber-100 text-amber-700',
    expired: 'bg-red-100 text-red-700',
    cap_reached: 'bg-orange-100 text-orange-700',
    not_applicable_category: 'bg-gray-100 text-gray-600',
  };
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${styles[reason] ?? 'bg-gray-100 text-gray-600'}`}>
      {reason.replace(/_/g, ' ')}
    </span>
  );
}

export function ResultsPanel({ result }: ResultsPanelProps) {
  if (!result) {
    return (
      <section className="rounded-xl border border-dashed border-(--color-border) p-6 text-sm text-(--color-ink-muted)">
        Build a cart and click &quot;Calculate price&quot; to see a breakdown.
      </section>
    );
  }

  const { lines, appliedRules, excludedRules, subtotalCents, discountTotalCents, discountedSubtotalCents, taxCents, totalCents, shippingWaived } = result;

  return (
    <section className="rounded-xl border border-(--color-border) bg-(--color-surface-raised) p-6 shadow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-(--color-ink-muted)">
        Result
      </h2>

      {/* Cart items */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-muted)">Cart Items</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-border) text-left text-xs text-(--color-ink-muted)">
                <th className="pb-1.5 font-medium">SKU</th>
                <th className="pb-1.5 font-medium">Category</th>
                <th className="pb-1.5 text-right font-medium">Qty</th>
                <th className="pb-1.5 text-right font-medium">Unit Price</th>
                <th className="pb-1.5 text-right font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.sku} className="border-b border-(--color-border)/50">
                  <td className="py-1.5 font-mono text-xs">{line.sku}</td>
                  <td className="py-1.5">{line.category}</td>
                  <td className="py-1.5 text-right font-mono">{line.qty}</td>
                  <td className="py-1.5 text-right font-mono">{formatCents(line.unitPriceCents)}</td>
                  <td className="py-1.5 text-right font-mono">{formatCents(line.lineSubtotalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Applied rules */}
      {appliedRules.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Applied Discounts</h3>
          <ul className="mt-2 space-y-1.5">
            {appliedRules.map((rule) => (
              <li key={rule.code} className="flex items-start gap-2 text-sm">
                <span className="mt-0.5 text-emerald-500">&#10003;</span>
                <span>
                  <span className="font-medium">{rule.code}</span>
                  <span className="mx-1 text-(--color-ink-muted)">&mdash;</span>
                  <span>{rule.description}</span>
                  {rule.discountCents > 0 && (
                    <span className="ml-2 font-mono text-emerald-600">-{formatCents(rule.discountCents)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Excluded rules */}
      {excludedRules.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-muted)">Excluded Rules</h3>
          <ul className="mt-2 space-y-1.5">
            {excludedRules.map((rule) => (
              <li key={rule.code} className="flex items-start gap-2 text-sm text-(--color-ink-muted)">
                <span className="mt-0.5">&#10005;</span>
                <span>
                  <span className="font-medium text-(--color-ink)">{rule.code}</span>
                  <span className="mx-1">&mdash;</span>
                  <ReasonBadge reason={rule.reason} />
                  <span className="ml-1.5">{rule.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Summary */}
      <div className="mt-5 rounded-lg bg-(--color-surface) p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-muted)">Summary</h3>
        <div className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-(--color-ink-muted)">Subtotal</span>
            <span className="font-mono">{formatCents(subtotalCents)}</span>
          </div>
          {discountTotalCents > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Discount</span>
              <span className="font-mono">-{formatCents(discountTotalCents)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-(--color-ink-muted)">After discount</span>
            <span className="font-mono">{formatCents(discountedSubtotalCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-(--color-ink-muted)">Tax</span>
            <span className="font-mono">{formatCents(taxCents)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-(--color-border) pt-1.5 text-base font-semibold">
            <span>Total</span>
            <span className="font-mono">{formatCents(totalCents)}</span>
          </div>
        </div>

        {shippingWaived && (
          <div className="mt-2.5 flex items-center gap-1.5 text-sm text-emerald-600">
            <span>&#128666;</span>
            <span>Free shipping applied</span>
          </div>
        )}
      </div>
    </section>
  );
}
