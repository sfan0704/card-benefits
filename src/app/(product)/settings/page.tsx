import { PageHeader, StatePill } from "../../../components/app-shell.tsx";

export const metadata = { title: "Settings" };

const boundaries = [
  ["Card identity", "Product name, your nickname, opening date, and lifecycle status", "Allowed"],
  ["Benefit tracking", "Manual totals, enrollment, reminders, and review notes", "Allowed"],
  ["Provider access", "Disabled until metadata-only validation is complete", "Gated"],
  ["Purchase history", "Individual purchases, merchants, statements, and balances", "Never stored"],
] as const;

export default function SettingsPage() {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Privacy & account" title="Know what this tool knows." description="Your account is private to you. There are no household workspaces, shared portfolios, or delegated users." aside={<StatePill tone="private">Private account</StatePill>} />
      <section className="settings-grid">
        <article className="settings-card"><p className="eyebrow">Data boundary</p><h2>Stored by design</h2><div className="boundary-table">{boundaries.map(([name, detail, state]) => <div key={name}><div><strong>{name}</strong><p>{detail}</p></div><StatePill tone={state === "Never stored" ? "unknown" : "private"}>{state}</StatePill></div>)}</div></article>
        <article className="settings-card"><p className="eyebrow">Connection status</p><h2>Manual-first mode</h2><p>Issuer connection controls remain unavailable. You can use the complete manual portfolio without granting a financial-data provider access.</p><button className="button button-disabled" disabled>Connect issuer — unavailable</button></article>
        <article className="settings-card"><p className="eyebrow">Account control</p><h2>Export and deletion</h2><p>These production actions will require recent authentication and an auditable server workflow. They are not simulated in the local shell.</p><div className="button-row"><button className="button button-disabled" disabled>Export unavailable</button><button className="button button-disabled" disabled>Delete unavailable</button></div></article>
      </section>
    </div>
  );
}
