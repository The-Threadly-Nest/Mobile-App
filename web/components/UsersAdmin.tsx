"use client";
import { useState, useEffect, type FormEvent } from "react";
import { useAdminSession } from "./AdminSession";
import { api, errorMessage, ApiError } from "../lib/api";

type User = {
  id: string; email: string; name: string | null; role: string; active: boolean;
  fashionHouseOwned: { shopName: string; _count: { staff: number; orders: number; customers: number } } | null;
};
type Page = { users: User[]; total: number; page: number };

function roleColor(role: string) {
  if (role === "admin") return "#F96951";
  if (role === "staff") return "#7B6F6A";
  return "#928880";
}

export default function UsersAdmin() {
  const { token, setToken } = useAdminSession();
  const [data, setData] = useState<Page | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function load(session: string, page = 1) {
    setData(await api<Page>(`/api/platform/users?${new URLSearchParams({ search, page: String(page) })}`, {}, session));
  }
  async function run(task: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await task(); }
    catch (e) {
      if (e instanceof ApiError && [401, 403].includes(e.status)) { setToken(""); setData(null); setTarget(null); }
      setMessage(errorMessage(e));
    } finally { setBusy(false); }
  }
  useEffect(() => { if (token) void run(() => load(token)); }, [token]);

  if (!data) return (
    <div className="ow-admin" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <p role="status" style={{ fontSize: 14, color: "#928880" }}>{message || "Loading user accounts…"}</p>
    </div>
  );

  return (
    <div className="ow-admin">
      <div className="ow-shell" style={{ maxWidth: 1200 }}>

        {/* Top bar */}
        <header className="ow-topbar" style={{ marginBottom: 32 }}>
          <a className="ow-brand" href="/admin">
            <img src="/assets/logo.svg" alt="Owuja" style={{ width: 116, height: 34, objectFit: "contain" }} />
            <span>ADMIN</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="/admin">Dashboard</a>
            <a href="/admin/waitlist">Waitlist</a>
            <a href="/admin/payouts">Payouts</a>
            <button aria-current="page">User accounts</button>
          </nav>
          <div className="ow-top-actions">
            {token && (
              <button className="ow-button ow-secondary"
                style={{ fontSize: 12, minHeight: 36, padding: "8px 16px" }}
                onClick={() => { setToken(""); setData(null); setTarget(null); }}>
                Sign out
              </button>
            )}
          </div>
        </header>

        {/* Page heading */}
        <div className="ow-greeting" style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: "clamp(26px,2.5vw,36px)", fontWeight: 500, letterSpacing: "-1.2px", margin: 0 }}>
            User accounts
          </h1>
          <p style={{ fontSize: 11, color: "#928880", margin: 0 }}>{data.total} account{data.total !== 1 ? "s" : ""}</p>
        </div>

        {message && <p role="alert" className="ow-message">{message}</p>}

        {/* Search */}
        <div className="ow-card" style={{ marginBottom: 16, padding: "14px 18px" }}>
          <form style={{ display: "flex", gap: 10 }}
            onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void run(() => load(token)); }}>
            <label className="ow-search" style={{ flex: 1, margin: 0 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>
              </svg>
              <input value={search} maxLength={254} onChange={e => setSearch(e.target.value)}
                placeholder="Search name or email…" aria-label="Search users" />
            </label>
            <button className="ow-button" disabled={busy}
              style={{ minHeight: 40, padding: "8px 18px", fontSize: 12 }}>
              {busy ? "Searching…" : "Search"}
            </button>
          </form>
        </div>

        {/* Users list */}
        <div style={{ display: "grid", gap: 10 }}>
          {data.users.map(user => (
            <article key={user.id} className="ow-card"
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "14px 18px", flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                <span style={{
                  display: "grid", placeItems: "center", width: 38, height: 38, flexShrink: 0,
                  borderRadius: "50%", background: "#f4e1da", color: "#453332", fontWeight: 600, fontSize: 14,
                }}>
                  {(user.name || user.email).slice(0, 1).toUpperCase()}
                </span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontWeight: 600, fontSize: 13, margin: "0 0 2px" }}>{user.name || "Unnamed account"}</p>
                  <p style={{ fontSize: 11, color: "#928880", margin: "0 0 5px", overflowWrap: "anywhere" }}>{user.email}</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    <span style={{
                      fontSize: 9, fontWeight: 600, letterSpacing: ".8px", textTransform: "uppercase",
                      padding: "3px 8px", borderRadius: 20, background: "#f7f6f5", color: roleColor(user.role),
                    }}>{user.role}</span>
                    <span style={{
                      fontSize: 9, fontWeight: 500, padding: "3px 8px", borderRadius: 20,
                      background: user.active ? "#e8f5e9" : "#fde8e4",
                      color: user.active ? "#2e7d32" : "#c0392b",
                    }}>{user.active ? "Active" : "Pending"}</span>
                    {user.fashionHouseOwned && (
                      <span style={{ fontSize: 9, padding: "3px 8px", borderRadius: 20, background: "#f7f6f5", color: "#6b5e58" }}>
                        {user.fashionHouseOwned.shopName} · {user.fashionHouseOwned._count.staff} staff · {user.fashionHouseOwned._count.orders} orders
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                style={{ flexShrink: 0, minHeight: 34, padding: "7px 14px", borderRadius: 36, border: "1px solid #f0ebe7", background: "white", color: "#c0392b", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                disabled={busy}
                onClick={() => { setTarget(user); setEmail(""); setConfirmation(""); }}>
                Delete account
              </button>
            </article>
          ))}
          {!data.users.length && <p className="ow-empty">No accounts match your search.</p>}
        </div>

        {/* Pagination */}
        {data.total > 25 && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
            <button className="ow-button ow-secondary" style={{ fontSize: 11, minHeight: 36, padding: "8px 16px" }}
              disabled={busy || data.page === 1} onClick={() => void run(() => load(token, data.page - 1))}>
              ← Previous
            </button>
            <span style={{ fontSize: 11, color: "#928880" }}>Page {data.page}</span>
            <button className="ow-button ow-secondary" style={{ fontSize: 11, minHeight: 36, padding: "8px 16px" }}
              disabled={busy || data.page * 25 >= data.total} onClick={() => void run(() => load(token, data.page + 1))}>
              Next →
            </button>
          </div>
        )}

        <footer className="ow-footer" style={{ marginTop: 28 }}>
          <span>{data.total} user accounts</span>
          <a href="/admin" style={{ color: "#928880", textDecoration: "none", fontSize: 10 }}>← Back to dashboard</a>
        </footer>
      </div>

      {/* Delete confirmation dialog */}
      {target && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", background: "#0006", padding: 20 }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-title"
            style={{ background: "white", borderRadius: 24, padding: 28, maxWidth: 500, width: "100%", display: "grid", gap: 16 }}>
            <h2 id="delete-title" style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>
              Permanently delete {target.name || target.email}?
            </h2>
            <p style={{ fontSize: 12, lineHeight: 1.7, color: "#6b5e58", margin: 0 }}>
              This cannot be undone. Related orders, invoices, measurements, messages, bookings and waitlist registration will be deleted.
              {target.fashionHouseOwned && ` Their fashion house and ${target.fashionHouseOwned._count.staff} staff accounts will also be deleted.`}
            </p>
            <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
              Type the account email
              <input style={{ border: "1px solid #e7e5e3", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}
                value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" />
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
              Type DELETE to confirm
              <input style={{ border: "1px solid #e7e5e3", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}
                value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" />
            </label>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="ow-button ow-secondary" style={{ fontSize: 12, minHeight: 38, padding: "8px 16px" }}
                disabled={busy} onClick={() => setTarget(null)}>Cancel</button>
              <button className="ow-button"
                style={{ fontSize: 12, minHeight: 38, padding: "8px 16px", background: "#c0392b" }}
                disabled={busy || email !== target.email || confirmation !== "DELETE"}
                onClick={() => void run(async () => {
                  const result = await api<{ message: string }>(`/api/platform/users/${target.id}/delete`, {
                    method: "POST", body: JSON.stringify({ email, confirmation }),
                  }, token);
                  setTarget(null); await load(token); setMessage(result.message);
                })}>
                Delete permanently
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
