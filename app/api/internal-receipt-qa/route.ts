import { NextRequest, NextResponse } from "next/server";
import { workerAuthorized } from "../../../lib/delivery-policy";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const reply = (body: object,status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
  if (process.env.VERCEL_ENV !== "production" || process.env.QUOTEFLOW_INTERNAL_QA_APPROVED !== "yes" || !process.env.VERCEL_URL || request.nextUrl.hostname !== process.env.VERCEL_URL || Date.now() >= Date.parse("2026-11-29T12:00:00+08:00")) return reply({error:"Disabled"},404);
  if (!workerAuthorized(request.headers.get("authorization"))) return reply({error:"Unauthorized"},401);
  const key = process.env.RESEND_READ_API_KEY;
  if (!key) return reply({error:"Unavailable"},503);
  const id = "01a22266-6532-76f0-bdd8-54fe3b39b422";
  try {
    const response = await fetch("https://api.resend.com/emails/"+id,{headers:{Authorization:"Bearer "+key},cache:"no-store",signal:AbortSignal.timeout(15000)});
    if (!response.ok) return reply({receiptVerified:false,providerStatus:response.status},502);
    const data = await response.json();
    const verified = data.id === id && data.subject === "QuoteFlow Production – Internal QA Test" && data.to?.length === 1 && data.to[0].toLowerCase() === "jade_jiin@hotmail.com";
    return reply({receiptVerified:verified,providerStatus:data.last_event},verified?200:409);
  } catch { return reply({error:"Receipt lookup failed"},502); }
}
