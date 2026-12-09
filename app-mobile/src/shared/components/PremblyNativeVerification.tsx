import React,{useEffect,useRef} from 'react';
import {Platform,TurboModuleRegistry} from 'react-native';
import {colors} from '@/shared/utils/designTokens';
import {API_BASE_URL} from '@/api/config';

export type PremblyNativeOptions={merchant_key:string;config_id:string;first_name:string;last_name:string;email:string;user_ref:string;is_test:boolean};
type Result={status?:string;message?:string;data?:unknown};
type Props={options:PremblyNativeOptions;onComplete:(data:unknown)=>void;onCancel:()=>void;onError:(message:string)=>void};
type SdkProps=PremblyNativeOptions & {
  loaderColor:string;buttonText:string;showDefaultButton:boolean;returnOrigin:string;
  containerStyle:object;customButton:(open:()=>void)=>React.ReactNode;
  onVerified:(result:Result)=>void;onCancel:()=>void;onError:(result:Result)=>void;
};
const IdentityKyc:React.ComponentType<SdkProps>|null=Platform.OS==='web'||!TurboModuleRegistry.get('RNCWebViewModule')?null:require('react-native-identity-kyc').default;

function OpenOnce({open}:{open:()=>void}) {
  const started=useRef(false);
  useEffect(()=>{if(!started.current){started.current=true;open();}},[open]);
  return null;
}

// The provider owns camera capture. SDK callbacks signal completion, never approval.
export function PremblyNativeVerification({options,onComplete,onCancel,onError}:Props) {
  if(!IdentityKyc)return null;
  return <IdentityKyc {...options} loaderColor={colors.secondary} buttonText="Start verification" showDefaultButton
    containerStyle={{position:'absolute',width:0,height:0,backgroundColor:colors.background}}
    returnOrigin={new URL(API_BASE_URL).origin}
    customButton={open=><OpenOnce open={open}/>}
    onVerified={result=>onComplete(result.data)} onCancel={onCancel}
    onError={result=>onError(result.message || 'Verification could not continue. Please try again.')}/>;
}
