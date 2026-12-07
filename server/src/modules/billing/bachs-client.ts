import { ConflictException, HttpException, ServiceUnavailableException } from "@nestjs/common";
import { appLogger } from "../../core/logging";

/** Sandbox-only transport. Live money remains deliberately unavailable until
 * account setup, reconciliation and end-to-end sandbox verification are done. */
export class BachsSandboxClient {
  private key() {
    const key = process.env.BACHS_API_KEY || "";
    if (!key.startsWith("sk_sandbox_")) throw new ServiceUnavailableException("Bachs sandbox payments are not configured.");
    return key;
  }

  async request<T>(path: string, options: { body?: Record<string, unknown>; idempotencyKey?: string; timeoutMs?: number; accountId?: string } = {}): Promise<T> {
    if (!/^\/v1\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(path)) throw new Error("Invalid Bachs API path.");
    if (options.body && !options.idempotencyKey) throw new Error("Bachs writes require a durable idempotency key.");
    if (options.idempotencyKey && !/^[a-zA-Z0-9_-]{16,128}$/.test(options.idempotencyKey)) throw new Error("Invalid payment idempotency key.");
    const headers: Record<string, string> = { Authorization: `Bearer ${this.key()}`, "Content-Type": "application/json" };
    if (options.accountId) {
      if (!/^[A-Za-z0-9_-]{1,150}$/.test(options.accountId)) throw new Error('Invalid connected account ID.');
      headers['X-Account-Id'] = options.accountId;
    }
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
    // No automatic retries of uncertain writes. The caller must persist and
    // reuse the same idempotency key when recovering a timeout.
    try {
    const response = await fetch(`https://sandbox-api.bachs.io${path}`, {
      method: options.body ? "POST" : "GET", headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(Math.min(20000, Math.max(1000, options.timeoutMs ?? 20000))), redirect: "error",
    });
    if (!response.ok) {
      // Log only status and operation, never keys, request/response bodies or
      // provider customer data. This distinguishes setup errors from outages.
      appLogger.warn(`Bachs ${options.body ? "write" : "read"} rejected (HTTP ${response.status}).`);
      if ([401, 403].includes(response.status)) throw new ConflictException("The payment provider's sandbox access is not configured correctly. Please contact support.");
      if ([400, 422].includes(response.status)) throw new ConflictException("The payment provider rejected this checkout. Your order is saved; contact support before trying another payment.");
      throw new ServiceUnavailableException("The payment provider could not confirm this request.");
    }
    return await response.json() as T;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      appLogger.warn("Bachs request had a transport or response-reading failure. Its outcome requires reconciliation.");
      // Never expose upstream bodies, bearer tokens or transport internals.
      // Timeout does not mean a write failed: recover using the persisted key.
      throw new ServiceUnavailableException("The payment provider could not confirm this request. Please retry safely with the original payment reference.");
    }
  }
}
