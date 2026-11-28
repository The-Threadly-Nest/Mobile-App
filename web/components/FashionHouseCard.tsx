"use client";
export type HouseSummary = {
  id: string; shopName: string; location: string | null; phone: string | null;
  currency: string; createdAt: string;
  revenue?: { currency: string; amount: string }[];
  _count: { orders: number; staff: number; customers: number };
};

function Revenue({ house }: { house: HouseSummary }) {
  if (house.revenue === undefined) return <span className="ow-hc-revenue-value">Not available</span>;
  if (!house.revenue.length) return <span className="ow-hc-revenue-value ow-hc-muted">No verified collections yet</span>;
  return <>{house.revenue.map(row => (
    <span key={row.currency} className="ow-hc-revenue-value">
      {row.currency} {Number(row.amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </span>
  ))}</>;
}

export default function FashionHouseCard({ house }: { house: HouseSummary }) {
  const initial = house.shopName.slice(0, 1).toUpperCase();
  const registered = house.createdAt
    ? new Date(house.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "—";
  return (
    <article className="ow-hc">
      <div className="ow-hc-header">
        <span className="ow-hc-monogram">{initial}</span>
        <div className="ow-hc-title">
          <h3>{house.shopName}</h3>
          <p>{house.location || "Location not provided"}</p>
        </div>
      </div>
      <dl className="ow-hc-stats">
        <div><dt>Orders</dt><dd>{house._count.orders}</dd></div>
        <div><dt>Customers</dt><dd>{house._count.customers ?? "—"}</dd></div>
        <div><dt>Staff</dt><dd>{house._count.staff}</dd></div>
      </dl>
      <div className="ow-hc-divider" />
      <div className="ow-hc-meta">
        <div className="ow-hc-meta-row">
          <span>Phone</span>
          <span>{house.phone || "Not provided"}</span>
        </div>
        <div className="ow-hc-meta-row">
          <span>Currency</span>
          <span>{house.currency || "—"}</span>
        </div>
        <div className="ow-hc-meta-row">
          <span>Registered</span>
          <span>{registered}</span>
        </div>
      </div>
      <div className="ow-hc-revenue">
        <span className="ow-hc-revenue-label">Revenue · gross collected, all time</span>
        <Revenue house={house} />
      </div>
    </article>
  );
}
