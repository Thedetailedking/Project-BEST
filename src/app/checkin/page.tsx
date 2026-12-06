import { redirect } from "next/navigation";
import { CheckInView } from "@/components/CheckInView";
import { isAuthenticatedNextjs } from "@/features/auth/authServer";

export default async function CheckInPage() {
  const authenticated = await isAuthenticatedNextjs();
  if (!authenticated) {
    redirect("/sign-in");
  }
  return <CheckInView />;
}
