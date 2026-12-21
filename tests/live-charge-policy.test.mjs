import test from "node:test";
import assert from "node:assert/strict";
import { unreversedLiveCheckout, liveCheckoutEvidenceUrl } from "../lib/live-charge-policy.ts";
const fingerprint="a".repeat(64);
const expected={sessionId:"cs_live_SYNTHETIC",fingerprint,amount:800,currency:"usd",paymentIntentId:"pi_SYNTHETIC"};
const fixture=()=>({
  object:"checkout.session",id:expected.sessionId,livemode:true,mode:"payment",status:"complete",
  payment_status:"paid",amount_total:800,currency:"usd",client_reference_id:fingerprint,metadata:{fingerprint},
  payment_intent:{object:"payment_intent",id:"pi_SYNTHETIC",livemode:true,status:"succeeded",currency:"usd",amount:800,amount_received:800,
    latest_charge:{object:"charge",id:"ch_SYNTHETIC",payment_intent:"pi_SYNTHETIC",livemode:true,status:"succeeded",
      currency:"usd",amount:800,amount_captured:800,paid:true,captured:true,refunded:false,disputed:false,amount_refunded:0}}
});
test("fresh complete unreversed live charge matches existing order",()=>assert.equal(unreversedLiveCheckout(fixture(),expected),true));
for(const [label,mutate] of [
  ["mismatched session",s=>s.id="cs_live_OTHER"],["test mode",s=>s.livemode=false],
  ["unpaid",s=>s.payment_status="unpaid"],["wrong fingerprint",s=>s.metadata.fingerprint="b".repeat(64)],
  ["wrong amount",s=>s.amount_total=801],["wrong currency",s=>s.currency="myr"],
  ["unexpanded intent",s=>s.payment_intent="pi_SYNTHETIC"],["wrong intent",s=>s.payment_intent.id="pi_OTHER"],
  ["intent not succeeded",s=>s.payment_intent.status="processing"],["wrong intent mode",s=>s.payment_intent.livemode=false],
  ["insufficient amount received",s=>s.payment_intent.amount_received=799],
  ["missing charge",s=>delete s.payment_intent.latest_charge],["unexpanded charge",s=>s.payment_intent.latest_charge="ch_SYNTHETIC"],
  ["wrong payment intent linkage",s=>s.payment_intent.latest_charge.payment_intent="pi_OTHER"],
  ["test charge",s=>s.payment_intent.latest_charge.livemode=false],
  ["uncaptured",s=>s.payment_intent.latest_charge.captured=false],["partial capture",s=>s.payment_intent.latest_charge.amount_captured=799],
  ["partial refund",s=>s.payment_intent.latest_charge.amount_refunded=1],
  ["full refund",s=>{s.payment_intent.latest_charge.refunded=true;s.payment_intent.latest_charge.amount_refunded=800}],
  ["dispute",s=>s.payment_intent.latest_charge.disputed=true],
  ["missing refund amount",s=>delete s.payment_intent.latest_charge.amount_refunded],
  ["missing dispute state",s=>delete s.payment_intent.latest_charge.disputed],
  ["missing refunded state",s=>delete s.payment_intent.latest_charge.refunded],
  ["failed charge",s=>s.payment_intent.latest_charge.status="failed"],
]) test("hold "+label,()=>{const s=fixture();mutate(s);assert.equal(unreversedLiveCheckout(s,expected),false)});
test("reject malformed provider payload",()=>assert.equal(unreversedLiveCheckout(null,expected),false));
test("request only official live Checkout resource with expanded latest charge",()=>{
  const url=new URL(liveCheckoutEvidenceUrl(expected.sessionId));
  assert.equal(url.origin,"https://api.stripe.com");
  assert.equal(url.pathname,"/v1/checkout/sessions/"+expected.sessionId);
  assert.equal(url.searchParams.get("expand[]"),"payment_intent.latest_charge");
  assert.throws(()=>liveCheckoutEvidenceUrl("cs_test_SYNTHETIC"));
  assert.throws(()=>liveCheckoutEvidenceUrl("cs_live_a?other=1"));
});
