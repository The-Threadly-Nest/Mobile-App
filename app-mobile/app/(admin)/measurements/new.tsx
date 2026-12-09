import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect } from "react";
import { View, Pressable, ScrollView, StyleSheet, useWindowDimensions, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { Plus, Trash2, Check } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { useAudioRecorder, AudioModule, setAudioModeAsync } from "expo-audio";
import { VOICE_RECORDING_OPTIONS, voiceAttachment } from "@/shared/utils/voiceRecording";
import { apiFetch } from "@/shared/utils/apiClient";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { colors, radii, textStyles } from "@/shared/utils/designTokens";

function RecordVoiceIcon({ color = "#453332" }: { color?: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 19C15.31 19 18 16.31 18 13V8C18 4.69 15.31 2 12 2C8.69 2 6 4.69 6 8V13C6 16.31 8.69 19 12 19Z"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3 11V13C3 17.97 7.03 22 12 22C16.97 22 21 17.97 21 13V11"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9.10986 7.47993C10.8899 6.82993 12.8299 6.82993 14.6099 7.47993"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.0298 10.4799C11.2298 10.1499 12.4998 10.1499 13.6998 10.4799"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

interface CustomField {
  id: string;
  label: string;
  value: string;
}

const DEFAULT_MEASUREMENTS = [
  { key: "bust", label: "Bust", placeholder: "" },
  { key: "waist", label: "Waist", placeholder: "" },
  { key: "hip", label: "Hip", placeholder: "" },
  { key: "shoulder", label: "Shoulder", placeholder: "" },
  { key: "sleeveLength", label: "Sleeve Length", placeholder: "" },
  { key: "inseam", label: "Inseam", placeholder: "" },
];

export default function NewMeasurementScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const params = useLocalSearchParams<{
    customerName?: string;
    customerId?: string;
    bookingId?: string;
    orderId?: string;
    fulfillmentType?: string;
    serviceTitle?: string;
    appointmentTime?: string;
    returnToAssign?: string;
    standalone?: string;
  }>();
  const [customerName, setCustomerName] = useState(params.customerName || "");

  useEffect(() => {
    if (params.customerName) {
      setCustomerName(params.customerName);
    }
  }, [params.customerName]);
  const [entryMethod, setEntryMethod] = useState<"manual" | "voice">("manual");
  const [values, setValues] = useState<Record<string, string>>({
    bust: "",
    waist: "",
    hip: "",
    shoulder: "",
    sleeveLength: "",
    inseam: "",
  });
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customLabelInput, setCustomLabelInput] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingMeasurements, setLoadingMeasurements] = useState(true);
  const [measurementLoadError, setMeasurementLoadError] = useState("");
  const [resolvedCustomerId, setResolvedCustomerId] = useState(params.customerId);
  const [history, setHistory] = useState<Array<{ id: string; field: string; value: number; unit: string; recordedAt: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const { showAlert } = useAppAlert();

  useEffect(() => {
    let active = true;
    setLoadingMeasurements(true);
    setMeasurementLoadError("");
    (async () => {
      try {
        let customerId = params.customerId;
        let bookingRows: typeof history | undefined;
        if (params.bookingId && !customerId) {
          const prior = await apiFetch<{ customerId: string | null; measurements: typeof history }>(`/api/measurements/booking/${encodeURIComponent(params.bookingId)}`, { silent: true });
          customerId = prior.customerId || undefined;
          bookingRows = prior.measurements;
        } else if (!customerId && params.customerName) {
          const check = await apiFetch<{ customerId: string | null }>(`/api/measurements/check/${encodeURIComponent(params.customerName)}`, { silent: true });
          customerId = check.customerId || undefined;
        }
        const rows = bookingRows ?? (customerId ? await apiFetch<typeof history>(`/api/measurements/customer/${encodeURIComponent(customerId)}`, { silent: true }) : []);
        if (!active) return;
        setResolvedCustomerId(customerId);
        setHistory(rows);
        const latest = new Map<string, typeof rows[number]>();
        for (const row of rows) if (!latest.has(row.field)) latest.set(row.field, row);
        const standard: Record<string, string> = {};
        const custom: CustomField[] = [];
        for (const row of latest.values()) {
          const value = String(Math.round((row.unit === "cm" ? row.value / 2.54 : row.value) * 100) / 100);
          if (DEFAULT_MEASUREMENTS.some(item => item.key === row.field)) standard[row.field] = value;
          else custom.push({ id: row.id, label: row.field, value });
        }
        setValues(standard);
        setCustomFields(custom);
      } catch (error) {
        if (active) setMeasurementLoadError(error instanceof Error ? error.message : "Could not load previous measurements.");
      } finally { if (active) setLoadingMeasurements(false); }
    })();
    return () => { active = false; };
  }, [params.customerId, params.customerName, params.bookingId]);

  const handleValueChange = (key: string, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }));
  };

  const handleCustomValueChange = (id: string, val: string) => {
    setCustomFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, value: val } : f))
    );
  };

  const handleAddCustomField = () => {
    if (!customLabelInput.trim()) return;
    const newField: CustomField = {
      id: Date.now().toString(),
      label: customLabelInput.trim(),
      value: "",
    };
    setCustomFields((prev) => [...prev, newField]);
    setCustomLabelInput("");
    setShowAddCustom(false);
  };

  const handleRemoveCustomField = (id: string) => {
    setCustomFields((prev) => prev.filter((f) => f.id !== id));
  };

  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [retryAudioUri, setRetryAudioUri] = useState<string | null>(null);
  const audioAction = React.useRef(false);
  const uploadVoice = async (uri: string) => {
    setVoiceUploading(true);
    try {
        // Build multipart/form-data so the server receives the raw audio buffer
        const formData = new FormData();
        const attachment = voiceAttachment("measurement");
        if (Platform.OS === "web") {
          const response = await fetch(uri);
          formData.append("audio", await response.blob(), attachment.filename);
        } else formData.append("audio", {
          uri,
          name: attachment.filename,
          type: attachment.contentType,
        } as any);

        let res: { success: boolean; transcript: string; measurements: Record<string, string> } | null = null;
        let fetchError: unknown = null;

        try {
          res = await apiFetch<{ success: boolean; transcript: string; measurements: Record<string, string> }>(
            "/api/measurements/parse-voice",
            {
              method: "POST",
              body: formData,
              silent: true,
              timeoutMs: 90_000,
              retryCount: 0,
            }
          );
        } catch (err) {
          fetchError = err;
        }

        if (fetchError) {
          setRetryAudioUri(uri);
          showAlert("Upload Failed", (fetchError as any)?.message ?? "Network error — please check your connection.");
          return;
        } else if (res && res.measurements && Object.keys(res.measurements).length > 0) {
          setValues((prev) => ({ ...prev, ...res!.measurements }));
          const summary = Object.entries(res.measurements)
            .map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)}: ${v}`)
            .join(", ");
          setVoiceTranscript(summary);
        } else {
          setVoiceTranscript("Audio processed — no measurements detected. Fill values below.");
        }

        setRetryAudioUri(null);
        setEntryMethod("manual");
    } catch (error) { setRetryAudioUri(uri); showAlert('Audio processing failed', (error as Error).message || 'Please retry.'); }
    finally { setVoiceUploading(false); }
  };

  const handleToggleVoiceRecord = async () => {
    if (audioAction.current || voiceUploading) return;
    audioAction.current = true;
    try {
      if (retryAudioUri && !isRecording) { await uploadVoice(retryAudioUri); return; }
      if (!isRecording) {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) {
          showAlert("Permission Required", "Microphone access is needed to record voice measurements.");
          return;
        }

        // prepareToRecordAsync() initialises the file sink — MUST come before record()
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setIsRecording(true);
      } else {
        setIsRecording(false);
        await audioRecorder.stop();
        await setAudioModeAsync({ allowsRecording: false });

        // Give expo-audio a tick to finalise the file and populate .uri
        await new Promise((resolve) => setTimeout(resolve, 300));

        const uri = audioRecorder.uri;
        console.log("[Voice] Recording stopped. URI:", uri);

        if (!uri) {
          showAlert("Recording Failed", "No audio file was produced. Please try again.");
          setEntryMethod("manual");
          return;
        }

        await uploadVoice(uri);
      }
    } catch (err) {
      showAlert("Recording Error", (err as any)?.message ?? "An unexpected error occurred.");
      setIsRecording(false);
    } finally { audioAction.current = false; }
  };

  const handleSave = async () => {
    if (saving || isRecording || voiceUploading || loadingMeasurements || measurementLoadError) return;
    if (!customerName.trim()) {
      showAlert("Missing Name", "Please enter the customer's name before saving.");
      return;
    }

    setSaving(true);
    try {
      // Build final measurements payload
      const payload = {
        customerId: resolvedCustomerId,
        bookingId: params.bookingId,
        customerName: customerName.trim(),
        unit: "in",
        entryMethod,
        standard: values,
        custom: customFields.map((f) => ({ label: f.label, value: f.value })),
      };

      await apiFetch("/api/measurements", {
        method: "POST",
        body: JSON.stringify(payload),
        silent: true,
      });

      if (params.standalone === "true" || (!params.bookingId && !params.orderId && !params.returnToAssign)) {
        showAlert("Measurements saved", "The customer and their measurements are saved. They don't need an app account.");
        router.replace("/(admin)/customers" as any);
        return;
      }
      router.replace({
        pathname: "/(admin)/escalations/assign",
        params: {
          bookingId: params.bookingId,
          orderId: params.orderId,
          fulfillmentType: params.fulfillmentType || "custom_fit",
          customerName: customerName.trim(),
          serviceTitle: params.serviceTitle,
          appointmentTime: params.appointmentTime,
        },
      } as any);
    } catch (err) {
      showAlert("Save Failed", "Could not save the measurement sheet. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={isLandscape ? undefined : Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            styles.scrollContent,
            isLandscape && { maxWidth: 680, alignSelf: "center", width: "100%" },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Header */}
          <View style={[[styles.header, isLandscape && { marginBottom: 16 }], navigationHeaderLayout]}>
            <Pressable
                onPress={() => router.canGoBack() ? router.back() : router.replace("/(admin)/dashboard")}
              style={({ pressed }) => [navigationBackLayout(24), { opacity: pressed ? 0.7 : 1 }]}
             hitSlop={10}>
              <BackArrowIcon size={24} color="#453332" />
            </Pressable>

            <Text style={[[styles.headerTitle, isLandscape && { fontSize: 22 }], navigationTitleLayout]}>
              {history.length ? "Edit Measurements" : "New Measurement"}
            </Text>
          </View>

          {/* Customer Input Section */}
          <View style={styles.sectionGroup}>
            <Text style={styles.sectionLabel}>Customer</Text>
            <View style={styles.inputContainer}>
              <TextInput
                disableFullscreenUI={true}
                style={styles.textInput}
                placeholder="e.g. Chiamaka O."
                placeholderTextColor="#453332"
                value={customerName}
                onChangeText={setCustomerName}
              />
            </View>
          </View>

          {/* Entry Method Segmented Pill */}
          {loadingMeasurements ? <ActivityIndicator color="#453332" /> : null}
          {measurementLoadError ? <Text accessibilityRole="alert">{measurementLoadError} Please go back and reopen this customer before saving.</Text> : null}
          {history.length ? <View style={styles.sectionGroup}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory(value => !value)} style={{ padding: 16, borderRadius: 16, backgroundColor: "#DFDFDF", gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Text style={typeScale.label}>Measurement history</Text><Text>{showHistory ? "Hide −" : "View +"}</Text></View>
              <Text style={typeScale.caption}>Updated {new Date(history[0].recordedAt).toLocaleDateString()} · Latest values filled below</Text>
            </Pressable>
            {showHistory ? <ScrollView style={{ maxHeight: 240, marginTop: 10 }} nestedScrollEnabled>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {history.map(row => <View key={row.id} style={{ width: "47%", padding: 10, borderRadius: 12, backgroundColor: "#FFFFFF", gap: 3 }}>
                  <Text style={typeScale.caption}>{DEFAULT_MEASUREMENTS.find(item => item.key === row.field)?.label || row.field.replace(/([a-z])([A-Z])/g, "$1 $2")}</Text>
                  <Text style={typeScale.button}>{row.value} {row.unit}</Text>
                  <Text style={typeScale.caption}>{new Date(row.recordedAt).toLocaleDateString()}</Text>
                </View>)}
              </View>
            </ScrollView> : null}
          </View> : null}
          <View style={styles.sectionGroup}>
            <Text style={styles.sectionLabel}>Entry Method</Text>
            <View style={styles.segmentContainer}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: entryMethod === "manual" }}
                onPress={() => setEntryMethod("manual")}
                style={({ pressed }) => [
                  styles.segmentBtn,
                  entryMethod === "manual" ? styles.segmentBtnActive : styles.segmentBtnInactive,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[styles.segmentRadio, entryMethod === "manual" && styles.segmentRadioActive]}>
                  {entryMethod === "manual" ? <View style={styles.segmentRadioDot}/> : null}
                </View>
                <Text
                  style={[
                    styles.segmentText,
                    entryMethod === "manual" ? styles.segmentTextActive : styles.segmentTextInactive,
                  ]}
                >
                  Manual
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: entryMethod === "voice" }}
                onPress={() => setEntryMethod("voice")}
                style={({ pressed }) => [
                  styles.segmentBtn,
                  entryMethod === "voice" ? styles.segmentBtnActive : styles.segmentBtnInactive,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[styles.segmentRadio, entryMethod === "voice" && styles.segmentRadioActive]}>
                  {entryMethod === "voice" ? <View style={styles.segmentRadioDot}/> : null}
                </View>
                <Text
                  style={[
                    styles.segmentText,
                    entryMethod === "voice" ? styles.segmentTextActive : styles.segmentTextInactive,
                  ]}
                >
                  Voice
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Voice Mode Record Button Pill */}
          {entryMethod === "voice" ? (
            <Pressable
              onPress={handleToggleVoiceRecord}
              disabled={voiceUploading}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.voiceRecordPill,
                isRecording && styles.voiceRecordPillActive,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <View style={styles.voiceIconWrapper}>
                <RecordVoiceIcon color={isRecording ? "#FFFDF9" : "#453332"} />
              </View>
              <Text
                style={[[
                  styles.voiceRecordText,
                  isRecording && styles.voiceRecordTextActive,
                ], { color: "#000000" }]}
              >
                {voiceUploading ? "Processing audio…" : retryAudioUri ? "Retry audio upload" : isRecording ? "Recording... (Tap to stop)" : "Record"}
              </Text>
            </Pressable>
          ) : (
            <>
              {/* Spoken Voice Output Banner */}
              {voiceTranscript ? (
                <View style={styles.transcriptBanner}>
                  <Text style={styles.transcriptLabel}>Spoken Voice Output</Text>
                  <Text style={styles.transcriptText}>"{voiceTranscript}"</Text>
                </View>
              ) : null}

              {/* WHAT HAPPENS NEXT Badge */}
              <Text style={styles.badgeText}>MEASUREMENTS · INCHES</Text>

              {/* 2-Column Measurement Grid */}
              <View style={styles.gridContainer}>
                {DEFAULT_MEASUREMENTS.map((item) => (
                  <View key={item.key} style={styles.gridItem}>
                    <Text style={styles.gridLabel}>{item.label}</Text>
                    <View style={styles.gridInputBox}>
                      <TextInput
                        disableFullscreenUI={true}
                        style={styles.gridInput}
                        keyboardType="numeric"
                        placeholder={item.placeholder}
                        placeholderTextColor="#453332"
                        value={values[item.key] || ""}
                        onChangeText={(v) => handleValueChange(item.key, v)}
                      />
                    </View>
                  </View>
                ))}

                {/* Render Added Custom Fields in 2-Column Grid */}
                {customFields.map((field) => (
                  <View key={field.id} style={styles.gridItem}>
                    <View style={styles.customLabelRow}>
                      <Text style={styles.gridLabel}>{field.label}</Text>
                      <Pressable onPress={() => handleRemoveCustomField(field.id)}>
                        <Trash2 size={14} color="#F96951" />
                      </Pressable>
                    </View>
                    <View style={styles.gridInputBox}>
                      <TextInput
                        disableFullscreenUI={true}
                        style={styles.gridInput}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="#453332"
                        value={field.value}
                        onChangeText={(v) => handleCustomValueChange(field.id, v)}
                      />
                    </View>
                  </View>
                ))}
              </View>

              {/* Add Custom Field Inline Box */}
              {showAddCustom ? (
                <View style={styles.addCustomBox}>
                  <Text style={styles.addCustomTitle}>New Custom Field</Text>
                  <View style={styles.addCustomRow}>
                    <TextInput
                      disableFullscreenUI={true}
                      style={styles.addCustomInput}
                      placeholder="e.g. Neck, Ankle, Thigh"
                      placeholderTextColor="#453332"
                      value={customLabelInput}
                      onChangeText={setCustomLabelInput}
                      autoFocus
                    />
                    <Pressable
                      onPress={handleAddCustomField}
                      style={({ pressed }) => [styles.addCustomConfirmBtn, { opacity: pressed ? 0.8 : 1 }]}
                    >
                      <Check size={16} color="#FFFDF9" />
                    </Pressable>
                  </View>
                </View>
              ) : (
                /* Add Custom Field Button */
                <Pressable
                  onPress={() => setShowAddCustom(true)}
                  style={({ pressed }) => [styles.addCustomBtn, { opacity: pressed ? 0.75 : 1 }]}
                >
                  <Plus size={18} color="#453332" style={{ marginRight: 6 }} />
                  <Text style={styles.addCustomBtnText}>Add custom field</Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>

        {/* Pinned Bottom Action Bar */}
        <View style={[styles.saveBtnWrapper, isLandscape && { paddingTop: 6, paddingBottom: 10 }]}>
          <Pressable
            onPress={handleSave}
            disabled={saving || isRecording || voiceUploading || loadingMeasurements || Boolean(measurementLoadError)}
            style={({ pressed }) => [
              styles.saveBtn,
              isLandscape && { height: 44, borderRadius: 22 },
              { opacity: pressed || saving ? 0.85 : 1 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFDF9" />
            ) : (
              <Text style={[[styles.saveBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Save to Customer Profile</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  gap: 8, },
  backBtn: {
    width: 44,
    height: 44,



    alignItems: "center",
    justifyContent: "center",
    marginRight: 0,
  },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#000000",
    flex: 1,
  },
  sectionGroup: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#453332",
    marginBottom: 8,
  },
  inputContainer: {
    height: 54,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.3)",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  textInput: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 16,
    color: "#000000",
    height: "100%",
  },
  segmentContainer: {
    flexDirection: "row",
    minHeight: 56,
    gap: 12,
    alignItems: "center",
  },
  segmentBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: radii.button,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  segmentBtnInactive: {
    backgroundColor: colors.background,
    borderColor: colors.grey,
  },
  segmentText: {
    ...textStyles.bodyLSemibold,
  },
  segmentTextActive: {
    color: colors.background,
  },
  segmentTextInactive: {
    color: colors.secondary,
  },
  segmentRadio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  segmentRadioActive: { borderColor: colors.background },
  segmentRadioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.background },
  badgeText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
    color: "#000000",
    marginTop: 8,
    marginBottom: 16,
  },
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginBottom: 16,
  },
  gridItem: {
    width: "47.5%",
  },
  gridLabel: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
    marginBottom: 6,
  },
  customLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  gridInputBox: {
    height: 52,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.3)",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  gridInput: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 16,
    color: "#000000",
    height: "100%",
  },
  addCustomBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    marginBottom: 28,
  },
  addCustomBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#000000",
  },
  addCustomBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.2)",
    marginBottom: 24,
  },
  addCustomTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 13,
    color: "#000000",
    marginBottom: 6,
  },
  addCustomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addCustomInput: {
    flex: 1,
    height: 42,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.25)",
    paddingHorizontal: 12,
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#000000",
  },
  addCustomConfirmBtn: {
    width: 42,
    height: 42,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  voiceRecordPill: {
    height: 56,
    borderRadius: 36,
    backgroundColor: "rgba(69, 51, 50, 0.25)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 24,
  },
  voiceRecordPillActive: {
    backgroundColor: "#F96951",
  },
  voiceIconWrapper: {
    marginRight: 12,
  },
  voiceRecordText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#000000",
  },
  voiceRecordTextActive: {
    color: "#FFFFFF",
  },
  transcriptBanner: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.2)",
    marginBottom: 16,
  },
  transcriptLabel: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 12,
    color: "#000000",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  transcriptText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    color: "#000000",
  },
  saveBtnWrapper: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
    backgroundColor: "transparent",
  },
  saveBtn: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
    height: 58,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    ...typeScale.button,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
});
