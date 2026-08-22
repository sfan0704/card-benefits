import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { requestAccountDeletion } from "../../../server/account/actions.ts";

export const metadata = { title: "Settings" };

const boundaries = [
  ["Card identity", "Product name, your nickname, opening date, and lifecycle status", "Allowed"],
  ["Benefit tracking", "Manual totals, enrollment, reminders, and review notes", "Allowed"],
  ["Provider access", "Disabled until metadata-only validation is complete", "Gated"],
  ["Purchase history", "Individual purchases, merchants, statements, and balances", "Never stored"],
] as const;

interface SettingsPageProps {
  searchParams: Promise<{ deletion?: string; error?: string }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams;
  const hosted = process.env.APP_ENV !== "local";
  const deletionRequested = params.deletion === "requested";
  const deletionError = params.error === "deletion-request";
  const confirmationError = params.error === "deletion-confirmation";

  return (
    <div className="page-stack">
      <PageHeader eyebrow="Privacy & account" title="Know what this tool knows." description="Your account is private to you. There are no household workspaces, shared portfolios, or delegated users." aside={<StatePill tone="private">Private account</StatePill>} />
      <section className="settings-grid">
        <article className="settings-card"><p className="eyebrow">Data boundary</p><h2>Stored by design</h2><div className="boundary-table">{boundaries.map(([name, detail, state]) => <div key={name}><div><strong>{name}</strong><p>{detail}</p></div><StatePill tone={state === "Never stored" ? "unknown" : "private"}>{state}</StatePill></div>)}</div></article>
        <article className="settings-card"><p className="eyebrow">Connection status</p><h2>Manual-first mode</h2><p>Issuer connection controls remain unavailable. You can use the complete manual portfolio without granting a financial-data provider access.</p><div className="account-action-stack"><button className="button button-disabled" disabled>Connect issuer — unavailable</button><Link className="text-link" href="/privacy">Read the connected-data and deletion boundaries</Link></div></article>
        <article className="settings-card"><p className="eyebrow">Private-beta support</p><h2>Report a problem safely</h2><p>Use the private channel supplied by the person who invited you. Include the page and a sanitized error message only. Never send a card number, statement, financial screenshot, issuer login, transaction, or balance.</p><p>For incorrect catalog data, send the public product name, the field that looks wrong, and an issuer-controlled public source URL when available.</p></article>
        <article className="settings-card account-control">
          <p className="eyebrow">Account control</p>
          <h2>Export and deletion</h2>
          <p>Download the data you maintain here at any time. During the private beta, deletion is completed by an operator who verifies the request, revokes every Supabase session, and removes your tenant data.</p>
          {deletionRequested ? <p className="settings-message settings-message-success">Deletion request received. Your account remains available until the operator completes the verified request.</p> : null}
          {deletionError ? <p className="settings-message settings-message-error">The deletion request could not be recorded. Nothing was deleted; please try again.</p> : null}
          {confirmationError ? <p className="settings-message settings-message-error">Type DELETE exactly to confirm the request.</p> : null}
          <div className="account-action-stack">
            {hosted ? <a className="button button-secondary" href="/settings/export">Download JSON export</a> : <button className="button button-disabled" disabled>Export available when hosted</button>}
            {hosted ? (
              <form action={requestAccountDeletion} className="deletion-request-form">
                <label htmlFor="deletion-confirmation">To request deletion, type <strong>DELETE</strong>.</label>
                <input id="deletion-confirmation" name="confirmation" className="account-confirmation" autoComplete="off" required spellCheck={false} />
                <button className="button button-danger" type="submit">Request account deletion</button>
              </form>
            ) : <button className="button button-disabled" disabled>Deletion available when hosted</button>}
          </div>
        </article>
      </section>
    </div>
  );
}
