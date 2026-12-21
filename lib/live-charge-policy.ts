// Only for a fresh Stripe live Checkout retrieval with payment_intent.latest_charge expanded.
// Missing, inconsistent or reversed provider evidence must never authorize new fulfillment.
type Evidence = Record<string, unknown>;
type Expected = { sessionId: string; fingerprint: string; amount: number; currency: string; paymentIntentId?: string };
function object(value: unknown): Evidence | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Evidence : null;
}
export function unreversedLiveCheckout(value: unknown, expected: Expected): boolean {
  const session = object(value);
  if (!session || !/^cs_live_[a-zA-Z0-9]+$/.test(expected.sessionId) ||
      !/^[a-f0-9]{64}$/.test(expected.fingerprint) || !Number.isSafeInteger(expected.amount) ||
      expected.amount <= 0 || expected.currency !== "usd") return false;
  if (session.object !== "checkout.session" || session.id !== expected.sessionId || session.livemode !== true ||
      session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid" ||
      session.amount_total !== expected.amount || session.currency !== expected.currency ||
      session.client_reference_id !== expected.fingerprint ||
      object(session.metadata)?.fingerprint !== expected.fingerprint) return false;
  const pi = object(session.payment_intent);
  if (!pi || pi.object !== "payment_intent" || typeof pi.id !== "string" || !/^pi_[a-zA-Z0-9]+$/.test(pi.id) ||
      (expected.paymentIntentId !== undefined && pi.id !== expected.paymentIntentId) ||
      pi.livemode !== true || pi.status !== "succeeded" || pi.currency !== expected.currency ||
      pi.amount !== expected.amount || pi.amount_received !== expected.amount) return false;
  const charge = object(pi.latest_charge);
  return !!charge && charge.object === "charge" && typeof charge.id === "string" && /^ch_[a-zA-Z0-9]+$/.test(charge.id) &&
    charge.payment_intent === pi.id && charge.livemode === true && charge.status === "succeeded" &&
    charge.currency === expected.currency && charge.amount === expected.amount && charge.amount_captured === expected.amount &&
    charge.captured === true && charge.paid === true &&
    charge.refunded === false && charge.amount_refunded === 0 && charge.disputed === false;
}

export function liveCheckoutEvidenceUrl(sessionId: string): string {
  if (!/^cs_live_[a-zA-Z0-9]+$/.test(sessionId)) throw new Error("INVALID_LIVE_SESSION_ID");
  return "https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(sessionId) +
    "?expand%5B%5D=payment_intent.latest_charge";
}
