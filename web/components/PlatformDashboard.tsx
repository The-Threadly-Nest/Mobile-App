"use client";
import { useState, useEffect, type FormEvent, type ReactNode } from "react";
import {useRouter} from 'next/navigation';
import {useAdminSession} from './AdminSession';
import WaitlistAdmin from './WaitlistAdmin';
import { api, ApiError, errorMessage } from "../lib/api";

type IconName = "grid" | "orders" | "house" | "users" | "wallet" | "mail" | "arrow" | "search" | "bell" | "logout" | "shield" | "check";
const paths: Record<IconName, ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  orders: <><rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4V2m6 2V2M9 10h6m-6 5h6"/></>,
  house: <><path d="m3 10 9-7 9 7v10H3ZM9 20v-7h6v7"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m3 10v-3a6 6 0 0 0-2-4"/></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="3"/><path d="m5 5 12-3v3m4 7h-6v4h6"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></>,
  arrow: <path d="M6 18 18 6M6 6h12v12"/>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  bell: <><path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4Zm5 4h4"/></>,
  logout: <><path d="M9 4H4v16h5m5-13 5 5-5 5m-7-5h12"/></>,
  shield: <><path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6Z"/><path d="m8 12 3 3 5-6"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
};
function Icon({ name }: { name: IconName }) { return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>; }
type Dashboard = {
  name: string; mode: string; updatedAt: string; totals: { orders: number; houses: number; customers: number; activeOrders: number };
  statuses: { status: string; count: number }[];
  activity: { days: number; total: number; buckets: { start: string; count: number }[] };
  collections: { currency: string; amount: string; count: number }[];
  shares: { currency: string; commission: string; seller: string; pending: number }[];
  recent: { id: string; orderId: string; shopName: string; customerName: string | null; amount: string; currency: string; state: string; createdAt: string }[];
  latestOrders: { id: string; itemName: string; status: string; createdAt: string; customer: { name: string }; fashionHouse: { shopName: string } }[];
  latestHouses: { id: string; shopName: string; location: string | null; _count: { orders: number; staff: number } }[];
  actions: { verification: number | null; reviews: number | null }; releaseEnabled: false;
};
const number = (value: number) => new Intl.NumberFormat("en-NG").format(value);
const date = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
const money = (currency: string, value?: string) => value === undefined ? "—" : `${currency} ${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const title = (value: string) => value.replaceAll("_", " ");
type View = "Overview" | "Orders" | "Fashion houses" | "Payments" | "Waitlist";

export default function PlatformDashboard({loginOnly=false}:{loginOnly?:boolean}) {
  const router=useRouter();
  const {token,setToken}=useAdminSession();
  const [data, setData] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [days, setDays] = useState("30"), [currency, setCurrency] = useState("NGN"), [view, setView] = useState<View>("Overview");
  const [query, setQuery] = useState(""), [attention, setAttention] = useState(false);
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('tab')==='waitlist')setView('Waitlist');},[]);
  useEffect(()=>{
    if(loginOnly){if(token)router.replace('/admin');return;}
    if(!token){router.replace('/admin/login');return;}
    let cancelled=false;
    api<Dashboard>('/api/platform/overview?days=30',{},token).then(next=>{if(!cancelled){setData(next);setCurrency(next.collections[0]?.currency||'NGN');}}).catch(error=>{if(!cancelled){setMessage(errorMessage(error));if(error instanceof ApiError&&[401,403].includes(error.status)){setToken('');router.replace('/admin/login');}}});
    return ()=>{cancelled=true;};
  },[token,loginOnly,router,setToken]);
  function signOut() { setToken(""); setData(null); setMessage(""); setQuery(""); setAttention(false); }
  async function load(session: string, range = days) { const next = await api<Dashboard>(`/api/platform/overview?days=${range}`, {}, session); setData(next); return next; }
  async function run(task: () => Promise<void>) {
    if (busy) return; setBusy(true); setMessage("");
    try { await task(); } catch (error) { if (error instanceof ApiError && [401, 403].includes(error.status)) signOut(); setMessage(errorMessage(error)); } finally { setBusy(false); }
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); event.currentTarget.reset();
    await run(async () => { const result = await api<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) }); const next = await load(result.token); setToken(result.token); setCurrency(next.collections[0]?.currency || "NGN"); });
  }
  const selected = data?.collections.find(row => row.currency === currency), share = data?.shares.find(row => row.currency === currency);
  const currencies = [...new Set([currency, ...(data?.collections.map(row => row.currency) || [])])];
  const recent = data?.recent.filter(row => `${row.shopName} ${row.customerName || ""} ${row.orderId} ${row.state}`.toLowerCase().includes(query.toLowerCase())) || [];
  const completed = data?.statuses.filter(row => ["completed", "delivered"].includes(row.status)).reduce((sum, row) => sum + row.count, 0) || 0;
  const peak = Math.max(1, ...(data?.activity.buckets.map(row => row.count) || []));
  const percent = data?.totals.orders ? Math.round(completed / data.totals.orders * 100) : 0;
  if (!loginOnly && !data) return <div className="ow-admin"><main className="ow-shell"><p role="status">{message || 'Opening admin dashboard…'}</p>{message&&<button className="ow-button" onClick={()=>{setToken('');router.replace('/admin/login');}}>Back to login</button>}</main></div>;
  if (loginOnly) return <div className="ow-admin ow-login-page"><main className="ow-login-stage">
    <section className="ow-login ow-card" aria-labelledby="admin-login-title">
      <div style={{display:'flex',flexDirection:'column',alignItems:'center',textAlign:'center'}}>
        <img src="/assets/logo.svg" alt="Owuja" style={{width:150,height:48,objectFit:'contain'}}/>
        <h1 id="admin-login-title" style={{fontSize:30,fontWeight:600,marginTop:24,marginBottom:14}}>Welcome back</h1>
      </div>
      {message && <p role="alert" className="ow-message">{message}</p>}
      <form onSubmit={login}>
        <input aria-label="Email address" name="email" type="email" autoComplete="username" placeholder="Email address" required/>
        <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required/></label>
        <button className="ow-button" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
      </form>
    </section>
  </main></div>;
  if(!data)return null;
  return <div className="ow-admin ow-workspace" data-view={view}><div className="ow-shell">
    <header className="ow-topbar"><a className="ow-brand" href="/admin"><img src="/assets/logo.svg" alt="Owuja"/><span>ADMIN</span></a>
      <nav aria-label="Main navigation">{(["Overview", "Orders", "Fashion houses", "Payments", "Waitlist"] as View[]).map(item => <button key={item} aria-current={view === item ? "page" : undefined} onClick={() => setView(item)}>{item}</button>)}<a href="/admin/users">Customers</a></nav>
      <div className="ow-top-actions"><button className="ow-icon-button" title="Needs attention" aria-label="Show needs attention" aria-expanded={attention} onClick={() => setAttention(!attention)}><Icon name="bell"/>{data && ((data.actions.verification || 0) + (data.actions.reviews || 0) > 0) && <span className="ow-dot"/>}</button><span className="ow-avatar" title={data?.name || "Platform admin"}>{(data?.name || "OW").slice(0, 2).toUpperCase()}</span></div>
    </header>
    <div className="ow-body"><aside className="ow-sidebar" aria-label="Admin tools"><div>{([['grid','Overview'],['orders','Orders'],['house','Fashion houses'],['wallet','Payments']] as [IconName, View][]).map(([icon, item]) => <button key={item} className={view === item ? "is-active" : ""} onClick={() => setView(item)} aria-label={item} title={item}><Icon name={icon}/></button>)}</div><div><a href="/admin/users" title="User accounts" aria-label="User accounts"><Icon name="users"/></a><a href="/admin/payouts" title="Payout reviews" aria-label="Payout reviews"><Icon name="shield"/></a><a href="/admin/waitlist" title="Waitlist" aria-label="Waitlist"><Icon name="mail"/></a></div>{token && <div className="ow-bottom"><button onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="logout"/></button></div>}</aside>
    <main className="ow-content"><div className="ow-greeting"><div><h1>{view === 'Overview' ? <>Welcome back, <span>{data.name}</span></> : view}</h1></div><div className="ow-controls"><span className="ow-mode">{data.mode === "sandbox" ? "Sandbox data" : data.mode === "disabled" ? "Payments disabled" : "Payment records"}</span><button className="ow-button ow-secondary" disabled={busy} onClick={() => void run(async () => { await load(token); })}>{busy ? "Refreshing…" : "Refresh data"}</button></div></div>
      {message && <p role="alert" className="ow-message">{message}</p>}
      {!data ? <section className="ow-login ow-card"><span className="ow-kicker"><Icon name="shield"/> PLATFORM ADMINISTRATION</span><h2>A little clarity.<br/>A lot of possibility.</h2><p>Manage your fashion community, keep an eye on orders, and review payments in one place.</p><form onSubmit={login}><label>Email address<input name="email" type="email" autoComplete="username" placeholder="you@owuja.com" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required/></label><button className="ow-button" disabled={busy}>{busy ? "Signing in…" : "Sign in to your dashboard"}<Icon name="arrow"/></button></form><p className="ow-small">Restricted to verified Owuja platform administrators.</p></section> : <>
      {view==='Waitlist'&&<div className="ow-embedded-waitlist"><WaitlistAdmin embedded/></div>}
      {attention && <section className="ow-attention ow-card"><h2>Needs attention</h2><p>Seller checks: {data.actions.verification ?? "Not configured"} · Reviews awaiting a code: {data.actions.reviews ?? "Not configured"}</p><a href="/admin/payouts">Open payout reviews <Icon name="arrow"/></a><p className="ow-small">This is an operational summary, not a notification inbox. Bank payouts remain disabled.</p></section>}
      {view === "Orders" && <section className="ow-card ow-directory"><div className="ow-card-heading"><div><h2>Latest orders</h2><p>8 most recent orders · all fashion houses</p></div><Icon name="orders"/></div><div className="ow-table-wrap"><table><thead><tr><th>Order & item</th><th>Customer</th><th>Fashion house</th><th>Status</th></tr></thead><tbody>{data.latestOrders.map(row=><tr key={row.id}><td><strong>{row.itemName}</strong><p className="ow-small" title={row.id}>{row.id.slice(0,8)} · {date(row.createdAt)}</p></td><td>{row.customer.name}</td><td>{row.fashionHouse.shopName}</td><td className="ow-capitalize">{title(row.status)}</td></tr>)}</tbody></table>{!data.latestOrders.length&&<p className="ow-empty">No orders yet.</p>}</div></section>}
      {view === "Fashion houses" && <section className="ow-card ow-directory"><div className="ow-card-heading"><div><h2>Newest fashion houses</h2><p>Latest 8 registrations</p></div><a href="/admin/users">Manage accounts ↗</a></div><div className="ow-house-list">{data.latestHouses.map(row=><article key={row.id}><span className="ow-stat-icon"><Icon name="house"/></span><div><h3>{row.shopName}</h3><p>{row.location||"Location not provided"}</p><p>{row._count.orders} orders · {row._count.staff} staff</p></div></article>)}</div>{!data.latestHouses.length&&<p className="ow-empty">No fashion houses registered yet.</p>}</section>}
      {view === "Payments" && <section className="ow-card ow-directory"><div className="ow-card-heading"><div><h2>Payment operations</h2><p>Collections, review and release are separate stages.</p></div><a className="ow-button" href="/admin/payouts">Open payout reviews <Icon name="arrow"/></a></div><p className="ow-small">Verified checkout records appear in the payment history below. Review approval does not release funds. Provider settlement and payout-account checks still need to be connected.</p></section>}
      <section className="ow-stats" aria-label="Marketplace totals">{([['orders','Total orders',data.totals.orders],['house','Fashion houses',data.totals.houses],['users','Customers',data.totals.customers],['check','Active orders',data.totals.activeOrders]] as [IconName,string,number][]).map(([icon,label,value]) => <article className="ow-card ow-stat" key={label}><span className="ow-stat-icon"><Icon name={icon}/></span><div><p>{label}</p><strong>{number(value)}</strong></div><span className="ow-small">All time</span></article>)}</section>
      <div className="ow-dashboard-grid">
        <section className="ow-card ow-balance"><div className="ow-card-heading"><div><h2>Seller earnings</h2><p>Recorded net · all time</p></div><Icon name="wallet"/></div><div className="ow-dark-card"><div className="ow-dark-top"><span>OWUJA</span><Icon name="shield"/></div><p>After 10% commission & processing fees</p><strong>{money(currency, share?.seller ?? (selected ? undefined : "0"))}</strong><div><span>VAT excluded</span><span>Held · not withdrawable</span></div></div><div className="ow-balance-foot"><span>Owuja’s recorded share<strong>{money(currency, share?.commission ?? (selected ? undefined : "0"))}</strong></span><select aria-label="Currency" value={currency} onChange={event => setCurrency(event.target.value)}>{currencies.map(value => <option key={value}>{value}</option>)}</select></div>{!!share?.pending && <p className="ow-small">{share.pending} order calculation(s) pending complete payment or actual fees.</p>}</section>
        <section className="ow-card ow-chart"><div className="ow-card-heading"><div><h2>Order activity</h2><p>{number(data.activity.total)} orders in this period</p></div><select aria-label="Activity date range" value={days} disabled={busy} onChange={event => { const range=event.target.value; void run(async()=>{await load(token,range);setDays(range);}); }}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="180">Last 180 days</option></select></div><div className="ow-bars" role="img" aria-label={`Order activity: ${data.activity.buckets.map(row=>`${date(row.start)}: ${row.count}`).join('; ')}`}>{data.activity.buckets.map((row,index)=><div className="ow-bar-column" key={row.start}><span className="ow-bar-value">{row.count}</span><div className={`ow-bar ${index===data.activity.buckets.findIndex(bucket=>bucket.count===peak)?"ow-bar-highlight":""}`} style={{height:`${Math.max(3,row.count / peak * 155)}px`}}/><span>{date(row.start)}</span></div>)}</div>{data.activity.total===0 && <p className="ow-small">No orders placed during this period.</p>}</section>
        <section className="ow-card ow-progress"><div className="ow-card-heading"><div><h2>Order fulfilment</h2><p>All-time order progress</p></div><Icon name="orders"/></div><div className="ow-ring" style={{background:`conic-gradient(#F96951 ${percent}%, #F2F1F0 0)`}}><div><strong>{percent}%</strong><span>completed</span></div></div><div className="ow-progress-key"><span><i/>{completed} completed</span><span>{data.totals.activeOrders} active</span></div></section>
        <section className="ow-card ow-payments" id="payment-history"><div className="ow-card-heading"><div><h2>{view === "Orders" ? "Recent order payments" : view === "Fashion houses" ? "Fashion-house payment activity" : "Payment history"}</h2><p>Latest 8 checkout attempts · all currencies</p></div><a className="ow-round-link" href="/admin/payouts" aria-label="Open payout reviews"><Icon name="arrow"/></a></div><label className="ow-search"><Icon name="search"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search recent customer, house or order…" aria-label="Search recent payment activity"/></label><div className="ow-table-wrap"><table><thead><tr><th>Customer & fashion house</th><th>Date</th><th>Status</th><th>Amount</th></tr></thead><tbody>{recent.map(row=><tr key={row.id}><td><div className="ow-person"><span>{(row.customerName||"C").slice(0,1)}</span><div><strong>{row.customerName||"Customer"}</strong><small>{row.shopName}</small><small title={row.orderId}>Order {row.orderId.slice(0,8)}</small></div></div></td><td>{date(row.createdAt)}</td><td><span className={`ow-status ${row.state==='collected'?'ow-status-paid':''}`}><i/>{row.state==='collected'?'Verified':title(row.state)}</span></td><td>{money(row.currency,row.amount)}</td></tr>)}</tbody></table>{!recent.length&&<p className="ow-empty">{query?"No recent payments match your search.":"No payment activity yet. Verified payments will appear here."}</p>}</div></section>
        <section className="ow-card ow-actions"><div className="ow-card-heading"><div><h2>Collections</h2><p>Verified gross · all time</p></div><Icon name="wallet"/></div><strong className="ow-large-amount">{money(currency,selected?.amount || "0")}</strong><p className="ow-small">{selected?.count || 0} verified payment(s). Includes VAT; this is not seller earnings or available cash.</p><div className="ow-action-box"><h3>Keep things moving</h3><a href="/admin/payouts"><span><Icon name="shield"/>Payout reviews</span><b>{data.actions.reviews ?? "—"}</b></a><a href="/admin/users"><span><Icon name="users"/>Manage accounts</span><Icon name="arrow"/></a><a href="/admin/waitlist"><span><Icon name="mail"/>Early-access waitlist</span><Icon name="arrow"/></a></div><p className="ow-small">{data.actions.verification === null ? "Seller identity verification is not configured." : `${data.actions.verification} seller identity check(s) in progress.`} Bank payouts are not enabled.</p></section>
      </div><footer className="ow-footer"><span>Owuja · made for the business of fashion.</span><span>Updated {new Date(data.updatedAt).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Lagos"})} WAT</span></footer>
      </>}
    </main></div>
  </div></div>;
}
