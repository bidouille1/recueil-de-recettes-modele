import { redirect } from "next/navigation";
import { isAdmin } from "~/server/auth";
import { SiteHeader } from "~/components/site-header";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) {
    redirect("/admin/signin?callbackUrl=/");
  }
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
