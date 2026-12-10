import LookBuilder from "@/components/LookBuilder";
import { isModelKeyConfigured } from "@/lib/ai";
import { isNeonConfigured } from "@/lib/store";

export const dynamic = "force-dynamic";

export default function LookPage() {
  return (
    <LookBuilder
      initialNeonConfigured={isNeonConfigured()}
      initialVisionConfigured={isModelKeyConfigured()}
    />
  );
}
