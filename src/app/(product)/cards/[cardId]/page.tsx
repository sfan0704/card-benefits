import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader, StatePill } from "../../../../components/app-shell.tsx";
import { getSampleCard } from "../../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Card details" };

export default async function CardDetailPage({ params }: { params: Promise<{ cardId: string }> }) {
  const { cardId } = await params;
  const card = getSampleCard(cardId);
  if (!card) notFound();

  return (
    <div className="page-stack">
      <Link className="back-link" href="/cards">← My cards</Link>
      <PageHeader
        eyebrow={`${card.issuerName} · ${card.nickname}`}
        title={card.productName}
        description={`${card.annualFeeLabel}. ${card.reviewLabel}. Usage below is based only on your manual reports.`}
        aside={<button className="button button-secondary" type="button">Review card</button>}
      />

      {card.benefits.length === 0 ? (
        <section className="empty-state"><p className="eyebrow">Catalog coverage incomplete</p><h2>No reviewed benefits are attached yet.</h2><p>The tool will not invent benefits for this product. You can still keep the card in your private portfolio.</p></section>
      ) : (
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
      )}
    </div>
  );
}
