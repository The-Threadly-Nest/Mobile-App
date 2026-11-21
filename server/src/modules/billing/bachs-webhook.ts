import { createHmac, timingSafeEqual } from "node:crypto";

// Verify the original bytes before parsing JSON. Supports signature rotation.
export function verifyBachsWebhook(raw: Buffer, header: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!secret || !header || header.length > 4096 || !Buffer.isBuffer(raw) || raw.length === 0 || raw.length > 1024 * 1024) return false;
  const parts = header.split(",").map(part => part.trim().split("="));
  const timestamps = parts.filter(([key]) => key === "t");
  if (timestamps.length !== 1 || !/^\d+$/.test(timestamps[0][1] || "")) return false;
  const timestamp = Number(timestamps[0][1]);
  if (timestamps[0].length !== 2) return false;
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamps[0][1]}.`).update(raw).digest();
  return parts.some(([key, signature]) => key === "v1" && /^[a-f\d]{64}$/i.test(signature || "") && timingSafeEqual(expected, Buffer.from(signature, "hex")));
}
