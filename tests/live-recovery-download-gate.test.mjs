import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as crypto from 'node:crypto';
import ts from 'typescript';
import * as policy from '../lib/live-charge-policy.ts';

const payload='{"synthetic":true}';
const fingerprint=crypto.createHash('sha256').update(payload).digest('hex');
const liveId='cs_live_fixture';
const testId='cs_test_fixture';
const charge={id:'ch_fixture',object:'charge',payment_intent:'pi_fixture',livemode:true,status:'succeeded',currency:'usd',amount:800,amount_captured:800,captured:true,paid:true,refunded:false,amount_refunded:0,disputed:false};
const base={id:liveId,object:'checkout.session',mode:'payment',status:'complete',payment_status:'paid',livemode:true,currency:'usd',amount_total:800,client_reference_id:fingerprint,metadata:{fingerprint,itemCount:'1',pricingVersion:'3'},payment_intent:{id:'pi_fixture',object:'payment_intent',livemode:true,status:'succeeded',currency:'usd',amount:800,amount_received:800,latest_charge:charge}};

function load(route, evidence, options={}) {
  const production=options.production!==false;
  const exports={};
  const counters={fetch:0,db:0,query:0};
  const env={VERCEL_ENV:production?'production':'preview',STRIPE_SECRET_KEY:production?'rk_live_fixture':'rk_test_fixture',DATABASE_URL:'postgresql://synthetic.invalid/neondb',STRIPE_WEBHOOK_SECRET:'whsec_synthetic_unit_fixture',QUOTE_STRIPE_TEST_MODE:'false'};
  const call=async (url, request)=>{
    counters.fetch++;
    assert.equal(url,production?policy.liveCheckoutEvidenceUrl(liveId):'https://api.stripe.com/v1/checkout/sessions/'+testId);
    assert.equal(request.cache,'no-store');
    if(options.error) throw new Error('synthetic provider outage');
    return {ok:!options.httpError,json:async()=>evidence};
  };
  const modules={
    'node:crypto':crypto,
    'next/server':{NextResponse:{json:(data,init)=>({data,status:init?.status??200})}},
    '../../../lib/live-charge-policy':policy,
    '../../../lib/verified-database':{verifiedDatabase:async()=>{counters.db++;return async()=>{counters.query++;return options.rows??[];};}},
    '../../../lib/quoteflow':{buildQuote:()=>{throw new Error('unexpected artifact generation in authorization test');}}
  };
  const code=ts.transpileModule(readFileSync('app/api/'+route+'/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{exports,require:key=>{assert.ok(Object.hasOwn(modules,key),key);return modules[key];},process:{env},fetch:call,Buffer,AbortSignal,console,Date});
  return {post:body=>exports.POST({json:async()=>body}),counters};
}
function evidence(patch) {
  const obj=structuredClone(base);
  Object.assign(obj.payment_intent.latest_charge,patch);
  return obj;
}
const request={sessionId:liveId,format:'pdf',issueToken:true};
test('Recovery and download: new disclosure is denied before source data or artifact access',async t=>{
  const cases=[
    ['full refund',evidence({refunded:true,amount_refunded:800})],
    ['partial refund',evidence({amount_refunded:1})],
    ['dispute',evidence({disputed:true})],
    ['charge evidence missing',{...base,payment_intent:'pi_fixture'}],
    ['payment_intent mismatch',{...base,payment_intent:{...base.payment_intent,id:'pi_other'}}],
    ['wrong session',{...base,id:'cs_live_other'}],
    ['unknown refund state',evidence({amount_refunded:undefined})],
    ['provider outage',base,{error:true}],
    ['provider HTTP failure',base,{httpError:true}]
  ];
  for(const route of ['recover-quotation','deliver-quotation']){
    for(const [label,data,opts] of cases) await t.test(route+': '+label,async()=>{
      const f=load(route,data,opts);
      const r=await f.post(request);
      assert.equal(r.status,opts?.error?(route==='recover-quotation'?400:503):opts?.httpError?(route==='recover-quotation'?404:403):403);
      assert.equal(f.counters.fetch,1);
      assert.equal(f.counters.db,0);
      assert.ok(!r.data.token && !r.data.payload);
    });
  }
  await t.test('valid current Live payment permits original recovery',async()=>{
    const f=load('recover-quotation',base,{rows:[{payload:JSON.stringify(payload)}]});
    const r=await f.post(request);
    assert.equal(r.status,200);assert.equal(r.data.payload,payload);assert.equal(f.counters.query,1);
  });
  await t.test('valid token cannot override later refund or dispute',async()=>{
    const allowed=load('deliver-quotation',base);
    const issued=await allowed.post(request);
    assert.equal(issued.status,200);assert.match(issued.data.token,/^\d+\.[a-f0-9]{64}$/);
    for(const state of [{amount_refunded:1},{refunded:true,amount_refunded:800},{disputed:true}]){
      const blocked=load('deliver-quotation',evidence(state));
      const r=await blocked.post({sessionId:liveId,format:'xlsx',token:issued.data.token});
      assert.equal(r.status,403);assert.equal(blocked.counters.db,0);
    }
    const valid=load('deliver-quotation',base);
    const notFound=await valid.post({sessionId:liveId,format:'pdf',token:issued.data.token});
    assert.equal(notFound.status,404);assert.equal(valid.counters.query,1);
    const invalid=load('deliver-quotation',base);
    const denied=await invalid.post({sessionId:liveId,format:'pdf',token:'0.'+'a'.repeat(64)});
    assert.equal(denied.status,403);assert.equal(invalid.counters.db,0);
  });
  await t.test('Preview recovery does not require Live Charge evidence',async()=>{
    const f=load('recover-quotation',{...base,id:testId,payment_intent:'pi_test_fixture'}, {production:false,rows:[{payload:JSON.stringify(payload)}]});
    const r=await f.post({sessionId:testId});assert.equal(r.status,200);assert.equal(r.data.payload,payload);
  });
});
