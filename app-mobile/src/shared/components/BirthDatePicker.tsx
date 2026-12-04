import React,{useState} from 'react';
import {Modal,View,Pressable,TextInput} from 'react-native';
import {Text} from './Typography';
import {colors,textStyles} from '../utils/designTokens';

export function validBirthDate(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T00:00:00Z');
  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&value<today;
}
export default function BirthDatePicker({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false),[month,setMonth]=useState(0),[year,setYear]=useState('2000');
 const y=Number(year),validYear=/^\d{4}$/.test(year)&&y>=1900&&y<=new Date().getFullYear();
 const first=validYear?new Date(y,month,1).getDay():0,days=validYear?new Date(y,month+1,0).getDate():0;
 function show(){const date=validBirthDate(value)?new Date(value+'T12:00:00'):new Date(2000,0,1);setMonth(date.getMonth());setYear(String(date.getFullYear()));setOpen(true);}
 function move(delta:number){if(!validYear)return;const date=new Date(y,month+delta,1);if(date.getFullYear()<1900||date>new Date())return;setMonth(date.getMonth());setYear(String(date.getFullYear()));}
 return <><Pressable accessibilityRole="button" accessibilityLabel="Choose date of birth" onPress={show} style={{borderWidth:1,borderColor:colors.grey,borderRadius:36,padding:16,minHeight:52}}><Text style={{...textStyles.bodyL,color:value?colors.body:colors.additionalText}}>{value||'Select date of birth'}</Text></Pressable>
 <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><View style={{flex:1,justifyContent:'center',padding:24,backgroundColor:'#0006'}}><View accessibilityViewIsModal style={{backgroundColor:colors.background,borderRadius:24,padding:24,gap:16}}>
 <Text accessibilityRole="header" style={{...textStyles.titleSemibold,color:colors.secondary}}>Date of birth</Text>
 <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
 <Pressable accessibilityLabel="Previous month" onPress={()=>move(-1)} style={{padding:12}}><Text>‹</Text></Pressable>
 <Text>{new Date(2000,month,1).toLocaleDateString('en-GB',{month:'long'})}</Text>
 <TextInput accessibilityLabel="Birth year" keyboardType="number-pad" maxLength={4} value={year} onChangeText={setYear} style={{...textStyles.bodyL,color:colors.body,borderWidth:1,borderColor:colors.grey,borderRadius:12,padding:10,minWidth:72,backgroundColor:colors.background}}/>
 <Pressable accessibilityLabel="Next month" onPress={()=>move(1)} style={{padding:12}}><Text>›</Text></Pressable></View>
 <View style={{flexDirection:'row',flexWrap:'wrap'}}>{['S','M','T','W','T','F','S'].map((day,i)=><Text key={'h'+i} style={{width:'14.285%',textAlign:'center',paddingVertical:8,color:colors.additionalText}}>{day}</Text>)}
 {Array.from({length:first+days},(_,i)=>{const day=i-first+1;if(day<1)return <View key={i} style={{width:'14.285%'}}/>;const date=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`,enabled=validBirthDate(date),selected=value===date;return <Pressable key={i} accessibilityLabel={date} accessibilityState={{selected,disabled:!enabled}} disabled={!enabled} onPress={()=>{onChange(date);setOpen(false);}} style={{width:'14.285%',minHeight:44,justifyContent:'center',borderRadius:22,backgroundColor:selected?colors.primary:colors.background,opacity:enabled?1:0.3}}><Text style={{textAlign:'center',color:selected?colors.background:colors.body}}>{day}</Text></Pressable>;})}</View>
 {!validYear&&<Text>Enter a valid four-digit birth year.</Text>}
 <Pressable accessibilityRole="button" onPress={()=>setOpen(false)} style={{minHeight:48,justifyContent:'center',alignItems:'center',borderRadius:36,backgroundColor:colors.secondary}}><Text style={{...textStyles.bodyLSemibold,color:colors.background}}>Cancel</Text></Pressable>
 </View></View></Modal></>;
}
