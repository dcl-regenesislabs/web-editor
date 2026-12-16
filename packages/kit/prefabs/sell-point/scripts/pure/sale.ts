// One sale at a Sell Point, as steps the script hands in, so the order is tested without the engine: take the item
// off the counter, pay its price, and when nothing was paid (no Wallet in the scene, a balance at its ceiling) give
// the item back, to the hand it came from or else onto the counter, so a player never loses what they mined.

export interface SaleSteps {
  /** takes what sits on the counter; null when nothing does */
  take(): string | null
  priceOf(kind: string): number | null
  /** pays `price` into the seller's wallet; answers how much went in */
  pay(price: number): number
  /** back into the seller's hand */
  giveBack(kind: string): boolean
  /** back onto the counter */
  putBack(kind: string): boolean
}

export type SaleOutcome =
  | { type: 'paid'; kind: string; price: number }
  | { type: 'returned'; kind: string; reason: 'unpriced' | 'unpaid' }
  | { type: 'nothing' }

export function settleSale(steps: SaleSteps): SaleOutcome {
  const kind = steps.take()
  if (kind === null) return { type: 'nothing' }
  const price = steps.priceOf(kind)
  if (price !== null && price > 0 && steps.pay(price) > 0) return { type: 'paid', kind, price }
  if (!steps.giveBack(kind)) steps.putBack(kind)
  return { type: 'returned', kind, reason: price === null || price <= 0 ? 'unpriced' : 'unpaid' }
}
