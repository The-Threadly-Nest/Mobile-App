import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Palette, Check } from 'lucide-react-native';
import { Text } from './Typography';
import { Button } from './Button';
import { colors, radii, textStyles } from '../utils/designTokens';

const channel = ['00', '33', '66', '99', 'CC', 'FF'];
const palette = channel.flatMap(r => channel.flatMap(g => channel.map(b => `#${r}${g}${b}`)));
export default function DrawingColourPicker({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const valid = /^#[0-9a-f]{6}$/i.test(draft);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Open full colour palette" onPress={() => { setDraft(value); setOpen(true); }} style={s.trigger}>
      <Palette size={22} color={colors.secondary}/><Text style={s.label}>All colours</Text><View style={[s.preview,{backgroundColor:value}]}/>
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={s.overlay}><View accessibilityViewIsModal style={s.panel}>
        <Text style={s.title}>Choose a colour</Text>
        <ScrollView style={{maxHeight:300}} contentContainerStyle={s.grid}>
          {palette.map(colour => <Pressable key={colour} accessibilityRole="button" accessibilityLabel={colour} accessibilityState={{selected:draft.toUpperCase()===colour}} onPress={() => setDraft(colour)} style={[s.swatch,{backgroundColor:colour}]}>
            {draft.toUpperCase()===colour ? <View style={s.selection}><Check size={18} color={colors.background}/></View>:null}
          </Pressable>)}
        </ScrollView>
        <Text style={s.label}>Custom HEX colour</Text>
        <View style={s.hexRow}><View style={[s.preview,{backgroundColor:valid?draft:colors.grey}]}/><TextInput accessibilityLabel="Custom HEX colour" value={draft} onChangeText={setDraft} autoCapitalize="characters" autoCorrect={false} maxLength={7} placeholder="#453332" style={s.input}/></View>
        {!valid ? <Text style={s.hint}>Use # followed by six letters or numbers (0–9, A–F).</Text>:null}
        <Button label="Use colour" disabled={!valid} onPress={() => { onChange(draft.toUpperCase());setOpen(false); }}/>
        <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={s.cancel}><Text style={s.label}>Cancel</Text></Pressable>
      </View></View>
    </Modal>
  </>;
}
const s=StyleSheet.create({
  trigger:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10},
  label:{...textStyles.bodyLMedium,color:colors.secondary},title:{...textStyles.titleSemibold,color:colors.secondary},
  overlay:{flex:1,backgroundColor:'rgba(0,0,0,0.4)',justifyContent:'center',padding:24},
  panel:{backgroundColor:colors.background,borderRadius:24,padding:24,gap:16,maxHeight:'90%',width:'100%',maxWidth:440,alignSelf:'center'},
  grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:4},
  swatch:{width:44,height:44,borderRadius:8,borderWidth:1,borderColor:colors.grey,alignItems:'center',justifyContent:'center'},
  selection:{backgroundColor:colors.secondary,borderRadius:12,padding:2},
  preview:{width:28,height:28,borderRadius:14,borderWidth:1,borderColor:colors.grey},
  hexRow:{flexDirection:'row',alignItems:'center',gap:12},
  input:{...textStyles.bodyL,color:colors.body,borderWidth:1,borderColor:colors.grey,borderRadius:radii.input,minHeight:52,paddingHorizontal:18,flex:1},
  hint:{...textStyles.bodyM,color:colors.additionalText},cancel:{minHeight:44,alignItems:'center',justifyContent:'center'},
});
