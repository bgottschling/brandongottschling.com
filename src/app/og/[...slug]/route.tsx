import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getAllContent } from "@/lib/content";

// Share images are rendered at build time, one per known page, and served as
// static files. Unknown paths 404, so nobody can put their own words on a card
// with this site's name and logo, and visitors can't trigger renders.
export const dynamic = "force-static";
export const dynamicParams = false;

/** Pages that aren't content entries. The key is the URL: /og/<key>. */
const PAGE_TITLES: Record<string, string> = {
  home: "Brandon Gottschling",
  about: "About Brandon Gottschling",
  blog: "Blog",
  projects: "Projects",
  research: "Research",
};

async function shareTitles(): Promise<Map<string, string>> {
  const titles = new Map(Object.entries(PAGE_TITLES));
  for (const entry of await getAllContent()) {
    if (!entry.draft) titles.set(entry.slug, entry.title);
  }
  return titles;
}

export async function generateStaticParams() {
  return [...(await shareTitles()).keys()].map((key) => ({ slug: key.split("/") }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const title = (await shareTitles()).get(slug.join("/"));
  if (!title) return new Response("Not found", { status: 404 });

  // Use the TRANSPARENT master so there's no visible box
  const flame = await readFile(path.join(process.cwd(), "public", "flame-transparent-4k-4096.png"));
  const flameSrc = `data:image/png;base64,${flame.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          background: "#111111",
          color: "#fff",
          padding: 64,
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 60,
          fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 880 }}>
          <div style={{ fontWeight: 800 }}>{title.slice(0, 120)}</div>
          <div style={{ fontSize: 28, opacity: 0.9 }}>
            Projects · Research · Writing · Ideas
          </div>
        </div>

        {/* Right-side brand mark (bigger) */}
        <div
          style={{
            width: 450,
            height: 450,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 24
          }}
        >
          <img
            alt=""
            src={flameSrc}
            width={666}
            height={666}
            style={{ objectFit: "contain" }}
          />
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
