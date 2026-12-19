// src/app/(site)/trust/contact/page.tsx
"use client";

import * as React from "react";
import Link from "next/link";
import { z } from "zod";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

const Schema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  message: z.string().min(20).max(2000),
  website: z.string().optional(),      // honeypot
  token: z.string().optional(),        // server-signed when the form loads
});

export default function ContactPage() {
  const [busy, setBusy] = React.useState(false);
  const [ok, setOk] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [token, setToken] = React.useState<string | null>(null);

  // The server signs the time the form loaded, so a script can't just claim it waited.
  React.useEffect(() => {
    let alive = true;
    fetch("/api/contact", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { token?: string | null } | null) => {
        if (alive) setToken(d?.token ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();

      setBusy(true);
      setErr(null);
      setOk(null);

      // 1) Collect + validate (client-side)
      const fd = new FormData(e.currentTarget);
      const payload = {
        name: String(fd.get("name") || ""),
        email: String(fd.get("email") || ""),
        message: String(fd.get("message") || ""),
        website: String(fd.get("website") || ""), // honeypot
        token: token ?? undefined,
      };

      const parsed = Schema.safeParse(payload);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        setErr(first?.message || "Please check your entries and try again.");
        setBusy(false);
        return;
      }

      // 2) POST with a safety timeout
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15000); // 15s

      try {
        const res = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
          signal: controller.signal,
        });

        const data: { ok?: boolean; error?: string } = await res.json().catch(() => ({ ok: false, error: "Unknown error" } as { ok?: boolean; error?: string }));

        if (!res.ok) {
          // Helpful messaging for common cases
          if (res.status === 429) {
            throw new Error(data.error || "Please wait a moment before sending.");
          }
          if (res.status === 403 && (data.error || "").toLowerCase().includes("origin")) {
            throw new Error(
              "Bad origin: please submit from the site’s contact page (don’t post the API URL directly)."
            );
          }
          throw new Error(data.error || "Send failed. Please try again.");
        }

        setOk("Thanks. I’ll get back to you soon.");
        (e.target as HTMLFormElement).reset();
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setErr("The request timed out. Please try again.");
        } else {
          setErr(err instanceof Error ? err.message : "Send failed. Please try again.");
        }
      } finally {
        clearTimeout(t);
        setBusy(false);
      }
}

  return (
    <main className="mx-auto max-w-2xl">
      <Link href="/trust" className="inline-flex items-center gap-1 text-sm text-muted-foreground no-underline hover:text-foreground transition-colors mb-4">
        <ChevronLeft className="h-3.5 w-3.5" />Trust
      </Link>
      <h1 className="text-3xl/tight font-semibold tracking-tight">Contact</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Short intro + what you’re looking for. I’ll reply as soon as possible.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {/* Honeypot */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" />

        <div>
          <label className="block text-sm font-medium">Name</label>
          <input name="name" required className="mt-1 w-full rounded-md border px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm font-medium">Email</label>
          <input name="email" type="email" required className="mt-1 w-full rounded-md border px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm font-medium">Message</label>
          <textarea name="message" required rows={6} className="mt-1 w-full rounded-md border px-3 py-2" />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy} className="h-10 px-4">
            {busy ? "Sending…" : "Send message"}
          </Button>
          {ok && <div className="text-sm text-green-600">{ok}</div>}
          {err && <div className="text-sm text-red-600">{err}</div>}
        </div>
      </form>
    </main>
  );
}
