import { redirect } from "next/navigation";
import { ParticipantsDirectoryView } from "@/components/ParticipantsDirectoryView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function ParticipantsPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <ParticipantsDirectoryView />;
}
