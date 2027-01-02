/** The default look of a price, used when an item has no price text of its own. */
export const DEFAULT_PRICE_FORMAT = "<gold><bold>{cost} {currency}";

/** Fills {cost} (the number) and {currency} (tokens, or the event's token name) into an item's price text. */
export function formatPrice(format: string | null | undefined, cost: number, currency: string): string {
  const f = format && format.trim() ? format : DEFAULT_PRICE_FORMAT;
  return f.replace(/\{cost\}/gi, String(cost)).replace(/\{currency\}/gi, currency);
}
