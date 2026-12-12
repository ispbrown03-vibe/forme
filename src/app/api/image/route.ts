import { NextResponse } from "next/server";
import { LIVE_SHOPIFY_STORES } from "@/lib/live-discovery";

const ALLOWED_STORE_HOSTS = new Set(
  LIVE_SHOPIFY_STORES.map((s) => {
    try {
      return new URL(s.baseUrl).hostname.toLowerCase();
    } catch {
      return "";
    }
  }).filter(Boolean)
);

function isAllowedImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "cdn.shopify.com" ||
    h.endsWith(".shopify.com") ||
    h.endsWith(".myshopify.com") ||
    h.endsWith(".shopifycdn.com") ||
    h === "cdn.trychannel3.com" ||
    h.endsWith(".trychannel3.com")
  ) {
    return true;
  }
  if (ALLOWED_STORE_HOSTS.has(h) || ALLOWED_STORE_HOSTS.has(`www.${h}`)) {
    return true;
  }
  for (const allowed of ALLOWED_STORE_HOSTS) {
    const bare = allowed.replace(/^www\./, "");
    if (h === bare || h.endsWith(`.${bare}`)) return true;
  }
  return false;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = (searchParams.get("url") || "").trim();
  if (!raw) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (target.protocol !== "https:" || !isAllowedImageHost(target.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  // Request a crisp 900px width on Shopify CDN URLs for fast mobile loading
  if (
    (target.hostname === "cdn.shopify.com" || target.pathname.includes("/cdn/shop/")) &&
    !target.searchParams.has("width")
  ) {
    target.searchParams.set("width", "900");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; DRESSVO/1.0)",
        Accept: "image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!res.ok) {
      return NextResponse.json({ error: "Image fetch failed" }, { status: 502 });
    }

    const contentType = res.headers.get("content-type") || "image/jpeg";
    if (!contentType.toLowerCase().startsWith("image/")) {
      return NextResponse.json({ error: "Not an image" }, { status: 502 });
    }

    const bytes = await res.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image timeout" }, { status: 504 });
  } finally {
    clearTimeout(timer);
  }
}
