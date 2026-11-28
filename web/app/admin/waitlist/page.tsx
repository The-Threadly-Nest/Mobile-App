import type { Metadata } from "next";
import WaitlistAdmin from "../../../components/WaitlistAdmin";
export const metadata: Metadata = { title: "Waitlist — Owuja", robots: { index: false, follow: false } };
export default function WaitlistPage() { return <WaitlistAdmin />; }
