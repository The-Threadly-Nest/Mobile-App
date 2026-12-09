const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const {createHmac} = require('node:crypto');
const filename=path.resolve(__dirname,'../src/modules/verification/prembly-proof.ts');
const compiled=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod=new Module(filename,module); mod.filename=filename; mod.paths=module.paths; mod._compile(compiled,filename);
const {confirmedPremblyResult,sessionBinding,validPremblySignature}=mod.exports;
const reference='18baee3e-f729-464c-9466-dfbf37bf4f9e';
const binding=sessionBinding('a'.repeat(32),reference,'sandbox','widget','organisation');
const expected={id:'session-id',reference,binding,widget:'widget'};
const payload=()=>({status:true,response:{session_id:expected.id,verification_status:'VERIFIED',widget_info:{config_id:'widget'},metadata:{owuja_reference:reference,owuja_binding:binding}}});
test('accepts only confirmed bound sessions from the configured widget',()=>{
  assert.deepEqual(confirmedPremblyResult(payload(),expected),{state:'verified',reason:null});
});
test('rejects callback-shaped payloads, cross-seller references, wrong session IDs and invalid bindings',()=>{
  assert.equal(confirmedPremblyResult({status:'success',data:payload().response},expected),null);
  for(const patch of [{session_id:'other-id'},{metadata:{owuja_reference:'other',owuja_binding:binding}},{metadata:{owuja_reference:reference,owuja_binding:'forged'}}]){
    const value=payload();Object.assign(value.response,patch);assert.equal(confirmedPremblyResult(value,expected),null);
  }
});
test('missing or weaker widget evidence never verifies a seller',()=>{
  for(const widget_info of [{},{config_id:'other-widget'}]){
    const value=payload();value.response.widget_info=widget_info;assert.equal(confirmedPremblyResult(value,expected).state,'review');
  }
});
test('pending and failed checks cannot unlock withdrawals',()=>{
  for(const [status,state] of [['PENDING','review'],['NOT-VERIFIED','failed']]){
    const value=payload();value.response.verification_status=status;assert.equal(confirmedPremblyResult(value,expected).state,state);
  }
});
test('binding isolates test/live modes, widgets and organisations',()=>{
  assert.notEqual(binding,sessionBinding('a'.repeat(32),reference,'live','widget','organisation'));
  assert.notEqual(binding,sessionBinding('a'.repeat(32),reference,'sandbox','other','organisation'));
  assert.notEqual(binding,sessionBinding('a'.repeat(32),reference,'sandbox','widget','other'));
});
test('webhook signatures use the exact raw bytes and base64 encoding',()=>{
  const raw=Buffer.from('{"status":"success"}'),key='test_pk_example';
  const signature=createHmac('sha256',key).update(raw).digest('base64');
  assert.equal(validPremblySignature(raw,signature,key),true);
  assert.equal(validPremblySignature(Buffer.from('{}'),signature,key),false);
  assert.equal(validPremblySignature(raw,'',key),false);
});
test('native SDK can bind with signed user_ref without passing custom metadata',()=>{
  const value=payload();delete value.response.metadata;
  value.response.user_ref=`${reference}.${binding}`;
  assert.equal(confirmedPremblyResult(value,expected).state,'verified');
  value.response.user_ref=reference;
  assert.equal(confirmedPremblyResult(value,expected),null);
  value.response.user_ref=`${reference}.${'0'.repeat(64)}`;
  assert.equal(confirmedPremblyResult(value,expected),null);
});
