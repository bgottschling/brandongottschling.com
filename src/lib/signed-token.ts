// Small HMAC-signed tokens: "<base64url(payload)>.<base64url(signature)>".
//
// One secret, CARD_TOKEN_SECRET, signs every token the site hands out. The
// `scope` inside each payload keeps a token minted for one job (a contact form
// load, say) from being accepted for another (unlocking the card). Bumping
// CARD_AUTH_VERSION invalidates every token already issued.
//
// Web Crypto only, so this runs in middleware (Edge) and route handlers (Node).

export type TokenScope = "card-session" | "vcard" | "contact";

export type TokenPayload = {
  scope: TokenScope;
  iat: number; // issued at, ms since epoch
  exp: number; // expires at, ms since epoch
  ver: number; // CARD_AUTH_VERSION when signed
  jti: string; // random id, so a token can be made single-use
};

const MIN_SECRET_LENGTH = 32;
const MAX_TOKEN_LENGTH = 1024;
const encoder = new TextEncoder();

let cachedKey: { secret: string; key: Promise<CryptoKey> } | null = null;

/** No secret (or a short one) means no tokens at all: fail closed. */
function signingKey(): Promise<CryptoKey> | null {
  const secret = process.env.CARD_TOKEN_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) return null;
  if (cachedKey?.secret !== secret) {
    cachedKey = {
      secret,
      key: crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
      ),
    };
  }
  return cachedKey.key;
}

/** True when CARD_TOKEN_SECRET is long enough to sign with. */
export function signingConfigured(): boolean {
  return (process.env.CARD_TOKEN_SECRET ?? "").length >= MIN_SECRET_LENGTH;
}

function authVersion(): number {
  const v = Number(process.env.CARD_AUTH_VERSION || "1");
  return Number.isFinite(v) ? v : 1;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  let b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  if (b64.length % 4) b64 += "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** Sign a token for `scope` that lives `ttlSeconds`. Null when no secret is configured. */
export async function signToken(scope: TokenScope, ttlSeconds: number): Promise<string | null> {
  const key = signingKey();
  if (!key) return null;
  const now = Date.now();
  const payload: TokenPayload = {
    scope,
    iat: now,
    exp: now + ttlSeconds * 1000,
    ver: authVersion(),
    jti: randomId(),
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key, encoder.encode(body)));
  return `${body}.${toBase64Url(sig)}`;
}

/**
 * Check a token for `scope`. Returns its payload, or null if it's forged,
 * expired, revoked by a CARD_AUTH_VERSION bump, or minted for another scope.
 */
export async function verifyToken(
  token: string | null | undefined,
  scope: TokenScope,
): Promise<TokenPayload | null> {
  try {
    const key = signingKey();
    if (!key || !token || token.length > MAX_TOKEN_LENGTH) return null;
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [body, sig] = parts;

    // crypto.subtle.verify compares signatures in constant time.
    const valid = await crypto.subtle.verify("HMAC", await key, fromBase64Url(sig), encoder.encode(body));
    if (!valid) return null;

    const p = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Partial<TokenPayload>;
    if (p.scope !== scope) return null;
    if (typeof p.exp !== "number" || Date.now() >= p.exp) return null;
    if (typeof p.iat !== "number" || typeof p.jti !== "string" || !p.jti) return null;
    if (p.ver !== authVersion()) return null;
    return p as TokenPayload;
  } catch {
    return null;
  }
}
