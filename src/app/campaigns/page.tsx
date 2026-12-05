import { redirect } from "next/navigation";
import { CampaignsView } from "@/components/CampaignsView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function CampaignsPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <CampaignsView />;
}
