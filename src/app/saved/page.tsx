import Link from "next/link";
import { redirect } from "next/navigation";
import SavedListClient from "@/components/SavedListClient";
import { getCurrentUser } from "@/lib/auth";
import { listSavedProducts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/saved");
  }

  const items = await listSavedProducts(user.id);

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Saved pieces">
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            DRESSVO/
          </Link>
          <nav className="site-nav">
            <Link href="/discover" className="saved-box">
              ← DISCOVER
            </Link>
            <Link href="/onboarding" className="nav-link">
              BOARD
            </Link>
          </nav>
        </header>

        <SavedListClient initialItems={items} userEmail={user.email} userId={user.id} />
      </main>
    </div>
  );
}
