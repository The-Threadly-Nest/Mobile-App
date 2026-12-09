// Reproducible hardening for Prembly's published legacy React Native wrapper.
// Pin the package version: refuse unfamiliar code rather than silently losing safeguards.
const fs=require('node:fs');
const path=require('node:path');
const target=path.resolve(__dirname,'../node_modules/react-native-identity-kyc/index.js');
const marker='OwujaPremblySdkSafetyV1';
function patchSource(original) {
  if(original.includes(marker)) return original;
  let source=original;
  const replace=(before,after)=>{
    if(!source.includes(before)) throw new Error('Prembly SDK patch no longer matches. Review the SDK before building.');
    source=source.replace(before,after);
  };
  replace('  function IdentityKyc(props, ref) {', `
  // ${marker}
  function sdkUrl(props) {
    const url=new URL('https://mobile.prembly.com/v2/');
    const values={merchantKey:props.merchant_key,firstName:props.first_name,lastName:props.last_name,email:props.email,config_id:props.config_id,user_ref:props.user_ref,isTest:String(props.is_test===true)};
    Object.entries(values).forEach(([key,value])=>url.searchParams.set(key,String(value || '')));
    return url.href;
  }
  function allowedSdkUrl(address) {
    try {const url=new URL(address);return url.protocol==='https:' && !url.username && !url.password && (url.hostname==='prembly.com'||url.hostname.endsWith('.prembly.com'));} catch {return false;}
  }
  function IdentityKyc(props, ref) {`);
  replace('      var response = JSON.parse(data);\n      console.log(response)', `      let response;
      try {response=JSON.parse(data);} catch {return;}
      if(!response || typeof response!=='object') return;`);
  const start=source.indexOf('              source={{ uri:');
  const end=source.indexOf('              onMessage=',start);
  if(start<0||end<0)throw new Error('Prembly SDK source contract changed.');
  source=source.slice(0,start)+`              source={{uri:sdkUrl(props)}}
              originWhitelist={['*']}
              onShouldStartLoadWithRequest={(event)=>{
                if(event.url==='about:blank' && event.isTopFrame===false)return true;
                let returning=event.url==='owuja://identity-verification';
                try {const url=new URL(event.url);returning=returning || (url.origin===props.returnOrigin && url.pathname==='/api/verification/prembly/return');}catch{}
                if(returning){setshowModal(false);props.onCancel({status:'closed'});return false;}
                return allowedSdkUrl(event.url);
              }}
              javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false} mediaCapturePermissionGrantType="grant"
              javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}
              cacheEnabled={false} mixedContentMode="never" allowFileAccess={false}
              allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
              onError={()=>{setshowModal(false);props.onError({status:'error',message:'Secure verification could not load. Please check your connection and try again.'});}}
`+source.slice(end);
  replace('                onWebMessageReceived(e.nativeEvent.data);','                if(allowedSdkUrl(e.nativeEvent.url)) onWebMessageReceived(e.nativeEvent.data);');
  replace('          visible={showModal}', "          visible={showModal}\n          onRequestClose={()=>{setshowModal(false);props.onCancel({status:'closed'});}}");
  replace('<SafeAreaView style={[{ flex: 1}]}>','<SafeAreaView style={[{ flex: 1, backgroundColor: "#FFFFFF"}]}>');
  return source;
}
module.exports={patchSource};
if(require.main===module){
  const version=require('../node_modules/react-native-identity-kyc/package.json').version;
  if(version!=='1.1.1')throw new Error('Review the Prembly SDK patch before upgrading.');
  const source=fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n');
  const patched=patchSource(source);
  if(patched!==source)fs.writeFileSync(target,patched);
  console.log('[postinstall] Prembly SDK safety patch applied.');
}
