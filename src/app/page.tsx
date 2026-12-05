import { redirect } from "next/navigation";
import { DashboardView } from "@/components/DashboardView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function HomePage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <DashboardView />;
}
