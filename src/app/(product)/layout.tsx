import type { ReactNode } from "react";

import { AppShell } from "../../components/app-shell.tsx";
import { requirePrivateSession } from "../../server/auth/require-private-session.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ProductLayout({ children }: Readonly<{ children: ReactNode }>) {
  const identity = await requirePrivateSession();
  const identityLabel = identity.authenticationMethod === "local_synthetic" ? "Local private preview" : "Private account";

  return <AppShell identityLabel={identityLabel}>{children}</AppShell>;
}
