import type { Metadata } from "next";
import {redirect} from 'next/navigation';
export const metadata: Metadata = { title: "Waitlist — Owuja", robots: { index: false, follow: false } };
export default function WaitlistPage() { redirect('/admin?tab=waitlist'); }
