import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CARD_SESSION_COOKIE, signCardToken, verifyCardSession, verifyCardToken } from "@/lib/cardToken";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Contact (Private)",
  robots: { index: false, follow: false },
};

// Longer than the QR code's link, since this page is already behind the
// session cookie. Each link still works only once.
const VCARD_LINK_TTL_SECONDS = 10 * 60;

export default async function ContactCard({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  // Middleware checks this too. Checking here means the page never relies on middleware alone.
  const { t } = await searchParams;
  const session = (await cookies()).get(CARD_SESSION_COOKIE)?.value;
  const allowed = (await verifyCardSession(session)) || (typeof t === "string" && (await verifyCardToken(t)));
  if (!allowed) redirect(`/card/access?next=${encodeURIComponent("/card")}`);

  // The number lives in an environment variable, not in this public repo.
  const phone = process.env.CARD_PHONE?.trim() || null;
  const email = "hello@brandongottschling.com";
  const vcardToken = await signCardToken(VCARD_LINK_TTL_SECONDS);
  const vcfUrl = vcardToken ? `/api/vcard?t=${encodeURIComponent(vcardToken)}` : null;

  return (
    <main className="mx-auto max-w-md p-6 space-y-6">
      <section className="text-center">
        <img src="/images/avatar.jpg" alt="Brandon" className="mx-auto h-24 w-24 rounded-full" />
        <h1 className="mt-4 text-2xl font-semibold">Brandon Gottschling</h1>
        <p className="text-sm text-neutral-500">Technical Marketing • Builder</p>
      </section>
      <div className="grid gap-3">
        {phone && <a className="rounded-2xl border p-3 text-center" href={`tel:${phone}`}>📞 Call</a>}
        {phone && <a className="rounded-2xl border p-3 text-center" href={`sms:${phone}`}>💬 Text</a>}
        <a className="rounded-2xl border p-3 text-center" href={`mailto:${email}`}>✉️ Email</a>
        {vcfUrl && <a className="rounded-2xl border p-3 text-center" href={vcfUrl}>➕ Save Contact (VCF)</a>}
      </div>
      <footer className="text-center text-xs text-neutral-400">Private link. Please don’t share.</footer>
    </main>
  );
}
