import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { CARD_SESSION_COOKIE, verifyCardSession, verifyCardToken } from "@/lib/cardToken";

// Only the private card needs middleware. (www -> apex is handled by the
// Vercel domain settings, which redirect before middleware would run.)
export const config = { matcher: ["/card", "/card/:path*", "/api/vcard"] };

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;

  if (pathname === "/card/access") return NextResponse.next();

  // vCard download: a signed link is the only way in.
  if (pathname.startsWith("/api/vcard")) {
    return (await verifyCardToken(searchParams.get("t")))
      ? NextResponse.next()
      : new NextResponse("Unauthorized", { status: 401 });
  }

  // Everything else under /card needs a signed session cookie. /card itself
  // also opens with a valid vCard link token, as it always has.
  if (await verifyCardSession(req.cookies.get(CARD_SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname === "/card" && (await verifyCardToken(searchParams.get("t")))) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/card/access";
  url.search = `?next=${encodeURIComponent(`${pathname}${req.nextUrl.search || ""}`)}`;
  return NextResponse.redirect(url);
}
