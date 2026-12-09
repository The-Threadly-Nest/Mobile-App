const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {patchSource}=require('./patch-prembly-sdk.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../node_modules/react-native-identity-kyc/index.js'),'utf8');
test('pinned SDK has its safety patch and does not log provider payloads',()=>{
  assert.match(source,/OwujaPremblySdkSafetyV1/);
  assert.doesNotMatch(source,/console\.log/);
  assert.equal(patchSource(source),source);
  assert.throws(()=>patchSource('unexpected package version'));
});
test('patched SDK remains valid JavaScript/JSX',()=>{
  require('@babel/core').parseSync(source,{babelrc:false,configFile:false,parserOpts:{plugins:['jsx']}});
});
test('SDK URL values are encoded, preventing names from injecting query parameters',()=>{
  const code=source.slice(source.indexOf('  function sdkUrl'),source.indexOf('  function allowedSdkUrl'));
  const sdkUrl=new Function(code+';return sdkUrl;')();
  const url=new URL(sdkUrl({merchant_key:'test_pk_public',config_id:'config',first_name:'Ada&admin=true',last_name:'Obi',email:'ada+shop@example.com',user_ref:'reference.binding',is_test:true}));
  assert.equal(url.origin,'https://mobile.prembly.com');
  assert.equal(url.searchParams.get('firstName'),'Ada&admin=true');
  assert.equal(url.searchParams.get('admin'),null);
  assert.equal(url.searchParams.get('email'),'ada+shop@example.com');
  assert.deepEqual(url.searchParams.getAll('config_id'),['config']);
  assert.equal(url.searchParams.get('isTest'),'true');
});
test('camera support, Android-back and restricted navigation/message handling remain installed',()=>{
  // Pass every scheme to the custom allowlist, rather than WebView opening
  // non-whitelisted schemes through Linking before our callback can reject them.
  assert.ok(source.includes("originWhitelist={['*']}"));
  for(const expected of ['onRequestClose','mediaCapturePermissionGrantType="grant"','mediaPlaybackRequiresUserAction={false}','mixedContentMode="never"','allowedSdkUrl(e.nativeEvent.url)','allowFileAccess={false}'])assert.ok(source.includes(expected),expected);
  const code=source.slice(source.indexOf('  function allowedSdkUrl'),source.indexOf('  function IdentityKyc'));
  const allowed=new Function(code+';return allowedSdkUrl;')();
  assert.equal(allowed('https://mobile.prembly.com/v2/'),true);
  for(const url of ['https://prembly.com.evil.test/','http://mobile.prembly.com/','https://user:pass@mobile.prembly.com/','file:///tmp/check','javascript:alert(1)'])assert.equal(allowed(url),false);
});
