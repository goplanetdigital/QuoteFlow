import { neon } from "@neondatabase/serverless";

const HOST = "ep-withered-glitter-ao41bqx3.c-2.ap-southeast-1.aws.neon.tech";
export const PREVIEW_BRANCH = "br-summer-term-aonsnvyi";
export const PREVIEW_PROJECT = "solitary-fog-81429256";

// QuoteFlow only: independently confirmed via Neon compute metadata.
// Do not point this at Revenue Engine, another product or a Preview branch.
const PRODUCTION_HOST = "ep-blue-silence-aolnp85c.c-2.ap-southeast-1.aws.neon.tech";
const PRODUCTION_BRANCH = "br-weathered-hall-aotaedt3";
const PRODUCTION_PROJECT = PREVIEW_PROJECT;
const PRODUCTION_DATABASE = "neondb";

function productionRoleAndEndpoint(raw: string): string {
  // This is an operator-verified expected role, not inferred from the supplied URL.
  const role = process.env.QUOTEFLOW_PRODUCTION_DB_ROLE?.trim();
  if (!role || !/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(role))
    throw new Error("PRODUCTION_EXPECTED_ROLE_NOT_CONFIGURED");
  try {
    const url = new URL(raw);
    const ssl = url.searchParams.getAll("sslmode");
    const binding = url.searchParams.getAll("channel_binding");
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        ![PRODUCTION_HOST, PRODUCTION_HOST.replace(".c-2.", "-pooler.c-2.")].includes(url.hostname) ||
        (url.port !== "" && url.port !== "5432") || url.hash !== "" ||
        url.pathname !== "/" + PRODUCTION_DATABASE || decodeURIComponent(url.username) !== role ||
        !url.password || ssl.length !== 1 || !["require", "verify-full"].includes(ssl[0]) ||
        binding.length > 1 || (binding.length === 1 && binding[0] !== "require") ||
        [...url.searchParams.keys()].some(k => k !== "sslmode" && k !== "channel_binding")) {
      throw new Error("Mismatch");
    }
  } catch {
    // Never expose connection strings, passwords or provider error details.
    throw new Error("PRODUCTION_ENDPOINT_OR_IDENTITY_MISMATCH");
  }
  return role;
}

/** Check the endpoint before connecting, then attest the actual database session.
 * Never trust a manually configured isolation flag as proof of isolation.
 * Neon HTTP uses HTTPS; this is not a native PostgreSQL TLS attestation.
 */
export async function verifiedDatabase(raw: string, connect: typeof neon = neon) {
  const productionRole = process.env.VERCEL_ENV === "production" ? productionRoleAndEndpoint(raw) : null;
  if (process.env.VERCEL_ENV === "preview") {
    const url = new URL(raw);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
        ![HOST, HOST.replace('.c-2.', '-pooler.c-2.')].includes(url.hostname) ||
        url.pathname !== '/neondb' || url.username !== 'neondb_owner') {
      throw new Error('PREVIEW_ENDPOINT_OR_IDENTITY_MISMATCH');
    }
  }
  const sql = connect(raw);
  if (productionRole !== null) {
    // Endpoint is pinned before connection. Independently attest the returned session identity.
    const rows = await sql`SELECT current_setting('neon.branch_id',true) AS branch_id,
      current_setting('neon.project_id',true) AS project_id,
      current_database() AS database, current_user AS role`;
    if (rows.length !== 1 || rows[0].branch_id !== PRODUCTION_BRANCH ||
        rows[0].project_id !== PRODUCTION_PROJECT || rows[0].database !== PRODUCTION_DATABASE ||
        rows[0].role !== productionRole) throw new Error("PRODUCTION_DATABASE_IDENTITY_MISMATCH");
  }
  if (process.env.VERCEL_ENV === "preview") {
    const rows = await sql`SELECT current_setting('neon.branch_id',true) AS branch_id,
      current_setting('neon.project_id',true) AS project_id,
      current_database() AS database, current_user AS role`;
    if (rows.length !== 1 || rows[0].branch_id !== PREVIEW_BRANCH ||
        rows[0].project_id !== PREVIEW_PROJECT || rows[0].database !== 'neondb' ||
        rows[0].role !== 'neondb_owner') throw new Error('PREVIEW_DATABASE_IDENTITY_MISMATCH');
  }
  return sql;
}
