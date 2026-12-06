import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, ScrollView, Pressable, Image, ActivityIndicator, Modal, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Svg, { SvgUri } from "react-native-svg";
import { ArrowLeft, Paintbrush, Sparkles, CheckCircle2 } from "lucide-react-native";
import { Input } from "@/shared/components/Input";
import { Button } from "@/shared/components/Button";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import CachedImage from "@/shared/components/CachedImage";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { createPageCacheOwner, readPageCache, writePageCache } from "@/shared/services/pageCache";

interface SketchItem {
  id: string;
  title: string;
  image: any; // ImageSourcePropType or string URI
  isRemote?: boolean;
  promotedToCatalog?: boolean;
}

interface TailorSection {
  id: string;
  name: string;
  initial: string;
  sketches: SketchItem[];
}

export default function AdminMoodBoardRedesignScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert } = useAppAlert();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.role);
  const email = useAuthStore((s) => s.email);
  const cacheOwner = createPageCacheOwner(role, email);

  const [tailorSections, setTailorSections] = useState<TailorSection[]>([]);
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);

  // Promote Modal state
  const [selectedSketch, setSelectedSketch] = useState<SketchItem | null>(null);
  const [priceFrom, setPriceFrom] = useState("");
  const [customName, setCustomName] = useState("");
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchStaffMoodboards = useCallback(async () => {
    if (!token) return;
    if (!hasLoadedRef.current) setLoading(true);
    try {
      if (!hasLoadedRef.current) {
        const cached = await readPageCache<TailorSection[]>(cacheOwner, "admin-moodboards");
        if (cached) {
          setTailorSections(cached);
          setLoading(false);
        }
      }

      const [staffList, ownSketches] = await Promise.all([
        apiFetch<any[]>("/api/staff", { silent: true }),
        apiFetch<any[]>("/api/moodboard", { silent: true }),
      ]);
      const staffSections = await Promise.all(
        (Array.isArray(staffList) ? staffList : []).map(async (st: any) => {
          const remoteSketches = await apiFetch<any[]>(`/api/moodboard/staff/${st.id}`, { silent: true })
            .catch(() => []);
          if (Array.isArray(remoteSketches) && remoteSketches.length > 0) {
            const displayName = st.name || st.email?.split("@")[0] || "Tailor";
            const initial = (st.name || st.email || "T").charAt(0).toUpperCase();
            const remoteItems: SketchItem[] = remoteSketches.map((sk: any) => ({
              id: sk.id,
              title: sk.title,
              image: { uri: sk.imageUrl },
              isRemote: true,
              promotedToCatalog: sk.promotedToCatalog,
            }));
            return { id: st.id, name: displayName, initial, sketches: remoteItems } as TailorSection;
          }
          return null;
        })
      );
      const sections = staffSections.filter((section): section is TailorSection => section !== null);

      if (Array.isArray(ownSketches) && ownSketches.length > 0) {
        sections.push({
          id: "admin-drawings",
          name: "Studio Sketches",
          initial: "S",
          sketches: ownSketches.map((sk: any) => ({
            id: sk.id,
            title: sk.title,
            image: { uri: sk.imageUrl },
            isRemote: true,
            promotedToCatalog: sk.promotedToCatalog,
          })),
        });
      }

      setTailorSections(sections);
      void writePageCache(cacheOwner, "admin-moodboards", sections);
    } catch (e) {
      console.warn("Using default tailor moodboards", e);
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [cacheOwner, token]);

  // Re-fetch automatically every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      void fetchStaffMoodboards();
    }, [fetchStaffMoodboards])
  );

  const handlePromoteToCatalog = async () => {
    if (!selectedSketch) return;
    setPromotingId(selectedSketch.id);
    setError("");

    try {
      const numPrice = priceFrom ? parseInt(priceFrom, 10) : 0;
      if (isNaN(numPrice) || numPrice < 0) {
        setError("Please enter a valid price.");
        setPromotingId(null);
        return;
      }

      if (selectedSketch.isRemote) {
        await apiFetch(`/api/moodboard/${selectedSketch.id}/promote`, {
          method: "POST",
          body: JSON.stringify({
            priceFrom: numPrice,
            name: customName.trim() || selectedSketch.title,
          }),
        });
      }

      // Update promoted status locally
      setTailorSections((prev) =>
        prev.map((t) => ({
          ...t,
          sketches: t.sketches.map((s) =>
            s.id === selectedSketch.id ? { ...s, promotedToCatalog: true } : s
          ),
        }))
      );

      showAlert("Promoted!", `"${customName || selectedSketch.title}" is now featured in your Discover profile catalog.`);
      setSelectedSketch(null);
    } catch (e: any) {
      setError(e.message ?? "Could not promote sketch.");
    } finally {
      setPromotingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          isLandscape && styles.landscapeContainer,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Bar */}
        <View style={styles.headerBar}>
          <View style={[styles.headerLeft, navigationHeaderLayout]}>
            <Pressable
              onPress={() => router.push("/(admin)/settings" as any)}
              style={({ pressed }) => [navigationBackLayout(20), { opacity: pressed ? 0.7 : 1 }]}
             hitSlop={10}>
              <BackArrowIcon size={24} color="#2B2B2B" />
            </Pressable>
            <Text style={[styles.headerTitle, navigationTitleLayout]}>Moodboards</Text>
          </View>

          {/* Draw Button at top right (navigates to dedicated drawing page) */}
          <Pressable
            onPress={() => router.push("/(admin)/draw")}
            style={({ pressed }) => [styles.drawBtn, { opacity: pressed ? 0.85 : 1 }]}
          >
            <Paintbrush size={14} color="#FFFDF9" />
            <Text style={[[styles.drawBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Draw</Text>
          </Pressable>
        </View>

        {/* Intro Subtext Paragraph */}
        <Text style={styles.introSubtext}>
          Private sketches from each tailor. Promote a piece to the public portfolio to feature it on your Discover profile.
        </Text>

        {/* Tailor Sections */}
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color="#453332" />
          </View>
        ) : (
          <View style={{ gap: 28 }}>
            {tailorSections.map((tailor) => (
              <View key={tailor.id} style={styles.tailorSection}>
                {/* Tailor Avatar & Name */}
                <View style={styles.tailorHeaderRow}>
                  <View style={styles.tailorAvatar}>
                    <Text style={styles.avatarText}>{tailor.initial}</Text>
                  </View>
                  <Text style={styles.tailorName}>{tailor.name}</Text>
                </View>

                {/* 3-Column Sketch Grid */}
                <View style={styles.sketchGrid}>
                  {tailor.sketches.slice(0, 3).map((sketch) => (
                    <Pressable
                      key={sketch.id}
                      onPress={() => {
                        const imageUri = (sketch.image as any)?.uri
                          ? (sketch.image as any).uri
                          : Image.resolveAssetSource(sketch.image)?.uri;

                        router.push({
                          pathname: "/(admin)/sketch-detail",
                          params: {
                            id: sketch.id,
                            title: sketch.title,
                            imageUrl: imageUri,
                            authorName: tailor.name,
                            createdAt: "Aug 12, 2026",
                            promotedToCatalog: sketch.promotedToCatalog ? "true" : "false",
                          },
                        });
                      }}
                      style={({ pressed }) => [
                        styles.sketchCard,
                        { opacity: pressed ? 0.85 : 1 },
                      ]}
                    >
                      <View style={styles.sketchPreview}>
                      {typeof sketch.image === "object" && sketch.image?.uri && sketch.image.uri.includes(".svg") ? (
                        <SvgUri uri={sketch.image.uri} width="100%" height="100%" />
                      ) : (
                        <CachedImage source={sketch.image} style={styles.sketchImage} contentFit="contain" />
                      )}
                      </View>
                      <Text style={styles.sketchTitle} numberOfLines={2}>{sketch.title}</Text>
                      {sketch.promotedToCatalog && (
                        <View style={styles.promotedBadge}>
                          <CheckCircle2 size={12} color="#FFFDF9" />
                        </View>
                      )}
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Promote to Catalog Modal */}
      <Modal visible={!!selectedSketch} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Feature on Discover Profile</Text>
            <Text style={styles.modalSub}>
              Promote "{selectedSketch?.title}" into your store catalog so clients can discover & book it.
            </Text>

            <View style={{ gap: 12, marginVertical: 16 }}>
              <Input
                label="Item Display Name"
                value={customName}
                onChangeText={setCustomName}
                placeholder="e.g. Ankara Vest & Wide-Leg Pants"
              />
              <Input
                label="Starting Price (NGN)"
                value={priceFrom}
                onChangeText={setPriceFrom}
                keyboardType="numeric"
                placeholder="e.g. 75000"
              />
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setSelectedSketch(null)}
                style={{ flex: 1 }}
              />
              <Button
                label={promotingId ? "Promoting..." : "Promote Now"}
                onPress={handlePromoteToCatalog}
                loading={!!promotingId}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 36,
    paddingBottom: 40,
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
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  backBtn: {
    width: 44,
    height: 44,




    alignItems: "center",
    justifyContent: "center",
  marginRight: 0, },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#453332",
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
  introSubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#404040",
    marginBottom: 28,
  },
  loaderContainer: {
    paddingVertical: 60,
    alignItems: "center",
  },
  tailorSection: {
    gap: 14,
  },
  tailorHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  tailorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 16,
    color: "#FFFFFF",
  },
  tailorName: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#453332",
  },
  sketchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  sketchCard: {
    width: "31.2%",
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    padding: 8,
    position: "relative",
  },
  sketchImage: {
    width: "100%",
    height: "100%",
    resizeMode: "contain",
  },
  sketchPreview:{width:'100%',aspectRatio:1},
  sketchTitle:{fontFamily:'InstrumentSans-Medium',fontSize:14,lineHeight:20,color:'#453332',textAlign:'center',marginTop:8,minHeight:40},
  promotedBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 43, 43, 0.6)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 20,
  },
  modalTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#000000",
    marginBottom: 4,
  },
  modalSub: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#000000",
  },
  errorText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#F96951",
    marginBottom: 8,
  },
});
