import { Redirect, Stack } from "expo-router";
import { useAuthStore } from "@/stores/useAuthStore";

export default function AdminLayout() {
  const token = useAuthStore((state) => state.token);

  if (!token) return <Redirect href="/(auth)/login" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#FFFFFF" } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}
