export const runtime = "nodejs";
// The GET below hands out a fresh token per visit, so it must never be cached at build time.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { z } from "zod";
import { Resend } from "resend";
import { signToken, signingConfigured, verifyToken } from "@/lib/signed-token";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const Body = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  email: z.string().trim().email("Please enter a valid email").max(200),
  message: z.string().trim().min(20, "Message must be at least 20 characters").max(2000),
  website: z.string().max(200).optional(), // honeypot: people never fill it in
  token: z.string().max(1024).optional(),  // from GET /api/contact when the form loads
});

const MAX_BODY_BYTES = 16 * 1024;
const MIN_FILL_MS = 2000;                 // sent faster than this after loading = a script
const TOKEN_TTL_SECONDS = 2 * 60 * 60;    // a form left open longer than this needs a refresh
const PER_IP = { limit: 5, windowSeconds: 60 * 60 };
const ALL = { limit: 50, windowSeconds: 24 * 60 * 60 };

const resendKey = process.env.RESEND_API_KEY;
const TO = process.env.CONTACT_TO;
const FROM = process.env.CONTACT_FROM || "Website <no-reply@brandongottschling.com>";
const ORIGIN_ENV = process.env.NEXT_PUBLIC_SITE_ORIGIN || "";
const EXTRA = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

function normalizeOrigin(o: string) {
  const u = new URL(o);
  const host = u.hostname.replace(/^www\./, "");
  const port = u.port ? `:${u.port}` : "";
  return `${u.protocol}//${host}${port}`;
}

/** The request's own origin, NEXT_PUBLIC_SITE_ORIGIN, any ALLOWED_ORIGINS, and their www/apex twins. */
function allowedOrigins(req: Request): Set<string> {
  const candidates = new Set<string>([new URL(req.url).origin]);
  if (ORIGIN_ENV) candidates.add(ORIGIN_ENV);
  for (const x of EXTRA) candidates.add(x);

  const expanded = new Set<string>();
  for (const c of candidates) {
    try {
      expanded.add(normalizeOrigin(c));
      const u = new URL(c);
      const host = u.hostname;
      if (host.startsWith("www.")) {
        expanded.add(`${u.protocol}//${host.slice(4)}`);
      } else {
        expanded.add(`${u.protocol}//www.${host}`);
      }
    } catch {}
  }
  return expanded;
}

/** Browsers send Origin with every POST, so a request without one didn't come from the form. */
function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return allowedOrigins(req).has(normalizeOrigin(origin));
  } catch {
    return false;
  }
}

function escapeHtml(s: string) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

/** The name goes into the subject line: no line breaks or control characters. */
function oneLine(s: string) {
  return s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The form asks for a token when it loads. Sending needs one that's at least a couple of seconds old. */
export async function GET() {
  const token = await signToken("contact", TOKEN_TTL_SECONDS);
  return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  try {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "That message is too long." }, { status: 413 });
    }
    if (!originAllowed(req)) {
      return NextResponse.json({ error: "Bad origin" }, { status: 403 });
    }

    const json = await req.json().catch(() => ({}));
    const parsed = Body.safeParse(json);
    if (!parsed.success) {
      // Return first zod error for better UX
      const issue = parsed.error.issues[0];
      return NextResponse.json({ error: issue?.message || "Invalid payload" }, { status: 400 });
    }
    const { email, message, website, token } = parsed.data;
    const name = oneLine(parsed.data.name);

    // Honeypot: pretend it worked.
    if (website && website.trim().length > 0) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    if (signingConfigured()) {
      const issued = await verifyToken(token, "contact");
      if (!issued) {
        return NextResponse.json({ error: "This form expired. Refresh the page and try again." }, { status: 400 });
      }
      if (Date.now() - issued.iat < MIN_FILL_MS) {
        return NextResponse.json({ error: "Please wait a moment before sending." }, { status: 429 });
      }
    }

    const underLimit =
      (await rateLimit(`contact:ip:${clientIp(req)}`, PER_IP.limit, PER_IP.windowSeconds)) &&
      (await rateLimit("contact:all", ALL.limit, ALL.windowSeconds));
    if (!underLimit) {
      return NextResponse.json({ error: "Too many messages right now. Please try again later." }, { status: 429 });
    }

    if (!TO) {
      console.error("contact: CONTACT_TO is not set");
      return NextResponse.json({ error: "Server error" }, { status: 500 });
    }

    const text = `New contact from ${name} <${email}>\n\n${message}\n`;
    const html = `
      <div style="font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif;line-height:1.5">
        <p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p>
        <pre style="white-space:pre-wrap">${escapeHtml(message)}</pre>
      </div>`;

    if (!resendKey) {
      console.warn("RESEND_API_KEY missing; skipping send.");
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const resend = new Resend(resendKey);
    await resend.emails.send({
      from: FROM,
      to: [TO],
      replyTo: email,
      subject: `New message from ${name}`,
      text,
      html,
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
