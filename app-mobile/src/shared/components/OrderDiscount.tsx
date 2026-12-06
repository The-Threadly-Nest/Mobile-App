import React,{useState} from 'react';
import {Modal,View,Pressable,TextInput,StyleSheet} from 'react-native';
import {Text} from './Typography';
import {Button} from './Button';
import {colors,radii,textStyles} from '../utils/designTokens';
import {apiFetch} from '../utils/apiClient';
import {useAppAlert} from '../hooks/useAppAlert';

export default function OrderDiscount({orderId,subtotal,onSaved}:{orderId:string;subtotal:number;onSaved:()=>void}){
 const [open,setOpen]=useState(false),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const {showAlert}=useAppAlert();
 const value=Number(amount), valid=/^\d+$/.test(amount)&&Number.isSafeInteger(value)&&value>0&&value<subtotal&&reason.trim().length>=3;
 const save=async()=>{if(!valid||busy)return;setBusy(true);try{
   await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/discount`,{method:'POST',silent:true,body:JSON.stringify({amount:value,reason:reason.trim()})});
   setOpen(false);onSaved();showAlert('Discount saved','The agreed price and VAT have been updated.');
 }catch(e){showAlert('Could not apply discount',e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}};
 return <><Button label="Apply negotiated discount" variant="accent" onPress={()=>{setAmount('');setReason('');setOpen(true);}}/>
 <Modal visible={open} transparent animationType="fade" onRequestClose={()=>{if(!busy)setOpen(false);}}>
 <View style={s.overlay}><View style={s.panel} accessibilityViewIsModal>
 <Text style={s.title}>Negotiated discount</Text>
 <Text style={s.body}>Applies before VAT, in whole currency units. Orders with an existing checkout or payment cannot be changed.</Text>
 <Text style={s.label}>Discount amount</Text><TextInput accessibilityLabel="Discount amount" style={s.input} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={10}/>
 <Text style={s.label}>Reason agreed with customer</Text><TextInput accessibilityLabel="Discount reason" style={s.input} value={reason} onChangeText={setReason} maxLength={200}/>
 {valid?<Text style={s.body}>New subtotal: {(subtotal-value).toLocaleString()} · VAT: {Math.round((subtotal-value)*0.075).toLocaleString()}</Text>:null}
 <Button label="Save discount" disabled={!valid} loading={busy} onPress={()=>void save()}/>
 <Button label="Cancel" variant="soft" disabled={busy} onPress={()=>setOpen(false)}/>
 </View></View></Modal></>;
}
const s=StyleSheet.create({overlay:{flex:1,justifyContent:'center',padding:24,backgroundColor:'rgba(0,0,0,0.4)'},panel:{width:'100%',maxWidth:440,alignSelf:'center',padding:24,gap:16,borderRadius:24,backgroundColor:colors.background},title:{...textStyles.titleSemibold,color:colors.secondary},body:{...textStyles.bodyM,color:colors.additionalText},label:{...textStyles.bodyLMedium,color:colors.secondary},input:{...textStyles.bodyL,color:colors.body,minHeight:52,borderRadius:radii.input,borderWidth:1,borderColor:colors.grey,paddingHorizontal:18}});
