import { redirect } from "next/navigation";
import { EmailFoundationView } from "@/components/EmailFoundationView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function EmailPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <EmailFoundationView />;
}
