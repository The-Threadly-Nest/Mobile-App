import React, { useCallback, useState } from 'react';
import { ScrollView, View, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Text } from '@/shared/components/Typography';
import { Button } from '@/shared/components/Button';
import BackArrowIcon from '@/shared/components/BackArrowIcon';
import { apiFetch } from '@/shared/utils/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';

type Data = {verified:boolean;sandbox:boolean;rows:{orderId:string;itemName:string;currency:string;amount:string|null;requested:boolean;state:string;blockers:string[]}[]};
export default function Withdrawals() {
  const token=useAuthStore(s=>s.token);
  const [data,setData]=useState<Data|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  useFocusEffect(useCallback(()=>{let active=true;setData(null);apiFetch<Data>('/api/seller/withdrawals',{silent:true,cache:'no-store'}).then(value=>{if(active)setData(value);}).catch(()=>{if(active)setMessage('Could not load withdrawal requests. Please try again.');});return()=>{active=false;};},[token]));
  async function request(orderId:string){if(busy)return;setBusy(true);setMessage('');try{await apiFetch('/api/seller/withdrawals/'+orderId,{method:'POST',body:JSON.stringify({}),silent:true});const next=await apiFetch<Data>('/api/seller/withdrawals',{silent:true,cache:'no-store'});if(useAuthStore.getState().token===token){setData(next);setMessage('Request submitted for admin approval.');}}catch{setMessage('Request could not be submitted. Refresh and check eligibility.');}finally{setBusy(false);}}
  return <SafeAreaView style={{flex:1,backgroundColor:'#FFFFFF'}}><ScrollView contentContainerStyle={{padding:24,gap:20}}>
    <Pressable onPress={()=>router.back()} accessibilityLabel="Go back" style={{minHeight:44,justifyContent:'center'}}><BackArrowIcon/></Pressable>
    <Text style={{fontFamily:'InstrumentSans-SemiBold',fontSize:24,color:'#453332'}}>Withdrawal requests</Text>
    <Text style={{fontSize:16,color:'#404040'}}>Request your eligible order earnings for platform admin review. Approval does not mean a bank transfer has completed.</Text>
    {!!message&&<Text accessibilityRole="alert" style={{color:'#453332'}}>{message}</Text>}
    {!data&&!message&&<ActivityIndicator color="#453332"/>}
    {data?.sandbox&&<Text style={{color:'#453332'}}>Sandbox · test requests only. No real money moves.</Text>}
    {data&&!data.verified&&<View style={{gap:12}}><Text>Complete identity verification before requesting a withdrawal.</Text><Button label="Verify identity" onPress={()=>router.push('/(admin)/identity-verification')}/></View>}
    {data?.rows.map(row=><View key={row.orderId} style={{borderWidth:1,borderColor:'#DFDFDF',borderRadius:24,padding:24,gap:12}}>
      <Text style={{fontSize:20,fontFamily:'InstrumentSans-SemiBold',color:'#453332'}}>{row.itemName}</Text>
      <Text style={{fontSize:20}}>{row.amount===null?'Earnings pending':`${row.currency} ${Number(row.amount).toLocaleString('en-NG',{minimumFractionDigits:2})}`}</Text>
      {row.blockers.map(reason=><Text key={reason} style={{color:'#404040'}}>{reason}</Text>)}
      {row.requested?<Text>{row.state==='approved_held'?'Approved · funds held':'Request submitted · awaiting review'}</Text>:<Button label={data.sandbox?'Request test withdrawal':'Request withdrawal'} disabled={!data.verified||!!row.blockers.length||busy} loading={busy} onPress={()=>void request(row.orderId)}/>}
    </View>)}
    {data&&!data.rows.length&&<Text>No verified order payments to request yet.</Text>}
  </ScrollView></SafeAreaView>;
}
