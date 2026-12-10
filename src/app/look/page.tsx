import { redirect } from "next/navigation";

export default function LookRedirectPage() {
  redirect("/discover?mode=look");
}
