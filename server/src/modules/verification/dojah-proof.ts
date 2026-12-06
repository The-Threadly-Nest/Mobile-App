import { createHmac, timingSafeEqual } from "node:crypto";

export function validDojahSignature(raw: Buffer, signature: string, secret: string): boolean {
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
const name = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function identityDigest(first: string, last: string, dob: string, secret: string) {
  return createHmac("sha256", secret).update(JSON.stringify([name(first), name(last), dob])).digest("hex");
}
const object = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
export function dojahDecision(payload: Record<string, unknown>, expectedIdentity: string, secret: string, requiredSteps: string[]) {
  if (payload.verification_status === "Ongoing") return { state: "started", reason: null };
  if (payload.verification_status === "Pending") return { state: "review", reason: "Your checks are under review." };
  if (["Failed", "Abandoned"].includes(text(payload.verification_status))) return { state: "failed", reason: "Verification was not completed. Please try again." };
  if (payload.verification_status !== "Completed") return { state: "review", reason: "Waiting for a supported verification result." };
  const data = object(payload.data);
  if (payload.status !== true || requiredSteps.some(step => object(data[step]).status !== true) || Object.values(data).some(step => object(step).status === false)) {
    return { state: "failed", reason: "One or more identity checks did not pass. Please review your details and try again." };
  }
  const government = object(object(data.government_data).data);
  for (const type of ["nin", "bvn"]) {
    const person = object(object(government[type]).entity);
    const first = text(person.first_name || person.firstname);
    const last = text(person.last_name || person.surname);
    const rawDob = text(person.date_of_birth || person.birthdate || person.dateOfBirth);
    const normalizedDob = rawDob.replaceAll("/", "-");
    const dob = /^\d{4}-\d{2}-\d{2}$/.test(normalizedDob) ? normalizedDob : /^(\d{2})-(\d{2})-(\d{4})$/.test(normalizedDob) ? normalizedDob.replace(/^(\d{2})-(\d{2})-(\d{4})$/, "$3-$2-$1") : "";
    // New sessions collect identity directly with the provider. Legacy sessions
    // still require their original owner match. This runs only after signature,
    // session-reference, widget and required-check validation on the server.
    // Nothing from the mobile callback or an uploaded text field is proof.
    const date = new Date(`${dob}T00:00:00Z`);
    const validDob = Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === dob && date < new Date();
    if (first && last && (expectedIdentity === 'provider-collected-v1' || (validDob && identityDigest(first, last, dob, secret) === expectedIdentity))) return { state: "verified", reason: null };
  }
  return { state: "review", reason: expectedIdentity === 'provider-collected-v1' ? "Your verification is under review." : "The verified identity could not be matched to the submitted owner details." };
}
