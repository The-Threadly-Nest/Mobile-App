import { typeScale } from "@/shared/utils/typeScale";
import { useVoicePlayback } from "@/shared/hooks/useVoicePlayback";
import React, { useState, useEffect, useRef } from "react";
import { formatChatDate } from "@/shared/utils/formatters";
import { View, ScrollView, Pressable, KeyboardAvoidingView, Keyboard, Platform, ActivityIndicator, StyleSheet, Image, Animated, Easing } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import {
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Camera,
  Smile,
  Send,
  MessageSquare,
  Check,
  CheckCheck,
  Mic,
  Play,
  Pause,
  Trash2,
} from "lucide-react-native";
import { useAudioRecorder, useAudioRecorderState, AudioModule, setAudioModeAsync } from "expo-audio";
import { VOICE_RECORDING_OPTIONS, voiceAttachment } from "@/shared/utils/voiceRecording";
import AnimatedWaveform from "@/shared/components/AudioWaveform";
import * as ImagePicker from "expo-image-picker";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch, staffApi } from "@/shared/utils/apiClient";
import { uploadFile } from "@/shared/utils/upload";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import BottomAnchoredChatScrollView from "@/shared/components/BottomAnchoredChatScrollView";
import MessageDeleteMenu from "@/shared/components/MessageDeleteMenu";
import {
  createChatCacheOwner,
  readChatCache,
  writeChatCache,
} from "@/shared/services/chatCache";

interface StaffMember {
  id: string;
  name: string;
  role: string;
  initial: string;
  unreadCount?: number;
  online?: boolean;
  lastSeenAt?: string | null;
}

interface ChatMessage {
  id: string;
  sender: "me" | "staff";
  senderName?: string;
  text?: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  createdAt?: string;
  deletedForEveryoneAt?: string;
  time?: string;
  status?: "Sent" | "Delivered" | "Read";
}

const EMOJIS = ["😊", "👍", "✂️", "👗", "✨", "🪡", "🧵", "❤️", "🙌", "🔥", "👌", "👏"];

// WhatsApp-style message tail components
const SentTail = () => (
  <View
    style={{
      position: "absolute",
      bottom: 0,
      right: -7,
      width: 0,
      height: 0,
      borderTopWidth: 9,
      borderTopColor: "#453332",
      borderLeftWidth: 9,
      borderLeftColor: "transparent",
    }}
  />
);

const ReceivedTail = ({ color = "rgba(69, 51, 50,0.12)" }: { color?: string }) => (
  <View
    style={{
      position: "absolute",
      bottom: 0,
      left: -7,
      width: 0,
      height: 0,
      borderTopWidth: 9,
      borderTopColor: color,
      borderRightWidth: 9,
      borderRightColor: "transparent",
    }}
  />
);

export default function AdminStaffChatScreen() {
  const params = useLocalSearchParams<{ staffId?: string }>();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.role);
  const email = useAuthStore((s) => s.email);
  const cacheOwner = createChatCacheOwner(role, email);

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [selectedMessageForDeletion, setSelectedMessageForDeletion] = useState<ChatMessage | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);

  // Audio Recording & Playback state via expo-audio
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recordingState = useAudioRecorderState(audioRecorder, 100);
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const { playingAudioId, togglePlayAudio, stopPlayback } = useVoicePlayback();
  const voiceSendLock = useRef(false);
  const timerRef = useRef<any>(null);

  const { showAlert } = useAppAlert();
  const insets = useSafeAreaInsets();
  const hydratedStaffIdRef = useRef<string | null>(null);

  const mapHistoryTurn = (turn: any, index: number, historyLength: number): ChatMessage => {
    const isMe = turn.role === "admin" || turn.role === "model";
    const rawTime = turn.createdAt || turn.timestamp || turn.time;
    return {
      id: turn.id || `legacy-${index}`,
      sender: isMe ? "me" : "staff",
      senderName: isMe ? undefined : selectedStaff?.name,
      text: turn.deletedForEveryoneAt ? "This message was deleted" : turn.text,
      imageUrl: turn.deletedForEveryoneAt ? undefined : turn.imageUrl,
      audioUrl: turn.deletedForEveryoneAt ? undefined : turn.audioUrl,
      audioDuration: turn.deletedForEveryoneAt ? undefined : turn.audioDuration,
      createdAt: turn.createdAt,
      deletedForEveryoneAt: turn.deletedForEveryoneAt,
      time: rawTime
        ? new Date(rawTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "",
      status: isMe ? (turn.read === true ? "Read" : "Delivered") : undefined,
    };
  };

  // Fetch real staff from API if available
  useEffect(() => {
    (async () => {
      if (!token) return;
      try {
        const data = await staffApi.getStaff();
        if (Array.isArray(data) && data.length > 0) {
          const mapped: StaffMember[] = data.map((st: any, idx: number) => {
            const name = st.name || (st.email ? st.email.split("@")[0] : `Staff ${idx + 1}`);
            return {
              id: st.id,
              name: name.charAt(0).toUpperCase() + name.slice(1),
              role: st.lastMessage || "Atelier Floor Staff",
              initial: name.charAt(0).toUpperCase(),
              unreadCount: typeof st.unreadCount === "number" ? st.unreadCount : (idx === 0 ? 1 : 0),
              online: st.online === true,
              lastSeenAt: typeof st.lastSeenAt === "string" ? st.lastSeenAt : null,
            };
          });
          setStaffList(mapped);
          if (params.staffId) {
            const found = mapped.find((s) => s.id === params.staffId);
            if (found) setSelectedStaff(found);
          } else if (mapped.length > 0) {
            setSelectedStaff(mapped[0]);
          }
        }
      } catch (e) {
        console.warn("Failed to fetch staff list for chat", e);
      }
    })();
  }, [token, params.staffId]);

  // Load session history for selected staff
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!token || !selectedStaff) return;
      hydratedStaffIdRef.current = null;
      setLoading(true);
      setMessages([]); // Reset messages immediately to avoid showing old/mock messages during fetch
      try {
        const cached = await readChatCache<ChatMessage[]>(
          cacheOwner,
          "admin-staff",
          selectedStaff.id
        );
        if (cancelled) return;
        if (cached) {
          setMessages(Array.isArray(cached) ? cached : []);
          hydratedStaffIdRef.current = selectedStaff.id;
          setLoading(false);
        }

        const body = await apiFetch<any>(`/api/chat/session/${selectedStaff.id}`, { silent: true });
        if (cancelled) return;
        if (cancelled) return;
        if (Array.isArray(body.history) && body.history.length > 0) {
          const formatted: ChatMessage[] = body.history.map(mapHistoryTurn);
          setMessages(formatted);
          hydratedStaffIdRef.current = selectedStaff.id;
          void writeChatCache(cacheOwner, "admin-staff", selectedStaff.id, formatted);
        } else {
          setMessages([]);
          hydratedStaffIdRef.current = selectedStaff.id;
          void writeChatCache<ChatMessage[]>(cacheOwner, "admin-staff", selectedStaff.id, []);
        }
      } catch (e) {
        console.warn("Failed to load staff chat history", e);
      } finally {
        if (!cancelled) {
          hydratedStaffIdRef.current = selectedStaff.id;
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cacheOwner, selectedStaff, token]);

  useEffect(() => {
    if (loading || !selectedStaff || hydratedStaffIdRef.current !== selectedStaff.id) return;
    void writeChatCache(cacheOwner, "admin-staff", selectedStaff.id, messages);
  }, [cacheOwner, loading, messages, selectedStaff]);

  const handleSend = async () => {
    const textToSend = inputText.trim();
    if (!textToSend || sending || !selectedStaff) return;

    const newMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      sender: "me",
      text: textToSend,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: "Delivered",
      createdAt: new Date().toISOString(),
    };

    setInputText("");
    setSending(true);
    // Add optimistic message then scroll once — single source of truth for scroll
    setMessages((prev) => [...prev, newMsg]);

    try {
      if (token) {
        const result = await apiFetch<{ turn: any }>("/api/chat/message", {
          method: "POST",
          body: JSON.stringify({ fashionHouseId: selectedStaff.id, message: textToSend }),
        });
        const saved = mapHistoryTurn(result.turn, messages.length, messages.length + 1);
        setMessages((prev) => prev.map((item) => item.id === newMsg.id ? saved : item));
      }
    } catch (e) {
      console.warn("Failed to send admin message", e);
      setMessages((prev) => prev.filter((item) => item.id !== newMsg.id));
      setInputText(textToSend);
      showAlert("Message not sent", "Please check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const handlePickImage = async (source: "library" | "camera" = "library") => {
    const selectedStaffId = selectedStaff?.id;
    if (!selectedStaffId) return;
    try {
      const permission = source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showAlert("Permission Required", "Please allow access to your photos to attach images.");
        return;
      }

      const result = await (source === "camera" ? ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.7,
      }) : ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.7,
      }));

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setUploadingImage(true);
        const filename = asset.fileName || `chat-${Date.now()}.jpg`;
        const mimeType = asset.mimeType || "image/jpeg";

        try {
          const uploaded = await uploadFile(asset.uri, filename, mimeType);
          const createdAt = new Date().toISOString();
          const imageMsg: ChatMessage = {
            id: `temp-${Date.now()}`,
            sender: "me",
            imageUrl: uploaded.fileUrl || asset.uri,
            createdAt,
            time: new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            status: "Delivered",
          };
          setMessages((prev) => [...prev, imageMsg]);
          const response = await apiFetch<{ turn: any }>("/api/chat/message", {
            method: "POST",
            body: JSON.stringify({ fashionHouseId: selectedStaffId, imageUrl: imageMsg.imageUrl }),
          });
          const saved = mapHistoryTurn(response.turn, messages.length, messages.length + 1);
          setMessages((prev) => prev.map((item) => item.id === imageMsg.id ? saved : item));
        } catch (e: any) {
          showAlert("Upload Error", e.message || "Failed to upload image.");
        } finally {
          setUploadingImage(false);
        }
      }
    } catch (e: any) {
      showAlert("Image Selection Error", e.message || "Failed to pick image.");
    }
  };

  // Audio Recording Handlers (expo-audio)
  const startRecording = async () => {
    if (sending || voiceSendLock.current) return;
    stopPlayback();
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        showAlert("Permission Denied", "Microphone permission is required to record voice notes.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsRecording(true);
      setIsPaused(false);
      setRecordingDuration(0);

      timerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      showAlert("Recording Error", err.message || "Failed to start recording.");
    }
  };

  const cancelRecording = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      await audioRecorder.stop();
    } catch { }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => { });
    setIsRecording(false);
    setIsPaused(false);
    setRecordingDuration(0);
  };

  const togglePauseRecording = async () => {
    if (!isRecording) return;
    try {
      if (isPaused) {
        audioRecorder.record();
        setIsPaused(false);
        timerRef.current = setInterval(() => {
          setRecordingDuration((prev) => prev + 1);
        }, 1000);
      } else {
        if (timerRef.current) clearInterval(timerRef.current);
        audioRecorder.pause();
        setIsPaused(true);
      }
    } catch (err: any) {
      console.warn("Failed to toggle pause recording", err);
    }
  };

  const stopAndSendRecording = async () => {
    if (voiceSendLock.current) return;
    voiceSendLock.current = true;
    setSending(true);
    if (timerRef.current) clearInterval(timerRef.current);

    try {
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      const finalDuration = recordingDuration;
      setIsRecording(false);
      setIsPaused(false);
      setRecordingDuration(0);

      await setAudioModeAsync({ allowsRecording: false });
      if (!uri) throw new Error("No audio was recorded. Please try again.");

      const attachment = voiceAttachment();
      const uploaded = await uploadFile(uri, attachment.filename, attachment.contentType);
      if (!uploaded.fileUrl) throw new Error("The voice note could not be uploaded. Please try again.");
      const audioUrl = uploaded.fileUrl;

      const newMsg: ChatMessage = {
        id: `temp-${Date.now()}`,
        sender: "me",
        audioUrl,
        audioDuration: finalDuration,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        status: "Delivered",
      };

      setMessages((prev) => [...prev, newMsg]);

      if (token && selectedStaff) {
        const response = await apiFetch<{ turn: any }>("/api/chat/message", {
          method: "POST",
          body: JSON.stringify({
            fashionHouseId: selectedStaff.id,
            message: "",
            audioUrl,
            audioDuration: finalDuration,
          }),
        });
        const saved = mapHistoryTurn(response.turn, messages.length, messages.length + 1);
        setMessages((prev) => prev.map((item) => item.id === newMsg.id ? saved : item));
      }
    } catch (err: any) {
      showAlert("Error", err.message || "Failed to send voice note.");
    } finally {
      voiceSendLock.current = false;
      setSending(false);
    }
  };

  const canDeleteSelectedForEveryone = (() => {
    if (!selectedMessageForDeletion || selectedMessageForDeletion.sender !== "me") return false;
    if (selectedMessageForDeletion.deletedForEveryoneAt || !selectedMessageForDeletion.createdAt) return false;
    const sentAt = new Date(selectedMessageForDeletion.createdAt).getTime();
    return Number.isFinite(sentAt) && Date.now() - sentAt <= 10 * 60 * 1000;
  })();

  const openMessageDeleteMenu = (message: ChatMessage) => {
    if (message.id.startsWith("temp-") || deletingMessageId) return;
    setSelectedMessageForDeletion(message);
  };

  const handleDeleteForEveryone = async () => {
    if (!selectedMessageForDeletion || !selectedStaff || !canDeleteSelectedForEveryone) return;
    const messageId = selectedMessageForDeletion.id;
    setDeletingMessageId(messageId);
    try {
      const response = await apiFetch<{ message: any }>(`/api/chat/messages/${messageId}`, {
        method: "DELETE",
        body: JSON.stringify({ fashionHouseId: selectedStaff.id }),
      });
      setMessages((prev) => prev.map((item) => item.id === messageId
        ? mapHistoryTurn(response.message, 0, 1)
        : item));
      setSelectedMessageForDeletion(null);
    } catch (error: any) {
      showAlert("Couldn't delete message", error?.message || "Please try again.");
    } finally {
      setDeletingMessageId(null);
    }
  };

  const handleDeleteForMe = async () => {
    if (!selectedMessageForDeletion || !selectedStaff) return;
    const messageId = selectedMessageForDeletion.id;
    setDeletingMessageId(messageId);
    try {
      await apiFetch(`/api/chat/messages/${messageId}/me`, {
        method: "DELETE",
        body: JSON.stringify({ fashionHouseId: selectedStaff.id }),
      });
      setMessages((prev) => prev.filter((item) => item.id !== messageId));
      setSelectedMessageForDeletion(null);
    } catch (error: any) {
      showAlert("Couldn't delete message", error?.message || "Please try again.");
    } finally {
      setDeletingMessageId(null);
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const formatDateHeader = (timeOrDate?: string): string => {
    if (!timeOrDate) return "Today";
    const date = new Date(timeOrDate);
    if (isNaN(date.getTime())) return timeOrDate;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const timeStr = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    if (msgDate.getTime() === today.getTime()) {
      return `Today, ${timeStr}`;
    } else if (msgDate.getTime() === yesterday.getTime()) {
      return `Yesterday, ${timeStr}`;
    } else {
      const formattedDate = formatChatDate(date);
      return `${formattedDate}, ${timeStr}`;
    }
  };

  if (!selectedStaff) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#453332" />
        </View>
      </SafeAreaView>
    );
  }

  const lastSeenLabel = selectedStaff.online
    ? "Online"
    : selectedStaff.lastSeenAt
      ? `Last seen ${new Date(selectedStaff.lastSeenAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`
      : "Offline";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Header Bar */}
      <View style={styles.headerBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/(admin)/staff" as any);
          }}
          style={state => [(({ pressed }) => [styles.headerBtn, { opacity: pressed ? 0.7 : 1 , width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: 0, }])(state), { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -1.5, marginRight: 0, padding: 0 }]}
         hitSlop={10}>
          <BackArrowIcon size={24} color="#453332" />
        </Pressable>

        <View style={styles.headerInfoCol}>
          <Text style={styles.headerNameText}>{selectedStaff.name}</Text>
          <View style={styles.presenceRow}>
            <View style={[styles.presenceDot, selectedStaff.online && styles.presenceDotOnline]} />
            <Text style={styles.headerSubtitleText}>{lastSeenLabel}</Text>
          </View>
        </View>
      </View>

      {/* Main Chat Area */}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
        style={{ flex: 1 }}
      >
        <BottomAnchoredChatScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.centerContainer}>
              <ActivityIndicator size="small" color="#453332" />
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.centerContainer}>
              <View style={styles.emptyIconCircle}>
                <MessageSquare size={24} color="#453332" />
              </View>
              <Text style={styles.emptyTitleText}>No messages yet</Text>
            </View>
          ) : (
            messages.map((msg, index) => {
              const isMe = msg.sender === "me";
              const isDeleted = Boolean(msg.deletedForEveryoneAt);
              const isFirstMessage = index === 0;
              const prevMsg = messages[index - 1];
              const messageDate = msg.createdAt ? new Date(msg.createdAt).toDateString() : undefined;
              const previousDate = prevMsg?.createdAt ? new Date(prevMsg.createdAt).toDateString() : undefined;
              const showDateHeader = isFirstMessage || (messageDate && messageDate !== previousDate);
              const headerText = formatDateHeader(msg.createdAt || msg.time);

              return (
                <React.Fragment key={msg.id}>
                  {showDateHeader && (
                    <View style={styles.timeHeaderContainer}>
                      <Text style={styles.timeHeaderText}>{headerText}</Text>
                    </View>
                  )}
                  <View style={styles.messageBlock}>
                    {!isMe && msg.senderName && (
                      <Text style={styles.senderNameText}>{msg.senderName}</Text>
                    )}

                    {/* Bubble + tail wrapper */}
                    <Pressable
                      onLongPress={() => openMessageDeleteMenu(msg)}
                      delayLongPress={400}
                      disabled={msg.id.startsWith("temp-") || deletingMessageId !== null}
                      style={{ position: "relative", alignSelf: isMe ? "flex-end" : "flex-start" }}
                    >
                      <View
                        style={[
                          styles.bubbleBase,
                          isMe ? styles.sentBubble : styles.receivedBubble,
                          msg.imageUrl && !isDeleted ? { padding: 4 } : null,
                        ]}
                      >
                        {msg.imageUrl && !isDeleted ? (
                          <Image
                            source={{ uri: msg.imageUrl }}
                            style={{
                              width: 220,
                              height: 180,
                              borderRadius: 14,
                            }}
                            resizeMode="cover"
                          />
                        ) : null}
                        {msg.text ? (
                          <Text style={[styles.bubbleText, isMe ? styles.sentText : styles.receivedText, isDeleted && { fontStyle: "italic" }]}>
                            {msg.text}
                          </Text>
                        ) : null}
                        {msg.audioUrl && !isDeleted ? (
                          <Pressable
                            onPress={() => togglePlayAudio(msg.audioUrl!, msg.id)}
                            style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, minWidth: 180 }}
                          >
                            {/* Play / Pause button */}
                            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: isMe ? "rgba(255, 255, 255,0.25)" : "rgba(69, 51, 50,0.15)", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              {playingAudioId === msg.id ? (
                                <Pause size={16} color={isMe ? "#FFFDF9" : "#453332"} />
                              ) : (
                                <Play size={16} color={isMe ? "#FFFDF9" : "#453332"} style={{ marginLeft: 2 }} />
                              )}
                            </View>
                            {/* Animated Waveform */}
                            <View style={{ flex: 1, justifyContent: "center" }}>
                              <AnimatedWaveform
                                isAnimating={playingAudioId === msg.id}
                                color={isMe ? "#FFFDF9" : "#453332"}
                                inactiveColor={isMe ? "rgba(255, 255, 255,0.4)" : "rgba(69, 51, 50,0.4)"}
                                barCount={16}
                                height={24}
                              />
                            </View>
                            {/* Duration */}
                            <Text style={{ fontFamily: "InstrumentSans-Medium", fontSize: 12, color: isMe ? "rgba(255, 255, 255,0.85)" : "#453332", flexShrink: 0 }}>
                              {formatDuration(msg.audioDuration || 0)}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                      {isMe ? <SentTail /> : <ReceivedTail />}
                    </Pressable>

                    {/* Status & Timestamp Row */}
                    <View style={[styles.statusRow, !isMe && { alignSelf: "flex-start" }]}>
                      <Text style={styles.statusText}>
                        {msg.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                      {isMe && (
                        msg.id.startsWith("temp-") || msg.status === "Sent" ? (
                          <Check size={14} color="#453332" />
                        ) : msg.status === "Read" ? (
                          <CheckCheck size={14} color="#453332" />
                        ) : (
                          <Check size={14} color="#453332" />
                        )
                      )}
                    </View>
                  </View>
                </React.Fragment>
              );
            })
          )}

          {uploadingImage && (
            <View style={styles.sendingIndicatorContainer}>
              <ActivityIndicator size="small" color="#453332" />
            </View>
          )}
        </BottomAnchoredChatScrollView>

        {loading && (
          <View style={[StyleSheet.absoluteFill, styles.centerContainer]} pointerEvents="none">
            <ActivityIndicator size="small" color="#453332" />
          </View>
        )}

        {/* Emoji Bar Popup */}
        {showEmojiPicker && (
          <View style={[styles.emojiPickerBar, { bottom: 64 + Math.max(insets.bottom, 12) }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => setInputText((prev) => prev + emoji)}
                  style={styles.emojiChip}
                >
                  <Text style={{ fontSize: 20 }}>{emoji}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Bottom Input Toolbar */}
        <View
          style={[
            styles.inputToolbarContainer,
            {
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          {isRecording ? (
            <View style={styles.recordingContainer}>
              {/* Upper Level: Timer (Left), Live Full-Width Oxblood Waveform (Right) */}
              <View style={styles.recordingTopRow}>
                <Text style={styles.recordingTimerText}>{formatDuration(recordingDuration)}</Text>

                <View style={{ flex: 1, marginLeft: 12, justifyContent: "center" }}>
                  <AnimatedWaveform
                    isAnimating={!isPaused}
                    live
                    metering={recordingState.metering}
                    color="#453332"
                    inactiveColor="rgba(69, 51, 50, 0.2)"
                    barCount={34}
                    height={14}
                  />
                </View>
              </View>

              {/* Lower Level: Red Trash (Left), Translucent Pause Pill (Center), Primary Oxblood Send (Right) */}
              <View style={styles.recordingBottomRow}>
                <Pressable onPress={cancelRecording} style={styles.trashCircleBtn}>
                  <Trash2 size={20} color="#F96951" />
                </Pressable>

                <Pressable onPress={togglePauseRecording} style={styles.pausePillBtn}>
                  {isPaused ? (
                    <>
                      <Mic size={16} color="#453332" />
                      <Text style={styles.pausePillText}>Resume</Text>
                    </>
                  ) : (
                    <>
                      <Pause size={16} color="#453332" />
                      <Text style={styles.pausePillText}>Pause</Text>
                    </>
                  )}
                </Pressable>

                <Pressable onPress={stopAndSendRecording} disabled={sending} style={styles.sendCircleBtn}>
                  <Send size={20} color="#FFFDF9" />
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.textInputWrapper}>
                <Pressable onPress={() => { Keyboard.dismiss(); setShowEmojiPicker((prev) => !prev); }} style={styles.composerIconBtn}>
                  <Smile size={21} color={showEmojiPicker ? "#453332" : "#453332"} />
                </Pressable>
                <TextInput
                  style={styles.textInput}
                  value={inputText}
                  onChangeText={setInputText}
                  onFocus={() => setShowEmojiPicker(false)}
                  placeholder="Message"
                  placeholderTextColor="#453332"
                  onSubmitEditing={handleSend}
                  returnKeyType="send"
                />
                <Pressable onPress={() => void handlePickImage("library")} disabled={uploadingImage} style={styles.composerIconBtn}>
                  {uploadingImage ? <ActivityIndicator size="small" color="#453332" /> : <Paperclip size={20} color="#453332" />}
                </Pressable>
                <Pressable onPress={() => void handlePickImage("camera")} disabled={uploadingImage} style={styles.composerIconBtn}>
                  <Camera size={20} color="#F96951" />
                </Pressable>
              </View>

              {/* Dynamic WhatsApp Mic vs Send Switcher */}
              {inputText.trim() ? (
                <Pressable
                  onPress={handleSend}
                  disabled={!inputText.trim() || sending}
                  style={({ pressed }) => [
                    styles.sendBtn,
                    (!inputText.trim() || sending) && styles.sendBtnDisabled,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Send size={20} color="#FFFDF9" />
                </Pressable>
              ) : (
                <Pressable
                  onPress={startRecording}
                  disabled={sending}
                  accessibilityLabel={sending ? "Sending voice note" : "Record voice note"}
                  style={({ pressed }) => [
                    styles.sendBtn,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  {sending ? <ActivityIndicator size="small" color="#FFFDF9" /> : <Mic size={20} color="#FFFDF9" />}
                </Pressable>
              )}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      <MessageDeleteMenu
        visible={selectedMessageForDeletion !== null}
        canDeleteForEveryone={canDeleteSelectedForEveryone}
        busy={deletingMessageId !== null}
        onDeleteForEveryone={handleDeleteForEveryone}
        onDeleteForMe={handleDeleteForMe}
        onCancel={() => setSelectedMessageForDeletion(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: SCREEN_TOP_SPACING,
    paddingBottom: 12,
    gap: 8,
    backgroundColor: "#FFFFFF",
  },
  headerBtn: {
    width: 44,
    height: 44,
    
    
    
    
    alignItems: "center",
    justifyContent: "center",
  marginRight: 0, },
  headerInfoCol: {
    flex: 1,
    alignItems: "flex-start",
  },
  headerNameText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#404040",
  },
  headerSubtitleText: {
    ...typeScale.caption,
    color: "#453332",
    marginTop: 2,
  },
  presenceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  presenceDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#8A7550",
  },
  presenceDotOnline: {
    backgroundColor: "#C4A763",
  },
  staffSelectorWrapper: {
    paddingVertical: 10,
    borderBottomWidth: 0,
    borderBottomColor: "rgba(69, 51, 50, 0.4)",
    backgroundColor: "#FFFFFF",
  },
  staffScrollContent: {
    paddingHorizontal: 8,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  staffPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
  },
  staffPillSelected: {
    backgroundColor: "#453332",
    borderColor: "#453332",
  },
  pillAvatar: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  pillAvatarSelected: {
    backgroundColor: "#453332",
  },
  pillAvatarText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 11,
    color: "#453332",
  },
  pillNameText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#453332",
  },
  pillNameSelected: {
    color: "#000000",
  },
  pillBadge: {
    backgroundColor: "#F96951",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillBadgeText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    color: "#FFFFFF",
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 6,
  },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255, 255, 255, 0.4)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitleText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#404040",
  },
  messageBlock: {
    marginBottom: 16,
  },
  senderNameText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 12,
    color: "#453332",
    marginLeft: 4,
    marginBottom: 4,
  },
  bubbleBase: {
    maxWidth: "82%",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    overflow: "visible",
  },
  sentBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#453332",
    borderBottomRightRadius: 4,
  },
  receivedBubble: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(69, 51, 50, 0.25)",
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  sentText: {
    color: "#FFFFFF",
  },
  receivedText: {
    color: "#453332",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    alignSelf: "flex-end",
    marginTop: 4,
    marginRight: 2,
  },
  statusText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 10,
    color: "#453332",
  },
  sendingIndicatorContainer: {
    alignSelf: "flex-start",
    marginLeft: 12,
    marginBottom: 12,
  },
  inputToolbarContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
  },
  recordingContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: "#453332",
    gap: 12,
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  timeHeaderContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
    marginBottom: 14,
  },
  timeHeaderText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#453332",
    textAlign: "center",
  },
  recordingTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recordingTimerText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#453332",
    minWidth: 42,
  },
  recordingBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  trashCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 36,
    backgroundColor: "rgba(249, 105, 81, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  pausePillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(69, 51, 50, 0.08)",
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 36,
  },
  pausePillText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#453332",
  },
  sendCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  toolCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "#453332",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  textInputWrapper: {
    flex: 1,
    height: 48,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "#453332",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  textInput: {
    flex: 1,
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#453332",
    height: "100%",
    paddingHorizontal: 8,
  },
  composerIconBtn: {
    width: 32,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiBtn: {
    padding: 4,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
  emojiPickerBar: {
    position: "absolute",
    bottom: 74,
    left: 16,
    right: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#453332",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
    zIndex: 10,
  },
  emojiChip: {
    width: 40,
    height: 40,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  staffListItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
  },
  listAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  listAvatarText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#FFFFFF",
  },
  listStaffName: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 16,
    color: "#453332",
  },
  listStaffSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#453332",
    marginTop: 2,
  },
});
