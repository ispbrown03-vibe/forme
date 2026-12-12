import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPrice } from "@/lib/fixtures";
import { getProductById } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function LocalRetailerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getProductById(id);
  if (!item) notFound();

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Fixture retailer preview">
        <header className="site-bar" style={{ marginBottom: 12 }}>
          <Link href="/discover" className="wordmark">
            DRESSVO/
          </Link>
          <span className="saved-box">FIXTURE RETAILER STUB</span>
        </header>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> {item.retailer.toUpperCase()}
          </span>
          <span>LOCAL FIXTURE</span>
        </div>
        <div className="window-body" style={{ gap: 12 }}>
          <div className="photo-frame" style={{ minHeight: 340, flex: "0 0 360px" }}>
            <img className="card-image" src={item.imageUrl} alt={item.name} />
          </div>
          <div className="card-meta" style={{ padding: 0 }}>
            <div className="meta-left">
              <p className="brand-name">{item.brand}</p>
              <p className="garment-price">
                {formatPrice(item.priceCents, item.currency)}
              </p>
            </div>
            <div className="meta-right">
              <h1 className="garment-title">{item.name}</h1>
              <span className="section-num">CHECKED {item.priceCheckedAt}</span>
            </div>
          </div>
          <p className="summary-copy">
            Local fixture destination for Loop 01 testing. Live imported catalog rows link directly to their retailer product URLs.
          </p>
          <Link href="/discover" className="dressvo-btn dressvo-btn--solid">
            ← BACK TO DRESSVO DISCOVERY
          </Link>
        </div>
      </section>
    </main>
    </div>
  );
}
