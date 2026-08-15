import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "My Cards" };

export default function CardsPage() {
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Private portfolio"
        title="Your cards, without the account numbers."
        description="The dependable baseline is manual. Connected discovery stays unavailable until a metadata-only provider passes validation."
        aside={<button className="button button-disabled" disabled title="Provider validation is not complete">Connect issuer — unavailable</button>}
      />

      <div className="portfolio-toolbar">
        <p><strong>3 active cards</strong><span> · last reviewed today</span></p>
        <button className="button button-secondary" type="button">Add a card manually</button>
      </div>

      <section className="card-grid" aria-label="Cards in your portfolio">
        {samplePrivatePortfolio.cards.map((card, index) => (
          <article className={`portfolio-card card-accent-${index + 1}`} key={card.id}>
            <div className="card-topline"><span>{card.issuerName}</span><StatePill tone="private">Active</StatePill></div>
            <h2>{card.productName}</h2>
            <p className="muted">{card.nickname}</p>
            <dl className="card-stat-grid">
              <div><dt>Active benefits</dt><dd>{card.activeBenefitCount}</dd></div>
              <div><dt>Confirmed remaining</dt><dd>{card.confirmedRemainingLabel}</dd></div>
            </dl>
            <div className="card-footer"><div><strong>{card.annualFeeLabel}</strong><span>{card.reviewLabel}</span></div><Link href={`/cards/${card.id}`} aria-label={`View ${card.productName}`}>View <span aria-hidden="true">→</span></Link></div>
          </article>
        ))}
      </section>

      <aside className="boundary-banner">
        <div className="boundary-icon" aria-hidden="true">i</div>
        <div><strong>What the portfolio stores</strong><p>Product identity, your nickname, opening and review dates, and manual benefit state. Never a full card number, security code, issuer password, or purchase history.</p></div>
      </aside>
    </div>
  );
}
