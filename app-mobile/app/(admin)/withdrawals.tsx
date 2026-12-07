import React, { useCallback, useState } from 'react';
import { ScrollView, View, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Text } from '@/shared/components/Typography';
import { Button } from '@/shared/components/Button';
import BackArrowIcon from '@/shared/components/BackArrowIcon';
import { Wallet, ShieldCheck } from 'lucide-react-native';
import { colors, textStyles } from '@/shared/utils/designTokens';
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from '@/shared/utils/navigationHeader';
import { SCREEN_TOP_SPACING } from '@/shared/utils/screenSpacing';
import { apiFetch } from '@/shared/utils/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';

type Data = {verified:boolean;sandbox:boolean;rows:{orderId:string;itemName:string;currency:string;amount:string|null;requested:boolean;state:string;blockers:string[]}[]};
export default function Withdrawals() {
  const token=useAuthStore(s=>s.token);
  const [data,setData]=useState<Data|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [refreshKey,setRefreshKey]=useState(0);
  useFocusEffect(useCallback(()=>{let active=true;setData(null);setMessage('');apiFetch<Data>('/api/seller/withdrawals',{silent:true,cache:'no-store'}).then(value=>{if(active)setData(value);}).catch(()=>{if(active)setMessage('Could not load withdrawals. Please try again.');});return()=>{active=false;};},[token,refreshKey]));
  async function request(orderId:string){if(busy)return;setBusy(true);setMessage('');try{await apiFetch('/api/seller/withdrawals/'+orderId,{method:'POST',body:JSON.stringify({}),silent:true});const next=await apiFetch<Data>('/api/seller/withdrawals',{silent:true,cache:'no-store'});if(useAuthStore.getState().token===token){setData(next);setMessage('Request submitted for admin approval.');}}catch{setMessage('Request could not be submitted. Refresh and check eligibility.');}finally{setBusy(false);}}
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background}} edges={['top','bottom']}>
    <View style={[navigationHeaderLayout,{paddingHorizontal:20,paddingTop:SCREEN_TOP_SPACING,paddingBottom:8}]}>
      <Pressable accessibilityRole="button" onPress={()=>router.back()} accessibilityLabel="Back" style={navigationBackLayout(20)}><BackArrowIcon color={colors.secondary}/></Pressable>
      <Text style={[textStyles.titleSemibold,navigationTitleLayout,{color:colors.secondary}]}>Withdrawals</Text>
    </View>
    <ScrollView contentContainerStyle={{flexGrow:1,paddingHorizontal:24,paddingTop:8,paddingBottom:24,gap:16}} bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false}>
    {!!message&&<Text accessibilityRole="alert" style={{...textStyles.bodyM,color:colors.additionalText}}>{message}</Text>}
    {!data&&!!message&&<Button label="Try again" onPress={()=>setRefreshKey(value=>value+1)}/>}
    {!data&&!message&&<View style={{flexGrow:1,justifyContent:'center'}}><ActivityIndicator color={colors.secondary}/></View>}
    {data&&!data.verified&&<View style={{gap:12,flexDirection:'row',alignItems:'center',paddingVertical:12,borderBottomWidth:1,borderBottomColor:colors.grey}}><ShieldCheck size={24} color={colors.secondary}/><Text style={{...textStyles.bodyM,color:colors.additionalText,flex:1}}>Verify your identity to request a withdrawal.</Text><Pressable accessibilityRole="button" onPress={()=>router.push('/(admin)/identity-verification')} style={{minHeight:44,justifyContent:'center'}}><Text style={{...textStyles.bodyLSemibold,color:colors.secondary,textDecorationLine:'underline'}}>Verify</Text></Pressable></View>}
    {data?.rows.map(row=><View key={row.orderId} style={{borderBottomWidth:1,borderBottomColor:colors.grey,paddingVertical:20,gap:12}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:8}}>
        <Text style={{...textStyles.bodyLSemibold,color:colors.secondary,flexShrink:1}}>{row.itemName}</Text>
        <Text style={{...textStyles.bodyMMedium,color:colors.secondary}}>{row.requested?(row.state==='approved_held'?'Approved · funds held':'Awaiting review'):row.blockers.length||row.amount===null?'Not ready':'Eligible'}</Text>
      </View>
      <Text style={{...textStyles.titleSemibold,color:colors.secondary}}>{row.amount===null?'Earnings pending':`${row.currency} ${Number(row.amount).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2})}`}</Text>
      {row.blockers.map(reason=><Text key={reason} style={{...textStyles.bodyM,color:colors.additionalText}}>{reason}</Text>)}
      {row.requested?<Text style={{...textStyles.bodyM,color:colors.additionalText}}>{row.state==='approved_held'?'Awaiting payout. No transfer has been confirmed.':'Your request is with the admin for review.'}</Text>:<Button label="Request withdrawal" disabled={!data.verified||!!row.blockers.length||row.amount===null||busy} loading={busy} onPress={()=>void request(row.orderId)}/>}
    </View>)}
    {data&&!data.rows.length&&<View style={{flexGrow:1,alignItems:'center',justifyContent:'center',gap:16,paddingVertical:32}}>
      <View style={{width:80,height:80,borderRadius:40,backgroundColor:colors.secondary,alignItems:'center',justifyContent:'center'}}><Wallet size={36} color={colors.background}/></View>
      <Text style={{...textStyles.titleSemibold,color:colors.secondary,textAlign:'center'}}>No withdrawals yet</Text>
      <Text style={{...textStyles.bodyL,color:colors.additionalText,textAlign:'center',maxWidth:280}}>Eligible order earnings will appear here.</Text>
    </View>}
    {data&&!!data.rows.length&&<Text style={{...textStyles.bodyM,color:colors.additionalText}}>Approval does not confirm a bank transfer.</Text>}
  </ScrollView></SafeAreaView>;
}
