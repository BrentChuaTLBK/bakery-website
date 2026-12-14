import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';

const origin='https://academy.test', host='https://booking.test', id=randomUUID();
const env={SUPABASE_URL:host,SUPABASE_SERVICE_ROLE_KEY:'fixture-only',ALLOWED_ORIGINS:origin};
let upload;
globalThis.Deno={env:{get:key=>env[key]},serve:handler=>{upload=handler;}};
await import('../../supabase/functions/academy-payment-proof/index.ts');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDSsAAAAASUVORK5CYII=','base64');

async function receipt(t,{authorize,submit,bytes=png,site=origin}={}) {
  const calls=[];
  let savedPath;
  t.mock.method(globalThis,'fetch',async (address,{method,body})=>{
    const url=new URL(address);
    assert.equal(url.origin,host);
    if(url.pathname==='/rest/v1/rpc/academy_booking_proof'){
      const {p_action,p_payload}=JSON.parse(body);
      calls.push(p_action);
      if(p_action==='authorize')return authorize ?? Response.json({allowed:true});
      assert.equal(p_payload.path,savedPath);
      return submit ?? Response.json({id,proof_pending:true});
    }
    const bucket='/storage/v1/object/academy-payment-proofs';
    calls.push(method);
    if(method==='POST'){
      assert.ok(url.pathname.startsWith(bucket+'/'+id+'/'));
      savedPath=url.pathname.slice(bucket.length+1);
      return Response.json({Key:savedPath});
    }
    assert.equal(method,'DELETE');
    assert.equal(url.pathname,bucket);
    assert.deepEqual(JSON.parse(body),{prefixes:[savedPath]});
    return Response.json({});
  });
  const body=new FormData();
  body.set('id',id);body.set('token','a'.repeat(64));body.set('revision','1');
  body.set('file',new File([bytes],'receipt.png',{type:'image/png'}));
  const response=await upload(new Request(host,{method:'POST',headers:{origin:site},body}));
  assert.equal(response.headers.get('cache-control'),'no-store');
  return [response.status,calls];
}

test('receipt upload requires affirmative booking authorization before storage',async t=>{
  assert.deepEqual(await receipt(t,{authorize:Response.json({allowed:false})}),[503,['authorize']]);
});
test('receipt rejects disallowed origins before calling storage or booking services',async t=>{
  assert.deepEqual(await receipt(t,{site:'https://other.test'}),[403,[]]);
});
test('receipt rejects invalid image bytes before storage',async t=>{
  assert.deepEqual(await receipt(t,{bytes:Buffer.from('not a PNG')}),[415,['authorize']]);
});
test('a current receipt is stored only in the Academy bucket',async t=>{
  assert.deepEqual(await receipt(t),[201,['authorize','POST','submit']]);
});
test('a stale payment revision removes only the unclaimed receipt',async t=>{
  const submit=Response.json({code:'22023',message:'Payment request changed'},{status:400});
  assert.deepEqual(await receipt(t,{submit}),[400,['authorize','POST','submit','DELETE']]);
});
test('an ambiguous response never deletes a possibly committed receipt',async t=>{
  assert.deepEqual(await receipt(t,{submit:new Response('unavailable',{status:502})}),[503,['authorize','POST','submit']]);
});
