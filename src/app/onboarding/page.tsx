import { redirect } from "next/navigation";
import BoardOnboarding from "@/components/BoardOnboarding";
import { isModelKeyConfigured } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { getTasteProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/onboarding");
  }

  const profile = await getTasteProfile(user.id);
  return (
    <BoardOnboarding
      initialName={user.name}
      initialProfile={profile}
      visionConfigured={isModelKeyConfigured()}
    />
  );
}
