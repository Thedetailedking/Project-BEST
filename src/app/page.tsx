import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function HomePage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <WorkspaceShell />;
}
