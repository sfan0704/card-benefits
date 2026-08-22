import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { createSupabaseServerClient } from "../../../server/auth/supabase-server-client.ts";
import { addManualCard } from "../../../server/portfolio/actions.ts";
import {
  listCurrentUserCards,
  type ManualCardSummary,
} from "../../../server/portfolio/manual-card-adapter.ts";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "My Cards" };

type CardsSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function formatOpenedOn(openedOn: string | null): string {
  if (openedOn === null) return "Opening date not set";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${openedOn}T00:00:00Z`));
}

function localPreviewCards(): readonly ManualCardSummary[] {
  return samplePrivatePortfolio.cards.map((card, index) => ({
    id: card.id,
    issuerName: card.issuerName,
    productName: card.productName,
    nickname: card.nickname,
    openedOn: null,
    anniversaryMonth: null,
    anniversaryDay: null,
    lifecycleTimezone: "America/New_York",
    nextReviewOn: null,
    lifecycleStatus: "active",
    identificationSource: "manual",
    createdAt: new Date(Date.UTC(2026, 7, index + 1)).toISOString(),
  }));
}

async function loadCards(): Promise<{
  cards: readonly ManualCardSummary[];
  localPreview: boolean;
  unavailable: boolean;
}> {
  if (process.env.APP_ENV === "local") {
    return { cards: localPreviewCards(), localPreview: true, unavailable: false };
  }

  try {
    const client = await createSupabaseServerClient(process.env, false);
    return {
      cards: await listCurrentUserCards(client),
      localPreview: false,
      unavailable: false,
    };
  } catch {
    return { cards: [], localPreview: false, unavailable: true };
  }
}

export default async function CardsPage({ searchParams }: { searchParams: CardsSearchParams }) {
  const [{ cards, localPreview, unavailable }, query] = await Promise.all([loadCards(), searchParams]);
  const error = firstValue(query.error);
  const activeCount = cards.filter(({ lifecycleStatus }) => lifecycleStatus === "active").length;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Private portfolio"
        title="Your cards, without the account numbers."
        description="Add cards manually with product identity and dates only. Connected discovery stays unavailable until a metadata-only provider passes validation."
        aside={<button className="button button-disabled" disabled title="Provider validation is not complete">Connect issuer — unavailable</button>}
      />

      {error === "invalid-card" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the issuer, product, nickname, and opening date. No card was saved.
        </p>
      ) : null}
      {error === "card-unavailable" || unavailable ? (
        <p className="settings-message settings-message-error" role="alert">
          Your private portfolio is temporarily unavailable. No card information was changed.
        </p>
      ) : null}

      <div className="portfolio-toolbar">
        <p>
          <strong>{activeCount} active {activeCount === 1 ? "card" : "cards"}</strong>
          <span> · {cards.length} total</span>
        </p>
        <details className="manual-card-panel">
          <summary className="button button-secondary">Add a card manually</summary>
          <div className="manual-card-popover">
            <p className="eyebrow">Card identity only</p>
            <h2>Add a private card</h2>
            <p>Use the name shown by the issuer. Never enter a card number, security code, expiration date, login, balance, or purchase.</p>
            {localPreview ? (
              <p className="settings-message settings-message-error">
                Local preview uses synthetic cards. Add-card writes are available only in an authenticated hosted environment.
              </p>
            ) : (
              <form action={addManualCard} className="manual-card-form">
                <label>
                  Issuer
                  <input autoComplete="organization" maxLength={100} name="issuerName" placeholder="Example: Chase" required />
                </label>
                <label>
                  Card product
                  <input autoComplete="off" maxLength={160} name="productName" placeholder="Example: Sapphire Preferred" required />
                </label>
                <label>
                  Nickname <span>Optional</span>
                  <input autoComplete="off" maxLength={80} name="nickname" placeholder="Example: Travel card" />
                </label>
                <label>
                  Opened on <span>Optional</span>
                  <input max={new Date().toISOString().slice(0, 10)} name="openedOn" type="date" />
                </label>
                <button className="button button-primary" type="submit">Save private card</button>
              </form>
            )}
          </div>
        </details>
      </div>

      {cards.length === 0 && !unavailable ? (
        <section className="empty-state">
          <p className="eyebrow">Manual-first portfolio</p>
          <h2>No cards saved yet.</h2>
          <p>Add the issuer and product name to start. Catalog matching and benefit setup can happen later.</p>
        </section>
      ) : (
        <section className="card-grid" aria-label="Cards in your portfolio">
          {cards.map((card, index) => (
            <article className={`portfolio-card card-accent-${(index % 3) + 1}`} key={card.id}>
              <div className="card-topline">
                <span>{card.issuerName}</span>
                <StatePill tone={card.lifecycleStatus === "active" ? "private" : "review"}>
                  {card.lifecycleStatus}
                </StatePill>
              </div>
              <h2>{card.productName}</h2>
              <p className="muted">{card.nickname ?? "No nickname"}</p>
              <dl className="card-stat-grid">
                <div><dt>Opened</dt><dd>{formatOpenedOn(card.openedOn)}</dd></div>
                <div><dt>Added by</dt><dd>{card.identificationSource === "manual" ? "You" : "Confirmed connection"}</dd></div>
              </dl>
              <div className="card-footer">
                <div><strong>Benefits setup next</strong><span>Catalog match not assumed</span></div>
                <Link href={`/cards/${card.id}`} aria-label={`View ${card.productName}`}>View <span aria-hidden="true">→</span></Link>
              </div>
            </article>
          ))}
        </section>
      )}

      <aside className="boundary-banner">
        <div className="boundary-icon" aria-hidden="true">i</div>
        <div><strong>What the portfolio stores</strong><p>Issuer and product identity, your optional nickname, opening date, lifecycle state, and later manual benefit state. Never a card number, security code, issuer password, balance, or purchase history.</p></div>
      </aside>
    </div>
  );
}
