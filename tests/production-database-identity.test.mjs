import test from "node:test";
import assert from "node:assert/strict";
import { verifiedDatabase } from "../lib/verified-database.ts";

const host = "ep-blue-silence-aolnp85c.c-2.ap-southeast-1.aws.neon.tech";
const previewHost = "ep-withered-glitter-ao41bqx3.c-2.ap-southeast-1.aws.neon.tech";
const role = "synthetic_existing_role";
const url = (hostname = host, db = "neondb", user = role) =>
  `postgresql://${user}:synthetic-not-a-real-password@${hostname}/${db}?sslmode=require`;
const identity = { branch_id:"br-weathered-hall-aotaedt3", project_id:"solitary-fog-81429256", database:"neondb", role };
function fixture(rows) {
  let connections = 0, queries = 0;
  const sql = async (strings, ...values) => {
    queries++;
    assert.equal(values.length, 0);
    assert.match(strings.join(""), /^SELECT current_setting/);
    assert.match(strings.join(""), /current_database\(\).*current_user/);
    return rows;
  };
  return {
    connect(){ connections++; return sql; },
    stats(){ return [connections, queries]; },
    sql
  };
}
test("Production database identity (synthetic driver, no network)", async t => {
  const oldEnv = process.env.VERCEL_ENV, oldRole = process.env.QUOTEFLOW_PRODUCTION_DB_ROLE;
  process.env.VERCEL_ENV = "production";
  process.env.QUOTEFLOW_PRODUCTION_DB_ROLE = role;
  try {
    for (const [label, value] of [["direct",url()],["pooled",url(host.replace(".c-2.","-pooler.c-2."))],["channel binding",url()+"&channel_binding=require"],["explicit TLS verify-full",url().replace("sslmode=require","sslmode=verify-full")]]) {
      await t.test("accept "+label, async () => {
        const f = fixture([identity]);
        assert.equal(await verifiedDatabase(value,f.connect),f.sql);
        assert.deepEqual(f.stats(),[1,1]);
      });
    }
    for (const [label, value] of [
      ["preview host",url(previewHost)],["other host",url("wrong.invalid")],
      ["lookalike host",url(host+".invalid")],["wrong database",url(host,"revenue_engine_production")],
      ["wrong role",url(host,"neondb","wrong_role")],["insecure TLS",url().replace("require","disable")],
      ["missing TLS",url().split("?")[0]],["duplicate TLS setting",url()+"&sslmode=disable"],
      ["unknown options",url()+"&options=-c%20role%3Dwrong"],["wrong port",url().replace("/neondb",":5433/neondb")],
      ["non Postgres",url().replace("postgresql:","https:")],["empty password",url().replace(":synthetic-not-a-real-password","")],
      ["fragment",url()+"#bad"],["malformed","not a url"]
    ]) {
      await t.test("reject "+label+" before connection",async()=>{
        const f=fixture([identity]);
        await assert.rejects(verifiedDatabase(value,f.connect),/PRODUCTION_ENDPOINT_OR_IDENTITY_MISMATCH/);
        assert.deepEqual(f.stats(),[0,0]);
      });
    }
    for (const [label, rows] of [
      ["wrong branch",[{...identity,branch_id:"br-summer-term-aonsnvyi"}]],
      ["wrong project",[{...identity,project_id:"other"}]],
      ["wrong database",[{...identity,database:"other"}]],
      ["wrong role",[{...identity,role:"other"}]],
      ["missing identity",[{...identity,branch_id:null}]],
      ["no rows",[]],["duplicate rows",[identity,identity]]
    ]) {
      await t.test("reject "+label+" after read-only identity query",async()=>{
        const f=fixture(rows);
        await assert.rejects(verifiedDatabase(url(),f.connect),/PRODUCTION_DATABASE_IDENTITY_MISMATCH/);
        assert.deepEqual(f.stats(),[1,1]);
      });
    }
    await t.test("missing independently configured expected role stops before connection",async()=>{
      delete process.env.QUOTEFLOW_PRODUCTION_DB_ROLE;
      const f=fixture([identity]);
      await assert.rejects(verifiedDatabase(url(),f.connect),/PRODUCTION_EXPECTED_ROLE_NOT_CONFIGURED/);
      assert.deepEqual(f.stats(),[0,0]);
    });
    await t.test("Preview identity rules still require isolated original branch",async()=>{
      process.env.VERCEL_ENV="preview";
      const f=fixture([{...identity,branch_id:"br-summer-term-aonsnvyi",role:"neondb_owner"}]);
      assert.equal(await verifiedDatabase(url(previewHost,"neondb","neondb_owner"),f.connect),f.sql);
      const denied=fixture([identity]);
      await assert.rejects(verifiedDatabase(url(),denied.connect),/PREVIEW_ENDPOINT_OR_IDENTITY_MISMATCH/);
      assert.deepEqual(denied.stats(),[0,0]);
    });
  } finally {
    if(oldEnv===undefined)delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=oldEnv;
    if(oldRole===undefined)delete process.env.QUOTEFLOW_PRODUCTION_DB_ROLE; else process.env.QUOTEFLOW_PRODUCTION_DB_ROLE=oldRole;
  }
});
