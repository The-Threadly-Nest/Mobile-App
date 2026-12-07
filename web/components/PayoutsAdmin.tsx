"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { useAdminSession } from "./AdminSession";
import AdminLoader from "./AdminLoader";
import { api, ApiError, errorMessage } from "../lib/api";

type Row = {
  orderId: string; shopName: string; currency: string; mode: string;
  subtotal: string; commission: string; processingFees: string | null;
  sellerEarnings: string | null; blockers: string[]; reviewState: string;
  approvedAt: string | null;
  destination?: { bankName: string; accountName: string; accountLast4: string; verified: false } | null;
};
type Data = {
  releaseEnabled: false; externalBlocks: string[]; rows: Row[];
  audit: { orderId: string; event: string; createdAt: string }[];
  limit: number;
};

const money = (currency: string, value: string | null) =>
  value === null ? null : `${currency} ${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PayoutsAdmin({ embedded = false }: { embedded?: boolean }) {
  const { token, setToken } = useAdminSession();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState<Row | null>(null);
  const [challenge, setChallenge] = useState("");
  const approvalDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (target && !approvalDialog.current?.open) approvalDialog.current?.showModal();
  }, [target]);

  async function load(session: string) { setData(await api<Data>("/api/platform/payouts", {}, session)); }
  function clear() { setToken(""); setData(null); setTarget(null); setChallenge(""); }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage("");
    try { await task(); }
    catch (error) { if (error instanceof ApiError && [401, 403].includes(error.status)) clear(); setMessage(errorMessage(error)); }
    finally { setBusy(false); }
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
  useEffect(() => { if (token) void run(() => load(token)); }, [token]);

  if (!data) return <AdminLoader error={message} onRetry={() => void run(() => load(token))} />;

  const content = (
    <>
      {!embedded && (
        <header className="ow-topbar" style={{ marginBottom: 32 }}>
          <a className="ow-brand" href="/admin">
            <img src="/assets/logo.svg" alt="Owuja" style={{ width: 116, height: 34, objectFit: "contain" }} />
            <span>ADMIN</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="/admin">Dashboard</a>
            <a href="/admin/waitlist">Waitlist</a>
            <a href="/admin/users">Users</a>
            <button aria-current="page">Payouts</button>
          </nav>
          <div className="ow-top-actions">
            {token && (
              <button className="ow-button ow-secondary"
                style={{ fontSize: 12, minHeight: 36, padding: "8px 16px" }}
                disabled={busy} onClick={clear}>
                Sign out
              </button>
            )}
          </div>
        </header>
      )}

      {!embedded && (
        <div className="ow-greeting" style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: "clamp(26px,2.5vw,36px)", fontWeight: 500, letterSpacing: "-1.2px", margin: 0 }}>
            Payout reviews
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="ow-mode">Funds held</span>
            <button className="ow-button ow-secondary"
              style={{ fontSize: 11, minHeight: 36, padding: "8px 16px" }}
              disabled={busy} onClick={() => void run(() => load(token))}>
              {busy ? "Refreshing…" : "Refresh data"}
            </button>
          </div>
        </div>
      )}

        {message && <p role="alert" aria-live="polite" className="ow-message">{message}</p>}

        {/* Funds held notice */}
        <div className="ow-card ow-attention" style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <span style={{ display: "grid", placeItems: "center", width: 36, height: 36, flexShrink: 0, borderRadius: "50%", background: "#fce3de", color: "#F96951" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 10 9-7 9 7v10H3ZM9 20v-7h6v7"/>
              </svg>
            </span>
            <div>
              <h2 style={{ fontSize: 14, fontWeight: 600, margin: "0 0 6px" }}>Funds remain held</h2>
              <p style={{ fontSize: 11, color: "#6b5e58", margin: "0 0 10px", lineHeight: 1.6 }}>
                Email approval records your review. It does not release money. Bank transfers are disabled until these checks are connected:
              </p>
              <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                {data.externalBlocks.map(reason => (
                  <li key={reason} style={{ fontSize: 11, color: "#6b5e58", lineHeight: 1.5 }}>{reason}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <p style={{ fontSize: 11, color: "#928880", marginBottom: 16 }}>
          Paid activity from the latest {data.limit} orders. Amounts below exclude VAT from seller earnings.
        </p>

        {/* Payout cards grid */}
        {data.rows.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14, marginBottom: 28 }}>
            {data.rows.map(row => {
              const approved = row.reviewState === "approved_held";
              const changed = row.reviewState === "changed";
              const canApprove = row.blockers.length === 0 && !approved;
              return (
                <article key={row.orderId} className="ow-card" style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                  {/* Card header */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
                    <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{row.shopName}</h2>
                  </div>
                  <p style={{ fontSize: 10, color: "#928880", marginBottom: 16, wordBreak: "break-all" }}>Order {row.orderId}</p>
                  <div className="ow-payout-destination">
                    <h3>Saved bank details</h3>
                    {row.destination ? <><p>{row.destination.accountName}</p><p>{row.destination.bankName} · •••• {row.destination.accountLast4}</p><p>Bank destination verification required</p></> : <p>No bank details provided</p>}
                  </div>

                  {/* Amounts */}
                  <div style={{ background: "#f8f7f6", borderRadius: 14, padding: "12px 14px", marginBottom: 14 }}>
                    {[
                      ["Merchandise", money(row.currency, row.subtotal) ?? "—"],
                      ["Owuja 10%", money(row.currency, row.commission) ?? "—"],
                      ["Processing fees", money(row.currency, row.processingFees) ?? "Awaiting actual fees"],
                      ["Seller earnings", money(row.currency, row.sellerEarnings) ?? "Pending"],
                    ].map(([label, value]) => (
                      <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: "1px solid #f0eeec" }}>
                        <span style={{ fontSize: 11, color: "#6b5e58" }}>{label}</span>
                        <span style={{ fontSize: 11, fontWeight: 600 }}>{value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Status */}
                  <div style={{ marginBottom: 14 }}>
                    <span style={{
                      display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600,
                      color: approved ? "#2e7d32" : changed ? "#b45309" : "#928880",
                    }}>
                      <i style={{ width: 6, height: 6, borderRadius: "50%", background: approved ? "#43a047" : changed ? "#f59e0b" : "#b4a59d", display: "block" }} />
                      {approved ? "Review approved · funds held" : changed ? "Order changed · review again" : "Not approved"}
                    </span>
                    {row.blockers.length > 0 && (
                      <ul style={{ margin: "10px 0 0", paddingLeft: 16, display: "grid", gap: 3 }}>
                        {row.blockers.map(reason => (
                          <li key={reason} style={{ fontSize: 10, color: "#928880", lineHeight: 1.5 }}>{reason}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button className="ow-button"
                    style={{ marginTop: "auto", fontSize: 12, minHeight: 38, padding: "8px 16px", opacity: !canApprove ? 0.4 : 1 }}
                    disabled={busy || !canApprove}
                    onClick={() => { setTarget(row); setChallenge(""); setMessage(""); }}>
                    Review withdrawal
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="ow-empty" style={{ textAlign: "center", padding: "40px 0" }}>
            No seller withdrawal requests yet.
          </p>
        )}

        {/* Audit log */}
        {data.audit.length > 0 && (
          <section className="ow-card" style={{ marginBottom: 20 }}>
            <div className="ow-card-heading">
              <div>
                <h2 style={{ fontSize: 14, fontWeight: 600 }}>Recent audit activity</h2>
                <p className="ow-small">{data.audit.length} recent event{data.audit.length !== 1 ? "s" : ""}</p>
              </div>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {data.audit.map((event, index) => (
                <div key={`${event.createdAt}-${index}`}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, padding: "10px 0", borderBottom: "1px solid #f5f3f1" }}>
                  <p style={{ fontSize: 11, margin: 0 }}>{event.event.replaceAll("_", " ")}</p>
                  <p style={{ fontSize: 10, color: "#928880", flexShrink: 0, margin: 0, wordBreak: "break-all", textAlign: "right" }}>
                    {event.orderId.slice(0, 8)} · {new Date(event.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className="ow-footer">
          <span>Payout reviews</span>
          <a href="/admin" style={{ color: "#928880", textDecoration: "none", fontSize: 10 }}>← Back to dashboard</a>
        </footer>
      {/* Approve dialog */}
      {target && (
        <dialog ref={approvalDialog} className="ow-house-dialog ow-payout-dialog" aria-labelledby="payout-title" onCancel={event => { if (busy) event.preventDefault(); else { setTarget(null); setChallenge(''); } }}>
          <form onSubmit={approve}>
            <h2 id="payout-title" style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Approve withdrawal request</h2>
            <p style={{ fontSize: 12, color: "#6b5e58", margin: 0 }}>
              {target.shopName} · {money(target.currency, target.sellerEarnings) ?? "Pending"}
            </p>
            <div className="ow-payout-destination">
              <h3>Saved bank details</h3>
              {target.destination ? <><p>{target.destination.accountName}</p><p>{target.destination.bankName} · •••• {target.destination.accountLast4}</p></> : <p>No bank details provided</p>}
              <p>Bank destination verification required</p>
            </div>
            <p>The seller pays the bank-transfer fee. A provider quote and final amount are required before a transfer can be authorized.</p>
            <p style={{ fontSize: 12, color: "#928880", margin: 0 }}>
              This records review approval only. It will not transfer funds.
            </p>
            {challenge ? (
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                Six-digit email code
                <input autoFocus style={{ border: "1px solid #e7e5e3", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}
                  name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
              </label>
            ) : (
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                Confirm your administrator password
                <input autoFocus style={{ border: "1px solid #e7e5e3", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}
                  name="password" type="password" autoComplete="current-password" maxLength={128} required />
              </label>
            )}
            {message && <p style={{ fontSize: 11, color: "#928880", margin: 0 }} role="status">{message}</p>}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="ow-button" style={{ fontSize: 12, minHeight: 38, padding: "8px 18px" }} disabled={busy}>
                {busy ? "Please wait…" : challenge ? "Confirm review" : "Send approval code"}
              </button>
              {challenge && (
                <button type="button" className="ow-button ow-secondary" style={{ fontSize: 12, minHeight: 38, padding: "8px 16px" }}
                  disabled={busy} onClick={() => setChallenge("")}>
                  Request a new code
                </button>
              )}
              <button type="button" className="ow-button ow-secondary" style={{ fontSize: 12, minHeight: 38, padding: "8px 16px" }}
                disabled={busy} onClick={() => { setTarget(null); setChallenge(""); }}>
                Cancel
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
  return embedded ? content : <div className="ow-admin ow-workspace"><main className="ow-shell">{content}</main></div>;
}
