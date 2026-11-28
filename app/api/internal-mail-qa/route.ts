import { NextRequest, NextResponse } from "next/server";
import { workerAuthorized } from "../../../lib/delivery-policy";
export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "production" || process.env.QUOTEFLOW_INTERNAL_QA_APPROVED !== "yes" ||
      !process.env.VERCEL_URL || request.nextUrl.hostname !== process.env.VERCEL_URL ||
      Date.now() >= Date.parse("2026-11-29T12:00:00+08:00")) return reply({error:"Disabled"},404);
  if (!workerAuthorized(request.headers.get("authorization"))) return reply({error:"Unauthorized"},401);
  const send = process.env.RESEND_API_KEY, read = process.env.RESEND_READ_API_KEY;
  if (!send || !read) return reply({error:"Unavailable"},503);
  const recipient = "jade_jiin@hotmail.com", subject = "QuoteFlow Production – Internal QA Test";
  try {
    const r = await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+send,"Content-Type":"application/json","Idempotency-Key":"quoteflow-internal-qa-20261128-v1"},body:JSON.stringify({from:"QuoteFlow <orders@allsetintl.com>",to:[recipient],subject,text:"Internal production email acceptance only. No payment or order was created."}),signal:AbortSignal.timeout(15000)});
    const receipt = await r.json();
    if (!r.ok || typeof receipt.id !== "string") return reply({accepted:false,providerStatus:r.status},502);
    const check = await fetch("https://api.resend.com/emails/"+encodeURIComponent(receipt.id),{headers:{Authorization:"Bearer "+read},signal:AbortSignal.timeout(15000)});
    if (!check.ok) return reply({accepted:true,receiptVerified:false,providerStatus:check.status},502);
    const result = await check.json();
    if (result.id !== receipt.id || result.subject !== subject || result.to?.length !== 1 || result.to[0].toLowerCase() !== recipient) return reply({accepted:true,receiptVerified:false},409);
    return reply({accepted:true,receiptVerified:true,receiptId:receipt.id,providerStatus:result.last_event});
  } catch { return reply({error:"Outcome uncertain; reconcile before retry"},502); }
}
