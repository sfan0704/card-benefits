import type { ReactNode } from "react";

import { AppShell } from "../../components/app-shell.tsx";
import { signOut } from "../../server/auth/actions.ts";
import { requirePrivateSession } from "../../server/auth/require-private-session.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ProductLayout({ children }: Readonly<{ children: ReactNode }>) {
  const identity = await requirePrivateSession();
  const identityLabel = identity.authenticationMethod === "local_synthetic" ? "Local private preview" : "Private account";
  const identityAction = identity.authenticationMethod === "supabase_auth"
    ? (
        <form action={signOut}>
          <button className="text-button identity-sign-out" type="submit">Sign out</button>
        </form>
      )
    : null;

  return <AppShell identityAction={identityAction} identityLabel={identityLabel}>{children}</AppShell>;
}
