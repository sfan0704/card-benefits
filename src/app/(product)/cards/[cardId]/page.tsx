import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader, StatePill } from "../../../../components/app-shell.tsx";
import { createSupabaseServerClient } from "../../../../server/auth/supabase-server-client.ts";
import {
  getCurrentUserCard,
  type ManualCardSummary,
} from "../../../../server/portfolio/manual-card-adapter.ts";
import {
  getSampleCard,
  type CardViewModel,
} from "../../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Card details" };

type DetailSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function formatOpenedOn(openedOn: string | null): string {
  if (openedOn === null) return "Not set";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${openedOn}T00:00:00Z`));
}

async function loadHostedCard(cardId: string): Promise<ManualCardSummary | null> {
  try {
    const client = await createSupabaseServerClient(process.env, false);
    return await getCurrentUserCard(client, cardId);
  } catch {
    return null;
  }
}

function SampleBenefits({ card }: { card: CardViewModel }) {
  if (card.benefits.length === 0) {
    return (
      <section className="empty-state">
        <p className="eyebrow">Catalog coverage incomplete</p>
        <h2>No reviewed benefits are attached yet.</h2>
        <p>The tool will not invent benefits for this product. You can still keep the card in your private portfolio.</p>
      </section>
    );
  }

  return (
    <section className="benefit-grid" aria-label="Active benefits">
      {card.benefits.map((benefit) => (
        <article className="benefit-card" key={benefit.id}>
          <div className="benefit-heading"><div><p className="eyebrow">{benefit.cadence}</p><h2>{benefit.name}</h2></div><StatePill tone={benefit.knowledge === "unknown" ? "unknown" : "private"}>{benefit.knowledge === "unknown" ? "Unknown" : "Confirmed"}</StatePill></div>
          <div className={`progress-track${benefit.progressPercent === null ? " progress-unknown" : ""}`} aria-label={benefit.progressLabel}>
            {benefit.progressPercent === null ? null : <span style={{ width: `${benefit.progressPercent}%` }} />}
          </div>
          <div className="progress-labels"><strong>{benefit.progressLabel}</strong><span>{benefit.remainingLabel}</span></div>
          <p>{benefit.instruction}</p>
          <div className="benefit-footer"><span>{benefit.allowanceLabel}</span><button className="text-button" type="button">Update status</button></div>
        </article>
      ))}
    </section>
  );
}

export default async function CardDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ cardId: string }>;
  searchParams: DetailSearchParams;
}) {
  const [{ cardId }, query] = await Promise.all([params, searchParams]);
  const created = firstValue(query.created) === "true";

  if (process.env.APP_ENV === "local") {
    const sampleCard = getSampleCard(cardId);
    if (!sampleCard) notFound();
    return (
      <div className="page-stack">
        <Link className="back-link" href="/cards">← My cards</Link>
        <PageHeader
          eyebrow={`${sampleCard.issuerName} · ${sampleCard.nickname}`}
          title={sampleCard.productName}
          description={`${sampleCard.annualFeeLabel}. ${sampleCard.reviewLabel}. Usage below is based only on your manual reports.`}
          aside={<button className="button button-secondary" type="button">Review card</button>}
        />
        <SampleBenefits card={sampleCard} />
      </div>
    );
  }

  const card = await loadHostedCard(cardId);
  if (!card) notFound();

  return (
    <div className="page-stack">
      <Link className="back-link" href="/cards">← My cards</Link>
      {created ? (
        <p className="settings-message settings-message-success" role="status">
          Your private card was saved. No payment-card credentials were requested.
        </p>
      ) : null}
      <PageHeader
        eyebrow={card.issuerName}
        title={card.productName}
        description="This identity is stored only in your private portfolio. Benefit terms remain unavailable until you confirm a reviewed catalog match."
        aside={<StatePill tone={card.lifecycleStatus === "active" ? "private" : "review"}>{card.lifecycleStatus}</StatePill>}
      />

      <section className="settings-card">
        <p className="eyebrow">Private card profile</p>
        <h2>{card.nickname ?? "No nickname"}</h2>
        <div className="boundary-table">
          <div><div><strong>Opening date</strong><p>Used later for welcome-offer and anniversary timing.</p></div><strong>{formatOpenedOn(card.openedOn)}</strong></div>
          <div><div><strong>Identification source</strong><p>Connected discovery remains gated by provider validation.</p></div><strong>{card.identificationSource === "manual" ? "Added manually" : "Confirmed connection"}</strong></div>
          <div><div><strong>Catalog match</strong><p>The application does not infer benefits from a name alone.</p></div><strong>Not confirmed</strong></div>
        </div>
      </section>

      <section className="empty-state">
        <p className="eyebrow">Benefit setup is next</p>
        <h2>No reviewed benefits are attached yet.</h2>
        <p>Your card is safely preserved. A later slice will let you confirm a catalog product and generate benefit periods without importing transactions.</p>
      </section>
    </div>
  );
}
