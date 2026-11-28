"use client";
import { useState, useEffect, type FormEvent } from "react";
import {useAdminSession} from './AdminSession';
import { api, ApiError, errorMessage } from "../lib/api";

type Row = { orderId: string; shopName: string; currency: string; mode: string; subtotal: string; commission: string; processingFees: string | null; sellerEarnings: string | null; blockers: string[]; reviewState: string; approvedAt: string | null };
type Data = { releaseEnabled: false; externalBlocks: string[]; rows: Row[]; audit: { orderId: string; event: string; createdAt: string }[]; limit: number };
const button = "min-h-11 rounded-full bg-[#453332] px-5 py-3 font-semibold text-white disabled:opacity-40";
const field = "min-h-11 w-full rounded-full border border-[#DFDFDF] bg-white px-5 py-3 text-black";

export default function PayoutsAdmin() {
  const {token,setToken}=useAdminSession();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState<Row | null>(null);
  const [challenge, setChallenge] = useState("");
  async function load(session: string) { setData(await api<Data>("/api/platform/payouts", {}, session)); }
  function clear() { setToken(""); setData(null); setTarget(null); setChallenge(""); }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage("");
    try { await task(); }
    catch (error) { if (error instanceof ApiError && [401, 403].includes(error.status)) clear(); setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); event.currentTarget.reset();
    await run(async () => { const result = await api<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) }); await load(result.token); setToken(result.token); });
  }
  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!target) return;
    const form = new FormData(event.currentTarget); event.currentTarget.reset();
    await run(async () => {
      const path = `/api/platform/payouts/${encodeURIComponent(target.orderId)}`;
      if (!challenge) {
        const result = await api<{ challengeId: string; message: string }>(`${path}/code`, { method: "POST", body: JSON.stringify({ password: form.get("password") }) }, token);
        setChallenge(result.challengeId); setMessage(result.message);
      } else {
        const result = await api<{ message: string }>(`${path}/confirm`, { method: "POST", body: JSON.stringify({ challengeId: challenge, code: form.get("code") }) }, token);
        setTarget(null); setChallenge(""); await load(token); setMessage(result.message);
      }
    });
  }
  useEffect(()=>{if(token)void run(()=>load(token));},[token]);
  if(!data)return <main className="p-8"><p role="status">{message||'Loading payout reviews…'}</p></main>;
  return <main className="min-h-screen bg-white p-6 text-[#453332] sm:p-10">
    <div className="mx-auto max-w-6xl">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl font-semibold">Payout reviews</h1><nav aria-label="Admin" className="flex flex-wrap items-center gap-5"><a href="/admin">Dashboard</a><a href="/admin/waitlist">Waitlist</a><a href="/admin/users">Users</a>{token && <button disabled={busy} onClick={clear}>Sign out</button>}</nav></header>
      <p role="status" aria-live="polite" className="mb-4 text-[#404040]">{message}</p>
      {!data ? <form onSubmit={login} className="mx-auto grid max-w-md gap-4"><p>Sign in with your verified Owuja platform-administrator account.</p><label>Email<input className={field} name="email" type="email" autoComplete="username" required /></label><label>Password<input className={field} name="password" type="password" autoComplete="current-password" required /></label><button className={button} disabled={busy}>Sign in</button></form> : <>
        <section className="mb-8 rounded-3xl border border-[#DFDFDF] p-6"><h2 className="text-xl font-semibold">Funds remain held</h2><p className="mt-2">Email approval records your review. It does not release money. Bank transfers are disabled until these checks are connected:</p><ul className="mt-3 list-disc space-y-1 pl-5">{data.externalBlocks.map(reason => <li key={reason}>{reason}</li>)}</ul></section>
        <div className="mb-5 flex items-center justify-between gap-4"><p>Paid activity from the latest {data.limit} orders. Amounts below exclude VAT from seller earnings.</p><button className={button} disabled={busy} onClick={() => void run(() => load(token))}>Refresh</button></div>
        <div className="grid gap-5 md:grid-cols-2">{data.rows.map(row => <article key={row.orderId} className="rounded-3xl border border-[#DFDFDF] p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{row.shopName}</h2><span className="rounded-full bg-[#453332] px-3 py-1 text-sm text-white">{row.mode === "sandbox" ? "Test" : row.mode}</span></div><p className="mt-2 break-all text-sm text-[#404040]">Order {row.orderId}</p><dl className="my-5 grid grid-cols-2 gap-3"><dt>Merchandise</dt><dd className="text-right font-semibold">{row.currency} {row.subtotal}</dd><dt>Owuja 10%</dt><dd className="text-right font-semibold">{row.currency} {row.commission}</dd><dt>Processing fees</dt><dd className="text-right font-semibold">{row.processingFees === null ? "Awaiting actual fees" : `${row.currency} ${row.processingFees}`}</dd><dt>Seller earnings</dt><dd className="text-right font-semibold">{row.sellerEarnings === null ? "Pending" : `${row.currency} ${row.sellerEarnings}`}</dd></dl><p className="font-semibold">{row.reviewState === "approved_held" ? "Review approved · funds held" : row.reviewState === "changed" ? "Order changed · review again" : "Not approved"}</p>{row.blockers.length > 0 && <ul className="my-3 list-disc space-y-1 pl-5 text-sm text-[#404040]">{row.blockers.map(reason => <li key={reason}>{reason}</li>)}</ul>}<button className={`${button} mt-4`} disabled={busy || row.blockers.length > 0 || row.reviewState === "approved_held"} onClick={() => { setTarget(row); setChallenge(""); setMessage(""); }}>Review approval</button></article>)}</div>
        {!data.rows.length && <p className="py-10 text-center">No online-payment orders in the latest order activity.</p>}
        <section className="mt-10"><h2 className="mb-4 text-xl font-semibold">Recent audit activity</h2><div className="space-y-3">{data.audit.map((event, index) => <div key={`${event.createdAt}-${index}`} className="rounded-xl border border-[#DFDFDF] p-4"><p>{event.event.replaceAll("_", " ")}</p><p className="break-all text-sm text-[#404040]">{event.orderId} · {new Date(event.createdAt).toLocaleString()}</p></div>)}</div></section>
      </>}
      {target && <section role="dialog" aria-modal="true" aria-labelledby="payout-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-5"><form onSubmit={approve} className="grid w-full max-w-lg gap-4 rounded-3xl bg-white p-6"><h2 id="payout-title" className="text-xl font-semibold">Approve payout review</h2><p>{target.shopName} · {target.currency} {target.sellerEarnings}</p><p>This records review approval only. It will not transfer funds.</p>{challenge ? <label>Six-digit email code<input autoFocus className={field} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required /></label> : <label>Confirm your administrator password<input autoFocus className={field} name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>}<p className="text-sm" role="status">{message}</p><button className={button} disabled={busy}>{busy ? "Please wait…" : challenge ? "Confirm review" : "Send approval code"}</button><button type="button" disabled={busy} onClick={() => { setTarget(null); setChallenge(""); }}>Cancel</button>{challenge && <button type="button" disabled={busy} onClick={() => setChallenge("")}>Request a new code</button>}</form></section>}
    </div>
  </main>;
}
