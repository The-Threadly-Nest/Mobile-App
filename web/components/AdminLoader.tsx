"use client";

// Same geometry, colours and rotation timing as the mobile startup spinner.
const outerPath = Array.from({ length: 48 }, (_, index) => {
  const angle = index * Math.PI / 24;
  const radius = index % 4 === 1 || index % 4 === 2 ? 38 : 33;
  return `${index ? "L" : "M"}${40 + Math.cos(angle) * radius} ${40 + Math.sin(angle) * radius}`;
}).join(" ") + " Z M40 16 A24 24 0 1 0 40 64 A24 24 0 1 0 40 16 Z";

export default function AdminLoader({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  return (
    <div style={{ minHeight: "60dvh", display: "grid", placeItems: "center", padding: 24 }}>
      {error ? (
        <div style={{ textAlign: "center", color: "#453332", fontSize: 16 }}>
          <p role="alert">{error}</p>
          {onRetry && <button type="button" onClick={onRetry} style={{ background: "#453332", color: "#FFFFFF", border: 0, borderRadius: 36, minHeight: 48, padding: "12px 24px", marginTop: 16 }}>Try again</button>}
        </div>
      ) : (
        <div role="status" aria-label="Loading" style={{ position: "relative", width: 80, height: 80 }}>
          <style>{`@keyframes ow-admin-gear{to{transform:rotate(360deg)}}.ow-admin-outer{animation:ow-admin-gear 6s linear infinite;transform-origin:40px 40px}.ow-admin-inner{animation:ow-admin-gear 4.5s linear infinite;transform-origin:30px 30px}@media(prefers-reduced-motion:reduce){.ow-admin-outer,.ow-admin-inner{animation:none}}`}</style>
          <svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r="36" stroke="#453332" strokeWidth="7" fill="none" />
            <path className="ow-admin-outer" d={outerPath} fill="#453332" fillRule="evenodd" />
          </svg>
          <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true" style={{ position: "absolute", left: 12.5, top: 10 }}>
            <polygon className="ow-admin-inner" fill="#F96951" points="60,30 46.91,36.16 52.98,49.28 39,45.59 35.21,59.54 26.87,47.72 15,55.98 16.21,41.57 1.81,40.26 12,30 1.81,19.74 16.21,18.43 15,4.02 26.87,12.28 35.21,0.46 39,14.41 52.98,10.72 46.91,23.84" />
          </svg>
        </div>
      )}
    </div>
  );
}
