import { signToken, verifyToken } from "@/lib/signed-token";

/** Set after the PIN is entered: a signed session token that expires on its own. */
export const CARD_SESSION_COOKIE = "card_session";
export const CARD_SESSION_TTL_SECONDS = 2 * 60 * 60;

/** The old unlock cookie held a fixed value anyone could set. Never trusted; cleared on unlock. */
export const LEGACY_CARD_COOKIE = "card_auth_v2";

export const signCardSession = () => signToken("card-session", CARD_SESSION_TTL_SECONDS);
export const verifyCardSession = (t: string | null | undefined) => verifyToken(t, "card-session");

/** vCard download links (the QR code and the card page). /api/vcard makes each one single-use. */
export const signCardToken = (ttlSeconds: number) => signToken("vcard", ttlSeconds);
export const verifyCardToken = (t: string | null | undefined) => verifyToken(t, "vcard");

/** Where to send someone after they unlock: only ever somewhere inside /card. */
export function safeCardPath(raw: string | null | undefined): string {
  if (!raw) return "/card";
  try {
    const u = new URL(raw, "https://card.invalid");
    const path = u.pathname + u.search;
    if (path.startsWith("/card/access")) return "/card";
    return path === "/card" || path.startsWith("/card/") || path.startsWith("/card?") ? path : "/card";
  } catch {
    return "/card";
  }
}
