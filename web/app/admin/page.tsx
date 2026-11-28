import type { Metadata } from "next";
import PlatformDashboard from "../../components/PlatformDashboard";
import "./dashboard.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "Owuja",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <PlatformDashboard />;
}
