import { redirect } from "next/navigation";
import { SyncLogsView } from "@/components/SyncLogsView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function SyncPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <SyncLogsView />;
}
