import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect } from "react";
import { View, Pressable, ScrollView, Image, ActivityIndicator, StyleSheet, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Camera, UploadCloud, Tag, Trash2 } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import CachedImage from "@/shared/components/CachedImage";
import { apiFetch } from "@/shared/utils/apiClient";
import { uploadFile } from "@/shared/utils/upload";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import { CatalogOfferingFields } from "@/shared/components/CatalogOfferingFields";
import { catalogOptions, catalogPrice, type FulfillmentType } from "@/shared/utils/catalogCommerce";
import { KeyboardAwareScrollView } from "@/shared/components/KeyboardAwareScrollView";

export default function AdminEditGarmentScreen() {
  const insets = useSafeAreaInsets();
  const { id, initialName, initialPrice, initialImage } = useLocalSearchParams<{
    id: string;
    initialName?: string;
    initialPrice?: string;
    initialImage?: string;
  }>();

  const { showAlert, showConfirm } = useAppAlert();
  const [name, setName] = useState(initialName || "");
  const [priceFrom, setPriceFrom] = useState(initialPrice ? String(initialPrice) : "");
  const [imageUrl, setImageUrl] = useState<string>(initialImage || "");
  const [loading, setLoading] = useState(!initialName);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>("custom_fit");
  const [sizesText, setSizesText] = useState("");
  const [colorsText, setColorsText] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    async function loadItem() {
      if (!id) return;
      try {
        const item = await apiFetch<any>(`/api/catalog/item/${id}`, { silent: true });
        if (item) {
          setLoaded(true);
          setFulfillmentType(item.fulfillmentType || "custom_fit"); setSizesText((item.sizes || []).join(", ")); setColorsText((item.colors || []).join(", ")); setCategory(item.category || ""); setDescription(item.description || "");
          if (item.name) setName(item.name);
          if (item.priceFrom !== undefined && item.priceFrom !== null) {
            setPriceFrom(String(item.priceFrom));
          }
          if (item.imageUrl) setImageUrl(item.imageUrl);
        }
      } catch (err) {
        setError("We couldn't load this item. Please reopen it before saving changes.");
      } finally {
        setLoading(false);
      }
    }
    loadItem();
  }, [id]);

  const handlePickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showAlert("Permission Required", "Permission to access photo library is required.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 0.7,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setUploadingImage(true);
        setError("");

        const filename = asset.fileName || `garment_${Date.now()}.jpg`;
        const contentType = asset.mimeType || "image/jpeg";

        const uploaded = await uploadFile(asset.uri, filename, contentType);
        setImageUrl(uploaded.fileUrl);
      }
    } catch (err: any) {
      showAlert("Upload Error", err.message || "Failed to upload image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUpdate = async () => {
    if (!loaded) { setError("Wait for the item to load before saving changes."); return; }
    setError("");

    if (!imageUrl) {
      setError("Please upload a photo of the garment.");
      return;
    }
    if (!name.trim()) {
      setError("Please enter a garment name or title.");
      return;
    }

    let parsedPrice: number | null;
    try { parsedPrice = catalogPrice(priceFrom); } catch (error) { setError((error as Error).message); return; }
    const sizes = catalogOptions(sizesText), colors = catalogOptions(colorsText);
    if (fulfillmentType === "ready_to_wear" && (!parsedPrice || !sizes.length)) { setError("Ready-for-pickup clothes need a price and available sizes."); return; }

    setSaving(true);
    try {
      await apiFetch(`/api/catalog/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          priceFrom: parsedPrice,
          imageUrl,
          fulfillmentType, sizes, colors, category: category.trim() || null, description: description.trim() || null,
        }),
      });

      showAlert("Updated", "Garment details updated successfully!");
      setTimeout(() => router.replace("/(admin)/catalog" as any), 1000);
    } catch (err: any) {
      setError(err.message || "Could not update garment. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    showConfirm(
      "Delete Garment",
      `Are you sure you want to remove "${name || "this item"}" from your catalog?`,
      {
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        onConfirm: async () => {
          setDeleting(true);
          try {
            await apiFetch(`/api/catalog/${id}`, { method: "DELETE" });
            showAlert("Deleted", "Garment removed from catalog.");
            setTimeout(() => router.replace("/(admin)/catalog" as any), 1000);
          } catch (err: any) {
            showAlert("Delete Failed", err.message || "Could not delete garment.");
          } finally {
            setDeleting(false);
          }
        },
      }
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flexDirection: "row", alignItems: "center" , gap: 8, }}>
            <Pressable
              onPress={() => router.push("/(admin)/catalog" as any)}
              style={state => [(({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.7 : 1 , width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: 0, }])(state), { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -1.5, marginRight: 0, padding: 0 }]}
             hitSlop={10}>
              <BackArrowIcon size={24} color="#453332" />
            </Pressable>
            <Text style={styles.headerTitle}>Edit Garment</Text>
          </View>

          <Pressable
            onPress={handleDelete}
            disabled={deleting}
            style={({ pressed }) => [styles.deleteHeaderBtn, { opacity: pressed ? 0.7 : 1 }]}
          >
            {deleting ? (
              <ActivityIndicator size="small" color="#F96951" />
            ) : (
              <Trash2 size={20} color="#F96951" />
            )}
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loadingCenter}>
            <ActivityIndicator size="large" color="#453332" />
          </View>
        ) : (
          <KeyboardAwareScrollView
            contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Garment Image Upload Box */}
            <Text style={styles.fieldLabel}>Garment Photo *</Text>
            <Pressable
              onPress={handlePickImage}
              disabled={uploadingImage}
              style={({ pressed }) => [
                styles.imagePickerBox,
                { opacity: pressed || uploadingImage ? 0.8 : 1 },
              ]}
            >
              {uploadingImage ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color="#453332" size="small" />
                  <Text style={styles.loadingText}>Uploading photo...</Text>
                </View>
              ) : imageUrl ? (
                <View style={styles.previewBox}>
                  <CachedImage
                    source={{ uri: imageUrl }}
                    style={styles.previewImage}
                    contentFit="cover"
                    contentPosition="top center"
                  />
                  <View style={styles.changeBadge}>
                    <Camera size={14} color="#FFFDF9" />
                    <Text style={styles.changeBadgeText}>Change Photo</Text>
                  </View>
                </View>
              ) : (
                <View style={styles.emptyPickerContent}>
                  <UploadCloud size={36} color="#453332" style={{ marginBottom: 6 }} />
                  <Text style={styles.pickerTitle}>Upload Garment Photo</Text>
                  <Text style={styles.pickerSub}>PNG or JPG up to 10MB</Text>
                </View>
              )}
            </Pressable>

            {/* Garment Name Input */}
            <Text style={styles.fieldLabel}>Garment Name / Style Title *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Silk Corset Evening Gown"
              placeholderTextColor="#453332"
              style={styles.textInput}
            />

            {/* Price From Input */}
            <Text style={styles.fieldLabel}>Starting Price (₦) — Optional</Text>
            <TextInput
              value={priceFrom}
              onChangeText={setPriceFrom}
              placeholder="e.g. 150000 or leave blank for 'Price on request'"
              placeholderTextColor="#453332"
              keyboardType="numeric"
              style={styles.textInput}
            />

            <CatalogOfferingFields type={fulfillmentType} onTypeChange={setFulfillmentType} sizes={sizesText} onSizesChange={setSizesText} colors={colorsText} onColorsChange={setColorsText} category={category} onCategoryChange={setCategory} disabled={saving || !loaded} />
            <TextInput accessibilityLabel="Garment details" value={description} onChangeText={setDescription} multiline placeholder="Describe this garment" maxLength={1000} style={{ minHeight: 100, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: "#453332", color: "#000000", marginBottom: 20, textAlignVertical: "top" }} />
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </KeyboardAwareScrollView>
        )}

        {/* Bottom Save Action Bar */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <Pressable
            onPress={handleUpdate}
            disabled={saving || uploadingImage || loading}
            style={({ pressed }) => [
              styles.submitBtn,
              { opacity: pressed || saving || uploadingImage || loading ? 0.85 : 1 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFDF9" />
            ) : (
              <Text style={[styles.submitBtnText, { color: "#000000" }]}>Save Changes</Text>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: SCREEN_TOP_SPACING,
    paddingBottom: 12,
  },
  backBtn: {
    width: 44,
    height: 44,




    alignItems: "center",
    justifyContent: "center",
    marginRight: 0,
  },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#453332",
    letterSpacing: -0.2,
  },
  deleteHeaderBtn: {
    padding: 8,
  },
  loadingCenter: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 36,
  },
  fieldLabel: {
    ...typeScale.label,
    color: "#453332",
    marginBottom: 8,
  },
  imagePickerBox: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#F96951",
    borderStyle: "dashed",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    marginBottom: 24,
  },
  emptyPickerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  pickerTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#000000",
    marginBottom: 2,
  },
  pickerSub: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#000000",
  },
  loadingBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  loadingText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#000000",
  },
  previewBox: {
    width: "100%",
    height: "100%",
    position: "relative",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  changeBadge: {
    position: "absolute",
    bottom: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#453332",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  changeBadgeText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 12,
    color: "#000000",
  },
  textInput: {
    backgroundColor: "#FFFFFF",
    borderRadius: 36,
    paddingHorizontal: 16,
    height: 52,
    fontFamily: "InstrumentSans-Medium",
    fontSize: 15,
    color: "#000000",
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50,0.08)",
    marginBottom: 24,
  },
  errorText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#F96951",
    marginBottom: 16,
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 0,
    borderTopColor: "rgba(69, 51, 50,0.05)",
  },
  submitBtn: {
    height: 56,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 20,
    color: "#FFFFFF",
  },
});
