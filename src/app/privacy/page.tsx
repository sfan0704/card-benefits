import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

const storedData = [
  "Google sign-in data held by Supabase Auth: your email, provider identity, and basic profile metadata. Application tables copy only the verified issuer/subject mapping and private account ID",
  "Card issuer and product labels, an optional nickname, opening or anniversary dates, and tracker status",
  "Manual cumulative benefit and welcome-offer totals, enrollment choices, reminders, review evidence, and lifecycle history",
  "Content-free security and deletion audit events",
];

const excludedData = [
  "Card numbers, masked card digits, security codes, expiration dates, or issuer passwords",
  "Purchases, merchants, receipts, transactions, statements, balances, payments, or budgets",
  "Household workspaces, shared portfolios, or advertising and behavioral-tracking data",
];

export default function PrivacyPage() {
  return (
    <main className="privacy-canvas">
      <article className="privacy-card">
        <header className="privacy-header">
          <Link className="wordmark" href="/sign-in" aria-label="Card Benefits sign in">
            <span className="wordmark-mark" aria-hidden="true">CB</span>
            <span>Card Benefits</span>
          </Link>
          <p className="eyebrow">Private-beta privacy notice</p>
          <h1>Your card benefits, without your financial account history.</h1>
          <p className="page-description">This notice describes the manual-first private beta as it works today. It is written for participants, not as permission to collect more data later.</p>
        </header>

        <section className="privacy-section">
          <h2>What the beta keeps</h2>
          <p>Card Benefits keeps only the information needed to identify your card product and maintain the benefit and lifecycle tracker you control.</p>
          <ul>{storedData.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>

        <section className="privacy-section privacy-section-emphasis">
          <h2>What it does not keep</h2>
          <ul>{excludedData.map((item) => <li key={item}>{item}</li>)}</ul>
          <p>Do not enter any of this information into a nickname, note, or support message.</p>
        </section>

        <section className="privacy-section">
          <h2>Connections are not enabled</h2>
          <p>The private beta does not connect to American Express, Chase, Citi, another issuer, or a financial-data provider. Add cards manually.</p>
          <p>A future connection will require a separate review and your explicit consent. It may identify supported credit-card products only. If transactions, balances, statements, payments, rewards activity, issuer credentials, or masked card digits cannot be excluded, that connection will not be enabled. A manual alternative will remain available.</p>
        </section>

        <section className="privacy-section">
          <h2>Isolation, export, and deletion</h2>
          <p>Every application record is scoped to the signed-in owner. Other participants do not share or administer your portfolio. You can download a JSON export from Settings.</p>
          <p>To delete your account, type <strong>DELETE</strong> in Settings. During the private beta, an operator verifies the request, revokes the account&apos;s Supabase Auth access, deletes its application data, and confirms that another tenant remains unaffected. Primary deletion is targeted within 24 hours. A one-way identity tombstone remains only to stop a stale sign-in token from recreating the deleted account.</p>
          <p>Disaster-recovery copies, if enabled by the hosting plan later, expire under the documented backup schedule and are not an account-undelete feature.</p>
        </section>

        <section className="privacy-section">
          <h2>Support and corrections</h2>
          <p>Use the private support channel supplied by the person who invited you. Never send a statement, financial screenshot, card number, issuer login, transaction, or balance. For a catalog correction, send only the public card product name, the field that looks wrong, and an issuer-controlled public source URL when available.</p>
        </section>

        <footer className="privacy-actions">
          <Link className="button button-primary" href="/sign-in">Return to sign in</Link>
          <span>Effective August 22, 2026 · Manual-first private beta</span>
        </footer>
      </article>
    </main>
  );
}
