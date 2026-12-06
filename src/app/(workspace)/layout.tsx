import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <AppShell>{children}</AppShell>;
}
