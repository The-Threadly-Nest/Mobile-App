import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AlertCircle, Check, ChevronDown, X } from 'lucide-react-native';
import { Text } from './Typography';
import { Input } from './Input';
import { Button } from './Button';
import { apiFetch } from '@/shared/utils/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { colors, textStyles } from '@/shared/utils/designTokens';

type Account = { accountCreated: boolean; ready: boolean; setupPending?: boolean; bank: { bankName: string; accountName: string; accountLast4: string } | null; requirementsPending: boolean };
type Bank = { code: string; name: string };
const endpoint = '/api/seller/payout-account';

export function PaymentDetailsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const token = useAuthStore(state => state.token);
  const [account, setAccount] = useState<Account | null>(null);
  const [entityType, setEntityType] = useState<'individual' | 'company' | null>(null);
  const [consent, setConsent] = useState(false);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [selectedBank, setSelectedBank] = useState<Bank | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const submitting = useRef(false);
  const hostedOpen = useRef(false);
  const currentSession = useCallback((current: number) => generation.current === current && useAuthStore.getState().token === token, [token]);

  useEffect(() => {
    const current = ++generation.current;
    if (!visible) return;
    setLoading(true); setAccount(null); setError(''); setBusy(false);
    setEntityType(null); setConsent(false); setEditing(false); setPickerOpen(false);
    setBanks([]); setSelectedBank(null); setSearch(''); setAccountNumber('');
    submitting.current = false; hostedOpen.current = false;
    apiFetch<Account>(endpoint, { silent: true, cache: 'no-store' }).then(value => {
      if (currentSession(current)) {
        setAccount(value);
        if (!value.accountCreated && value.setupPending) setError('Your previous account setup could not be confirmed. We need to check that attempt before starting another.');
      }
    }).catch(cause => {
      if (currentSession(current)) setError(cause instanceof Error ? cause.message : 'Could not load payment details. Please try again.');
    }).finally(() => { if (currentSession(current)) setLoading(false); });
    return () => { generation.current++; };
  }, [visible, token, retry, currentSession]);

  const run = async (task: (current: number) => Promise<void>) => {
    if (submitting.current || !token) return;
    const current = generation.current;
    submitting.current = true; setBusy(true); setError('');
    try { await task(current); }
    catch (cause) { if (currentSession(current)) setError(cause instanceof Error ? cause.message : 'Could not update payment details. Please try again.'); }
    finally { if (currentSession(current)) { submitting.current = false; setBusy(false); } }
  };

  useEffect(() => {
    if (!visible) return;
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active' || !hostedOpen.current || submitting.current) return;
      hostedOpen.current = false;
      void run(async current => {
        const next = await apiFetch<Account>(endpoint, { silent: true, cache: 'no-store' });
        if (currentSession(current)) setAccount(next);
      });
    });
    return () => listener.remove();
  }, [visible, token, currentSession]);

  const createAccount = () => run(async current => {
    if (!entityType || !consent || account?.setupPending) return;
    const next = await apiFetch<Account>(endpoint, { method: 'POST', body: JSON.stringify({ consent: true, entityType }), silent: true, cache: 'no-store' });
    if (currentSession(current)) setAccount(next);
  });
  const selectBank = () => run(async current => {
    let next = banks;
    if (!next.length) next = (await apiFetch<{ banks: Bank[] }>(endpoint + '/banks', { silent: true, cache: 'no-store' })).banks;
    if (currentSession(current)) { setBanks(next); setSearch(''); setPickerOpen(true); }
  });
  const saveBank = () => run(async current => {
    if (!selectedBank || !/^\d{10}$/.test(accountNumber)) return;
    const next = await apiFetch<Account>(endpoint + '/bank', { method: 'POST', body: JSON.stringify({ bankCode: selectedBank.code, accountNumber }), silent: true, cache: 'no-store' });
    if (currentSession(current)) { setAccount(next); setEditing(false); setSelectedBank(null); setAccountNumber(''); }
  });
  const completeSetup = () => run(async current => {
    const result = await apiFetch<{ url: string }>(endpoint + '/onboarding', { method: 'POST', body: JSON.stringify({}), silent: true, cache: 'no-store' });
    const target = new URL(result.url);
    if (target.protocol !== 'https:' || target.username || target.password || (target.hostname !== 'bachs.io' && !target.hostname.endsWith('.bachs.io'))) throw new Error('The account setup link could not be validated. Please try again.');
    if (!currentSession(current)) return;
    hostedOpen.current = true;
    try { await Linking.openURL(result.url); }
    catch (cause) { hostedOpen.current = false; throw cause; }
  });
  const close = () => { if (!busy) { if (pickerOpen) setPickerOpen(false); else onClose(); } };
  const showBankForm = Boolean(account?.accountCreated && (!account.bank || editing));
  const filteredBanks = banks.filter(bank => bank.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  return <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View accessibilityViewIsModal style={styles.panel}>
        {error ? <View style={styles.errorDialog}>
          <View style={styles.errorIcon}><AlertCircle size={32} color={colors.background}/></View>
          <Text accessibilityRole="header" style={styles.title}>Payment details</Text>
          <Text accessibilityRole="alert" style={[styles.body, {textAlign:'center'}]}>{error === 'Conflict' ? 'Account setup could not be confirmed. Please try checking its status again.' : error}</Text>
          <Button label="OK" onPress={() => setError('')}/>
        </View> : <>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>{pickerOpen ? 'Select bank' : 'Payment details'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={pickerOpen ? 'Close bank list' : 'Close payment details'} disabled={busy} onPress={close} style={styles.close}><X size={24} color={colors.secondary}/></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {loading ? <ActivityIndicator accessibilityLabel="Loading payment details" color={colors.secondary} style={styles.loader}/> : pickerOpen ? <>
            <Input variant="outlined" label="Search banks" value={search} onChangeText={setSearch} autoCorrect={false} autoFocus/>
            {filteredBanks.map(bank => <Pressable key={bank.code} accessibilityRole="radio" accessibilityState={{ checked: selectedBank?.code === bank.code }} onPress={() => { setSelectedBank(bank); setPickerOpen(false); }} style={styles.bankRow}>
              <Text style={[styles.body, { flex: 1 }]}>{bank.name}</Text>{selectedBank?.code === bank.code ? <Check size={20} color={colors.secondary}/> : null}
            </Pressable>)}
            {!filteredBanks.length ? <Text style={styles.note}>No banks found.</Text> : null}
          </> : account ? <>
            {!account.accountCreated && account.setupPending ? <Button label="Check setup status" onPress={() => setRetry(value => value + 1)}/> : !account.accountCreated ? <>
              <Text style={styles.label}>Account type</Text>
              <View style={styles.choices}>
                {(['individual', 'company'] as const).map(type => <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: entityType === type }} disabled={busy} onPress={() => setEntityType(type)} style={[styles.choice, entityType === type && styles.choiceSelected]}>
                  <Text style={styles.body}>{type === 'individual' ? 'Individual' : 'Company'}</Text>
                </Pressable>)}
              </View>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} disabled={busy} onPress={() => setConsent(value => !value)} style={styles.consent}>
                <View style={[styles.checkbox, consent && styles.checkboxSelected]}>{consent ? <Check size={15} color={colors.background}/> : null}</View>
                <Text style={[styles.note, { flex: 1 }]}>I agree to verify my payout details.</Text>
              </Pressable>
              <Button label="Set up account" disabled={!entityType || !consent || busy} loading={busy} onPress={() => void createAccount()}/>
            </> : <>
              {account.bank && !editing ? <View style={styles.bankDetails}>
                <Text style={styles.label}>{account.bank.accountName}</Text>
                <Text style={styles.body}>{account.bank.bankName} · •••• {account.bank.accountLast4}</Text>
                {account.ready ? <Text style={styles.note}>Payout account ready</Text> : null}
                <Button label="Edit bank details" variant="accent" disabled={busy} onPress={() => { setEditing(true); setError(''); }}/>
              </View> : null}
              {showBankForm ? <>
                <Text style={styles.label}>Bank</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={selectedBank ? 'Bank: ' + selectedBank.name : 'Select bank'} disabled={busy} onPress={() => void selectBank()} style={styles.bankSelect}>
                  <Text style={[styles.body, { flex: 1 }]}>{selectedBank?.name || 'Select bank'}</Text><ChevronDown size={20} color={colors.secondary}/>
                </Pressable>
                <Input variant="outlined" label="Account number" value={accountNumber} onChangeText={value => setAccountNumber(value.replace(/\D/g, ''))} editable={!busy} keyboardType="number-pad" maxLength={10}/>
                <Text style={[styles.note, styles.formNote]}>Your account name will be confirmed by your bank.</Text>
                <Button label="Save bank details" loading={busy} disabled={!selectedBank || !/^\d{10}$/.test(accountNumber) || busy} onPress={() => void saveBank()}/>
                {editing && account.bank ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setEditing(false); setSelectedBank(null); setAccountNumber(''); setError(''); }} style={styles.cancel}><Text style={styles.label}>Cancel edit</Text></Pressable> : null}
              </> : null}
              {account.requirementsPending && !editing ? <View style={styles.requirements}>
                <Text style={styles.note}>Complete the remaining account checks to receive payouts.</Text>
                <Button label="Complete account setup" variant="accent" loading={busy} disabled={busy} onPress={() => void completeSetup()}/>
              </View> : null}
            </>}
          </> : null}
          {!loading && !account ? <Button label="Try again" onPress={() => setRetry(value => value + 1)}/> : null}
        </ScrollView>
        </>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  errorDialog: { gap: 24, alignItems:'stretch' },
  errorIcon: { width:64, height:64, borderRadius:32, alignSelf:'center', alignItems:'center', justifyContent:'center', backgroundColor:colors.secondary },
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: { width: '100%', maxWidth: 440, maxHeight: '85%', alignSelf: 'center', backgroundColor: colors.background, borderRadius: 24, padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  title: { ...textStyles.titleSemibold, color: colors.secondary, flex: 1 },
  label: { ...textStyles.bodyLSemibold, color: colors.secondary },
  body: { ...textStyles.bodyL, color: colors.body },
  note: { ...textStyles.bodyM, color: colors.additionalText },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  loader: { marginVertical: 24 },
  error: { ...textStyles.bodyM, color: colors.additionalText, marginVertical: 16 },
  choices: { flexDirection: 'row', gap: 12, marginTop: 8, marginBottom: 24 },
  choice: { flex: 1, minHeight: 48, borderRadius: 36, borderWidth: 1, borderColor: colors.grey, alignItems: 'center', justifyContent: 'center' },
  choiceSelected: { borderColor: colors.secondary, borderWidth: 2 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24, minHeight: 44 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: colors.secondary, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  checkboxSelected: { backgroundColor: colors.secondary },
  bankDetails: { gap: 12 },
  bankSelect: { minHeight: 56, borderRadius: 36, borderWidth: 1, borderColor: colors.grey, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, marginBottom: 24 },
  bankRow: { minHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.grey, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  formNote: { marginBottom: 24 },
  requirements: { gap: 16, marginTop: 24 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
