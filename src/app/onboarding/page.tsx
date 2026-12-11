import { redirect } from "next/navigation";
import BoardOnboarding from "@/components/BoardOnboarding";
import { isModelKeyConfigured } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { LIVE_SHOPIFY_STORES } from "@/lib/live-discovery";
import { getTasteProfile, listProducts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/onboarding");
  }

  const [profile, catalog] = await Promise.all([
    getTasteProfile(user.id),
    listProducts({ activeOnly: true, usShippingOnly: true }),
  ]);

  const catalogBrands = Array.from(
    new Set([
      ...LIVE_SHOPIFY_STORES.map((s) => s.brand.trim().toUpperCase()),
      ...catalog.products.map((p) => p.brand.trim().toUpperCase()).filter(Boolean),
    ])
  ).sort();

  return (
    <BoardOnboarding
      initialName={user.name}
      initialProfile={profile}
      catalogBrands={catalogBrands}
      visionConfigured={isModelKeyConfigured()}
    />
  );
}
