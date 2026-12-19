import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  CARD_SESSION_COOKIE,
  CARD_SESSION_TTL_SECONDS,
  LEGACY_CARD_COOKIE,
  safeCardPath,
  signCardSession,
} from "@/lib/cardToken";
import { atLimit, bump, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Wrong codes allowed before a pause: per visitor, and across everyone at once,
// so spreading guesses over many IPs doesn't get around it.
const IP_FAILURES = { limit: 5, windowSeconds: 15 * 60 };
const ALL_FAILURES = { limit: 30, windowSeconds: 60 * 60 };

function siteOrigin(reqUrl: string) {
  if (process.env.NEXT_PUBLIC_SITE_ORIGIN) return process.env.NEXT_PUBLIC_SITE_ORIGIN;
  return new URL(reqUrl).origin;
}

/** Compare fixed-length digests in constant time, never the raw strings. */
function pinMatches(given: string, expected: string | undefined): boolean {
  if (!expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const pin = String(form?.get("pin") ?? "").slice(0, 256);
  const nextPath = safeCardPath(String(form?.get("next") ?? ""));
  const origin = siteOrigin(req.url);

  const backToAccess = (error: "invalid" | "locked" | "unavailable") => {
    const url = new URL("/card/access", origin);
    url.searchParams.set("error", error);
    url.searchParams.set("next", nextPath);
    return NextResponse.redirect(url, 303);
  };

  const ipKey = `card:pin-fail:${clientIp(req)}`;
  const allKey = "card:pin-fail:all";
  if ((await atLimit(ipKey, IP_FAILURES.limit)) || (await atLimit(allKey, ALL_FAILURES.limit))) {
    return backToAccess("locked");
  }

  if (!pinMatches(pin, process.env.CARD_PIN)) {
    await Promise.all([bump(ipKey, IP_FAILURES.windowSeconds), bump(allKey, ALL_FAILURES.windowSeconds)]);
    return backToAccess("invalid");
  }

  const session = await signCardSession();
  if (!session) {
    console.error("card-auth: CARD_TOKEN_SECRET is missing or shorter than 32 characters");
    return backToAccess("unavailable");
  }

  const res = NextResponse.redirect(new URL(nextPath, origin), 303);
  res.cookies.set(CARD_SESSION_COOKIE, session, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/card",
    maxAge: CARD_SESSION_TTL_SECONDS,
  });
  res.cookies.set(LEGACY_CARD_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
