import { safeCardPath } from "@/lib/cardToken";

export const metadata = { robots: { index: false, follow: false } };

// Fixed messages only. The query string picks one; it can't put its own text on the page.
const ERRORS = new Map([
  ["invalid", "That code didn't work."],
  ["locked", "Too many tries. Wait a few minutes and try again."],
  ["unavailable", "The card isn't available right now."],
]);

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS.get(sp.error) : undefined;
  const next = safeCardPath(typeof sp.next === "string" ? sp.next : undefined);

  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="text-xl font-semibold">Enter access code</h1>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <form method="post" action="/api/card-auth" className="mt-4 space-y-3">
        <input type="password" name="pin" required autoComplete="off" className="w-full rounded border p-2" />
        {/* Preserve destination */}
        <input type="hidden" name="next" value={next} />
        <button type="submit" className="w-full rounded bg-black text-white py-2">Unlock</button>
      </form>
    </main>
  );
}
