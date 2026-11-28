import type { Metadata } from "next";
import PayoutsAdmin from "../../../components/PayoutsAdmin";
export const metadata: Metadata = { title: "Payout reviews — Owuja", robots: { index: false, follow: false } };
export default function PayoutsPage() { return <PayoutsAdmin />; }
