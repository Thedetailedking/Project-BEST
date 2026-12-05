import { redirect } from "next/navigation";
import { AutomationsView } from "@/components/AutomationsView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function AutomationsPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <AutomationsView />;
}
