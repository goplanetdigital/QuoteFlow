// Run only in an approved secret-bearing operator runtime. Never log keys.
const recipient = "jade_jiin@hotmail.com";
const subject = "QuoteFlow Production – Internal QA Test";
const key = "quoteflow-internal-qa-20261128-v1";
const send = process.env.RESEND_API_KEY;
const read = process.env.RESEND_READ_API_KEY;
if (!send || !read || process.env.QUOTEFLOW_INTERNAL_QA_APPROVED !== "yes" ||
    Date.now() >= Date.parse("2026-11-29T12:00:00+08:00")) throw new Error("QA not authorized or expired");
const payload = {from:"QuoteFlow <orders@allsetintl.com>",to:[recipient],subject,text:"Internal production email acceptance only. No payment or order was created."};
const response = await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+send,"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
const receipt = await response.json();
if (!response.ok || typeof receipt.id !== "string") throw new Error("Send not confirmed: HTTP "+response.status);
const check = await fetch("https://api.resend.com/emails/"+encodeURIComponent(receipt.id),{headers:{Authorization:"Bearer "+read},signal:AbortSignal.timeout(15000)});
if (!check.ok) throw new Error("Receipt lookup failed: HTTP "+check.status);
const result = await check.json();
if (result.id !== receipt.id || result.subject !== subject || result.to?.length !== 1 || result.to[0].toLowerCase() !== recipient) throw new Error("Receipt mismatch");
console.log(JSON.stringify({accepted:true,receiptId:receipt.id,providerStatus:result.last_event}));
