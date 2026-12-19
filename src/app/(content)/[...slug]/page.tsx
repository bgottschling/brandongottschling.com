// src/app/(content)/[...slug]/page.tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAllContent, getBySlug, type ContentMeta } from "@/lib/content";
import { MDXRemote } from "next-mdx-remote/rsc";
import { mdxRemoteOptions } from "@/lib/mdx";
import { mdxComponents } from "@/components/mdx-components";
import { articleJsonLd, creativeWorkJsonLd, jsonLdHtml, makeUrl } from "@/lib/jsonld";

export const runtime = "nodejs";
export const dynamic = "force-static";
export const revalidate = false;
// Only slugs built from content exist. Anything else (scanners asking for
// /wp-login.php and the like) is a plain 404 that never reaches the file loader.
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ slug: string[] }[]> {
  const all = (await getAllContent()) as ContentMeta[];
  return all.map((p) => ({ slug: p.slug.split("/") }));
}

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string[] }> }
): Promise<Metadata> {
  const { slug } = await params;
  const joined = slug.join("/");
  const entry = await getBySlug(joined).catch(() => null);
  if (!entry || entry.meta.draft) return {};
  const ogImage = `/og/${slug.map(encodeURIComponent).join("/")}`;
  return {
    title: entry.meta.title ?? "Untitled",
    description: entry.meta.summary ?? undefined,
    keywords: entry.meta.tags ?? undefined,
    alternates: { canonical: `/${joined}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: entry.meta.title,
      description: entry.meta.summary ?? undefined,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: entry.meta.title,
      description: entry.meta.summary ?? undefined,
      images: [ogImage],
    },
  };
}

export default async function ContentPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const joined = slug.join("/");
  const entry = await getBySlug(joined).catch(() => null);
  if (!entry || entry.meta.draft) notFound();

  const { meta, source } = entry;
  const origin = process.env.NEXT_PUBLIC_SITE_ORIGIN || "https://brandongottschling.com";
  const url = makeUrl(origin, joined);

  // Decide schema type based on collection or path
  const isBlog = meta.collection === "blog" || joined.startsWith("blog/");
  const jsonLd = isBlog ? articleJsonLd(meta, url) : creativeWorkJsonLd(meta, url);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 md:py-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }}
      />
      <article className="prose prose-neutral dark:prose-invert">
        <h1>{meta.title}</h1>
        {meta.summary && <p className="lead">{meta.summary}</p>}
        <MDXRemote
          source={source}
          options={mdxRemoteOptions}
          components={mdxComponents as unknown as Record<string, React.ComponentType>}
        />
      </article>
    </main>
  );
}
