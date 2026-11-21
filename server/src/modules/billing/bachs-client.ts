import { ServiceUnavailableException } from "@nestjs/common";

/** Sandbox-only transport. Live money remains deliberately unavailable until
 * account setup, reconciliation and end-to-end sandbox verification are done. */
export class BachsSandboxClient {
  private key() {
    const key = process.env.BACHS_API_KEY || "";
    if (!key.startsWith("sk_sandbox_")) throw new ServiceUnavailableException("Bachs sandbox payments are not configured.");
    return key;
  }

  async request<T>(path: string, options: { body?: Record<string, unknown>; idempotencyKey?: string } = {}): Promise<T> {
    if (!/^\/v1\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(path)) throw new Error("Invalid Bachs API path.");
    if (options.body && !options.idempotencyKey) throw new Error("Bachs writes require a durable idempotency key.");
    if (options.idempotencyKey && !/^[a-zA-Z0-9_-]{16,128}$/.test(options.idempotencyKey)) throw new Error("Invalid payment idempotency key.");
    const headers: Record<string, string> = { Authorization: `Bearer ${this.key()}`, "Content-Type": "application/json" };
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
    // No automatic retries of uncertain writes. The caller must persist and
    // reuse the same idempotency key when recovering a timeout.
    try {
    const response = await fetch(`https://sandbox-api.bachs.io${path}`, {
      method: options.body ? "POST" : "GET", headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(20000), redirect: "error",
    });
    if (!response.ok) throw new ServiceUnavailableException("The payment provider could not complete this request. Please retry safely with the original payment reference.");
    return await response.json() as T;
    } catch {
      // Never expose upstream bodies, bearer tokens or transport internals.
      // Timeout does not mean a write failed: recover using the persisted key.
      throw new ServiceUnavailableException("The payment provider could not confirm this request. Please retry safely with the original payment reference.");
    }
  }
}
