import { verifiedDatabase } from "../../../lib/verified-database";
import { NextRequest, NextResponse } from "next/server";
import { workerAuthorized } from "../../../lib/delivery-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function HEAD(request: NextRequest) {
  return new NextResponse(null, { status: workerAuthorized(request.headers.get("authorization")) ? 204 : 401, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const production = process.env.VERCEL_ENV === "production";
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const webhook = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  const checks = {
    stripeKey: production ? /^(sk|rk)_live_/.test(key) : /^(sk|rk)_test_/.test(key),
    stripeWebhook: webhook.startsWith("whsec_"),
    databaseConfigured: /^postgres(ql)?:\/\//.test(databaseUrl),
    databaseReachable: false,
    orderTablesReady: false,
    quoteSnapshotsReady: false,
    outboxTableReady: false
  };

  if (checks.databaseConfigured) {
    try {
      const sql = await verifiedDatabase(databaseUrl);
      const rows = await sql`SELECT
        to_regclass('public.quoteflow_orders') IS NOT NULL AS orders_ready,
        to_regclass('public.quoteflow_processed_events') IS NOT NULL AS events_ready,
        to_regclass('public.quoteflow_quote_snapshots') IS NOT NULL AS snapshots_ready,
        to_regclass('public.quoteflow_email_deliveries') IS NOT NULL AS outbox_ready`;
      checks.databaseReachable = rows.length === 1;
      checks.orderTablesReady = rows[0]?.orders_ready === true && rows[0]?.events_ready === true;
      checks.quoteSnapshotsReady = rows[0]?.snapshots_ready === true;
      checks.outboxTableReady = rows[0]?.outbox_ready === true;
    } catch (error) {
      console.error("QuoteFlow readiness database check failed");
    }
  }

  const ready = Object.values(checks).every(Boolean);
  return NextResponse.json(
    { ready, environment: production ? "production" : "preview", checks },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
