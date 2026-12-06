import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, FlatList, Pressable, Image, ActivityIndicator, Modal, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Plus, PenTool, Trash2, CheckCircle2, Paintbrush, X } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { Input } from "@/shared/components/Input";
import { Button } from "@/shared/components/Button";
import DrawingCanvasModal from "@/shared/components/DrawingCanvasModal";
import { useAuthStore } from "@/stores/useAuthStore";
import { uploadFile } from "@/shared/utils/upload";
import { apiFetch } from "@/shared/utils/apiClient";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import CachedImage from "@/shared/components/CachedImage";
import { createPageCacheOwner, readPageCache, writePageCache } from "@/shared/services/pageCache";

interface Sketch {
  id: string;
  title: string;
  imageUrl: string;
  promotedToCatalog?: boolean;
  createdAt: string;
}

export default function StaffMoodBoardScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert, showConfirm } = useAppAlert();

  const [sketches, setSketches] = useState<Sketch[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Modal states
  const [modalVisible, setModalVisible] = useState(false);
  const [canvasModalVisible, setCanvasModalVisible] = useState(false);
  const [selectedUri, setSelectedUri] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.role);
  const email = useAuthStore((s) => s.email);
  const cacheOwner = createPageCacheOwner(role, email);
  const hasLoadedRef = useRef(false);

  const fetchSketches = useCallback(async () => {
    if (!token) return;
    if (!hasLoadedRef.current) setLoading(true);
    try {
      if (!hasLoadedRef.current) {
        const cached = await readPageCache<Sketch[]>(cacheOwner, "staff-moodboard");
        if (cached) {
          setSketches(cached);
          setLoading(false);
        }
      }
      const data = await apiFetch<Sketch[]>("/api/moodboard", { silent: true });
      if (Array.isArray(data)) {
        setSketches(data);
        void writePageCache(cacheOwner, "staff-moodboard", data);
      }
    } catch (e) {
      console.error("Failed to fetch staff sketches", e);
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [cacheOwner, token]);

  useFocusEffect(
    useCallback(() => {
      fetchSketches();
    }, [fetchSketches])
  );

  const handlePickImage = async () => {
    setError("");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showAlert("Permission Required", "Permission to access camera roll is required.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      setSelectedUri(asset.uri);
      setTitle("");
      setModalVisible(true);
    }
  };

  const handleSaveDrawing = async (imageUri: string, drawingTitle: string) => {
    try {
      const filename = `drawing-${Date.now()}.png`;
      const contentType = "image/png";

      const uploadResult = await uploadFile(imageUri, filename, contentType);

      const data = await apiFetch<any>("/api/moodboard", {
        method: "POST",
        body: JSON.stringify({
          title: drawingTitle,
          imageUrl: uploadResult.fileUrl,
        }),
      });

      setSketches((prev) => [data, ...prev]);
    } catch (e: any) {
      showAlert("Save Failed", e.message ?? "Could not save drawing.");
    }
  };

  const handleUploadSketch = async () => {
    if (!selectedUri || !title.trim()) {
      setError("Please provide a title for your sketch.");
      return;
    }

    setUploading(true);
    setError("");

    try {
      const filename = selectedUri.split("/").pop() || "sketch.jpg";
      let ext = filename.split(".").pop()?.toLowerCase() || "jpg";
      if (ext === "jpeg") ext = "jpg";
      const contentType = `image/${ext === "png" ? "png" : ext === "gif" ? "gif" : "jpeg"}`;

      const uploadResult = await uploadFile(selectedUri, filename, contentType);

      const data = await apiFetch<any>("/api/moodboard", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          imageUrl: uploadResult.fileUrl,
        }),
      });

      setSketches((prev) => [data, ...prev]);
      setModalVisible(false);
      setSelectedUri(null);
      setTitle("");
    } catch (e: any) {
      setError(e.message ?? "Something went wrong during upload.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteSketch = (id: string, itemTitle: string) => {
    showConfirm(
      "Delete Sketch",
      `Are you sure you want to delete "${itemTitle}"?`,
      {
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        onConfirm: async () => {
          try {
            await apiFetch(`/api/moodboard/${id}`, {
              method: "DELETE",
            });
            setSketches((prev) => prev.filter((s) => s.id !== id));
          } catch (e) {
            console.error("Failed to delete sketch", e);
          }
        },
      }
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={[styles.container, isLandscape && styles.landscapeContainer]}>
        {/* Header Bar */}
        <View style={styles.headerBar}>
          <Text style={styles.headerTitle}>My Mood Board</Text>

          {/* Action Buttons */}
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.push("/(staff)/draw")}
              style={({ pressed }) => [styles.drawBtn, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Paintbrush size={14} color="#FFFDF9" />
              <Text style={[[styles.drawBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Draw</Text>
            </Pressable>

            <Pressable
              onPress={handlePickImage}
              style={({ pressed }) => [styles.addBtn, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Plus size={20} color="#FFFDF9" strokeWidth={2.5} />
            </Pressable>
          </View>
        </View>

        {/* Intro Subtext */}
        <Text style={styles.introSubtext}>
          Your private sketches. Admin can review & feature your creations on the Discover profile.
        </Text>

        {/* Grid List of Sketches */}
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color="#453332" />
          </View>
        ) : (
          <FlatList
            data={sketches}
            keyExtractor={(item) => item.id}
            numColumns={2}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={styles.columnWrapper}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                  <PenTool size={28} color="#453332" />
                </View>
                <Text style={styles.emptyTitle}>No sketches yet</Text>
                <Text style={styles.emptySubtext}>
                  Tap "Draw" to paint a new design or "+" to upload a sketch photo from your device.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.card}>
                <CachedImage source={{ uri: item.imageUrl }} style={styles.sketchImage} />

                {/* Promoted Badge */}
                {item.promotedToCatalog && (
                  <View style={styles.promotedBadge}>
                    <CheckCircle2 size={12} color="#FFFDF9" />
                    <Text style={styles.promotedText}>Promoted</Text>
                  </View>
                )}

                {/* Delete Action Button */}
                <Pressable
                  onPress={() => handleDeleteSketch(item.id, item.title)}
                  style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <Trash2 size={13} color="#FFFDF9" />
                </Pressable>

                {/* Card Title Footer */}
                <View style={styles.cardFooter}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </View>
              </View>
            )}
          />
        )}
      </View>

      {/* Photo Upload Preview Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Mood Board Sketch</Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <X size={20} color="#453332" />
              </Pressable>
            </View>

            {selectedUri && (
              <View style={styles.previewImageWrapper}>
                <Image source={{ uri: selectedUri }} style={styles.previewImage} />
              </View>
            )}

            <Input
              placeholder="Sketch Title (e.g. Draped Corset Gown)"
              value={title}
              onChangeText={setTitle}
            />

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={{ marginTop: 16 }}>
              <Button
                label={uploading ? "Uploading..." : "Save to Mood Board"}
                onPress={handleUploadSketch}
                loading={uploading}
                disabled={!title.trim() || uploading}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Interactive Sketchpad Canvas Modal */}
      <DrawingCanvasModal
        visible={canvasModalVisible}
        onClose={() => setCanvasModalVisible(false)}
        onSave={handleSaveDrawing}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 36,
  },
  landscapeContainer: {
    maxWidth: 720,
    alignSelf: "center",
    width: "100%",
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#453332",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  drawBtn: {
    height: 38,
    borderRadius: 36,
    backgroundColor: "#F96951",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  drawBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  introSubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#404040",
    marginBottom: 20,
  },
  loaderContainer: {
    paddingVertical: 60,
    alignItems: "center",
  },
  listContent: {
    paddingBottom: 40,
  },
  columnWrapper: {
    gap: 12,
    marginBottom: 14,
  },
  card: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.5)",
    position: "relative",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  sketchImage: {
    width: "100%",
    aspectRatio: 1,
    resizeMode: "cover",
  },
  promotedBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "#453332",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  promotedText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    color: "#FFFFFF",
  },
  deleteBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 36,
    backgroundColor: "rgba(43, 43, 43, 0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardFooter: {
    minHeight: 56,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  cardTitle: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    lineHeight: 20,
    color: "#453332",
    textAlign: "center",
  },
  emptyContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.5)",
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#453332",
    marginBottom: 4,
  },
  emptySubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    lineHeight: 18,
    color: "#404040",
    textAlign: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 43, 43, 0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#453332",
  },
  previewImageWrapper: {
    alignItems: "center",
    marginBottom: 16,
  },
  previewImage: {
    width: 140,
    height: 140,
    borderRadius: 16,
  },
  errorText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#F96951",
    marginTop: 6,
  },
});
