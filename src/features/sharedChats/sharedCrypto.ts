// End-to-end encryption and signatures for shared chats. Pure WebCrypto, so it runs the same in browsers and Node.
// Each person has an RSA-OAEP key (to receive session keys) and an ECDSA P-256 key (to sign what they write).
// Each shared chat has its own AES-GCM key; only invited members can unwrap it.
import { fromBase64, toBase64 } from "../../lib/base64";

export interface PublicIdentity {
  enc: JsonWebKey;
  sign: JsonWebKey;
}

export interface Identity extends PublicIdentity {
  encPrivate: JsonWebKey;
  signPrivate: JsonWebKey;
}

const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const ECDSA = { name: "ECDSA", namedCurve: "P-256" };
const SIGN = { name: "ECDSA", hash: "SHA-256" };
/** Browsers offer WebCrypto only on secure (https://) pages, and Azure DevOps Server is often opened over http://. */
export const encryptionAvailable = (): boolean => !!globalThis.crypto?.subtle;

const subtle = () => {
  if (!encryptionAvailable())
    throw new Error("Shared chats need encryption, which browsers allow only when Azure DevOps is opened with https://.");
  return globalThis.crypto.subtle;
};

export { fromBase64, toBase64 };

/** JSON with object keys sorted at every level, so the same value always signs the same way. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
}

const utf8 = (text: string) => new TextEncoder().encode(text);

export async function newIdentity(): Promise<Identity> {
  const enc = await subtle().generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, [
    "encrypt",
    "decrypt",
  ]);
  const sign = await subtle().generateKey(ECDSA, true, ["sign", "verify"]);
  return {
    enc: await subtle().exportKey("jwk", enc.publicKey),
    encPrivate: await subtle().exportKey("jwk", enc.privateKey),
    sign: await subtle().exportKey("jwk", sign.publicKey),
    signPrivate: await subtle().exportKey("jwk", sign.privateKey),
  };
}

/** Only the public parts of a JWK, so stored keys can't carry private material or extra fields. */
export function publicJwk(jwk: unknown): JsonWebKey | undefined {
  if (!jwk || typeof jwk !== "object") return undefined;
  const key = jwk as JsonWebKey;
  if (key.kty === "RSA" && typeof key.n === "string" && typeof key.e === "string" && key.n.length >= 300 && key.n.length <= 1200)
    return { kty: "RSA", n: key.n, e: key.e, alg: "RSA-OAEP-256", ext: true };
  if (
    key.kty === "EC" &&
    key.crv === "P-256" &&
    typeof key.x === "string" &&
    typeof key.y === "string" &&
    key.x.length <= 64 &&
    key.y.length <= 64
  )
    return { kty: "EC", crv: "P-256", x: key.x, y: key.y, ext: true };
  return undefined;
}

/** A short, stable fingerprint of someone's public keys, for pinning. */
export async function fingerprint(identity: PublicIdentity): Promise<string> {
  const enc = publicJwk(identity.enc);
  const sign = publicJwk(identity.sign);
  const digest = new Uint8Array(
    await subtle().digest("SHA-256", utf8(canonical({ enc: { n: enc?.n, e: enc?.e }, sign: { x: sign?.x, y: sign?.y } }))),
  );
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newSessionKey(): string {
  return toBase64(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

export function newId(bytes = 12): string {
  return [...globalThis.crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function wrapKey(publicKey: JsonWebKey, sessionKey: string): Promise<string> {
  const key = await subtle().importKey("jwk", publicJwk(publicKey) as JsonWebKey, RSA, false, ["encrypt"]);
  return toBase64(new Uint8Array(await subtle().encrypt({ name: "RSA-OAEP" }, key, fromBase64(sessionKey))));
}

export async function unwrapKey(privateKey: JsonWebKey, wrapped: string): Promise<string> {
  const key = await subtle().importKey("jwk", privateKey, RSA, false, ["decrypt"]);
  const raw = new Uint8Array(await subtle().decrypt({ name: "RSA-OAEP" }, key, fromBase64(wrapped)));
  if (raw.length !== 32) throw new Error("The shared chat key is not valid.");
  return toBase64(raw);
}

/** Encrypts a value; `bound` (for example the session and document id) must match when decrypting, so ciphertext can't be moved. */
export async function seal(sessionKey: string, value: unknown, bound: string): Promise<{ iv: string; data: string }> {
  const key = await subtle().importKey("raw", fromBase64(sessionKey), "AES-GCM", false, ["encrypt"]);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: utf8(bound) }, key, utf8(JSON.stringify(value)));
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

export async function open<T>(sessionKey: string, sealed: { iv: string; data: string }, bound: string): Promise<T> {
  const key = await subtle().importKey("raw", fromBase64(sessionKey), "AES-GCM", false, ["decrypt"]);
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: utf8(bound) },
    key,
    fromBase64(sealed.data),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export async function signValue(privateKey: JsonWebKey, value: unknown): Promise<string> {
  const key = await subtle().importKey("jwk", privateKey, ECDSA, false, ["sign"]);
  return toBase64(new Uint8Array(await subtle().sign(SIGN, key, utf8(canonical(value)))));
}

export async function verifyValue(publicKey: JsonWebKey, value: unknown, signature: string): Promise<boolean> {
  try {
    const jwk = publicJwk(publicKey);
    if (!jwk || jwk.kty !== "EC") return false;
    const key = await subtle().importKey("jwk", jwk, ECDSA, false, ["verify"]);
    return await subtle().verify(SIGN, key, fromBase64(signature), utf8(canonical(value)));
  } catch {
    return false;
  }
}
