import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { Text } from './Typography';
import { Input } from './Input';
import { Button } from './Button';
import { adminApi } from '@/shared/utils/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { colors, textStyles } from '@/shared/utils/designTokens';

export function PaymentDetailsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const token = useAuthStore(state => state.token);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const submitting = useRef(false);

  useEffect(() => {
    const current = ++generation.current;
    if (!visible) return;
    setLoading(true); setLoaded(false); setError('');
    setBankName(''); setAccountNumber(''); setAccountName('');
    adminApi.getProfile().then(({ fashionHouse }) => {
      if (generation.current !== current || useAuthStore.getState().token !== token) return;
      if (!fashionHouse) throw new Error('Your bank details could not be loaded.');
      setBankName(fashionHouse.bankName || '');
      setAccountNumber(fashionHouse.accountNumber || '');
      setAccountName(fashionHouse.accountName || '');
      setLoaded(true);
    }).catch(cause => {
      if (generation.current === current) setError(cause instanceof Error ? cause.message : 'Could not load bank details. Please try again.');
    }).finally(() => { if (generation.current === current) setLoading(false); });
    return () => { generation.current++; };
  }, [visible, token, retry]);

  const save = async () => {
    if (submitting.current || !loaded) return;
    if (!bankName.trim() || !accountName.trim() || !/^\d{10}$/.test(accountNumber.trim())) {
      setError('Enter a bank name, a 10-digit account number and the account holder’s name.');
      return;
    }
    submitting.current = true; setSaving(true); setError('');
    const current = generation.current;
    try {
      await adminApi.updatePaymentDetails({ bankName: bankName.trim(), accountNumber: accountNumber.trim(), accountName: accountName.trim() });
      if (generation.current === current && useAuthStore.getState().token === token) onClose();
    } catch (cause) {
      if (generation.current === current) setError(cause instanceof Error ? cause.message : 'Could not save bank details. Please try again.');
    } finally { submitting.current = false; setSaving(false); }
  };

  return <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (!saving) onClose(); }}>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View accessibilityViewIsModal style={styles.panel}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Payment details</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close payment details" disabled={saving} onPress={onClose} style={styles.close}>
            <X size={24} color={colors.secondary}/>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {loading ? <ActivityIndicator accessibilityLabel="Loading bank details" color={colors.secondary} style={styles.loader}/> : loaded ? <>
            <Input variant="outlined" label="Bank name" value={bankName} onChangeText={setBankName} editable={!saving} autoCorrect={false}/>
            <Input variant="outlined" label="Account number" value={accountNumber} onChangeText={value => setAccountNumber(value.replace(/\D/g, ''))} editable={!saving} keyboardType="number-pad" maxLength={10}/>
            <Input variant="outlined" label="Account name" value={accountName} onChangeText={setAccountName} editable={!saving} autoCorrect={false} autoCapitalize="words"/>
          </> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {!loading && !loaded ? <Button label="Try again" onPress={() => setRetry(value => value + 1)}/> : null}
          {loaded ? <Button label="Save changes" loading={saving} disabled={!bankName.trim() || !accountName.trim() || !/^\d{10}$/.test(accountNumber)} onPress={() => void save()}/> : null}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: { width: '100%', maxWidth: 440, maxHeight: '85%', alignSelf: 'center', backgroundColor: colors.background, borderRadius: 24, padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  title: { ...textStyles.titleSemibold, color: colors.secondary, flex: 1 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  loader: { marginVertical: 24 },
  error: { ...textStyles.bodyM, color: colors.additionalText, marginBottom: 16 },
});
