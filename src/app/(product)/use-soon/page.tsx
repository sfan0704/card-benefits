import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Use Soon" };

export default function UseSoonPage() {
  const { overview, useSoon, asOfLabel } = samplePrivatePortfolio;
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Use Soon · ${asOfLabel}`}
        title="Four things deserve your attention."
        description="Prioritized from benefit deadlines, enrollment, and the card details you confirmed—never from purchase history."
        aside={<StatePill tone="private">Manual-first</StatePill>}
      />

      <section className="metric-strip" aria-label="Portfolio summary">
        <article><span>Needs attention</span><strong>{overview.attentionCount}</strong><small>ordered by urgency</small></article>
        <article><span>Confirmed remaining</span><strong>{overview.confirmedRemainingLabel}</strong><small>face value, not cash earned</small></article>
        <article><span>Usage unknown</span><strong>{overview.unknownUsageCount}</strong><small>kept separate from unused</small></article>
        <article><span>Next deadline</span><strong>{overview.nextDeadlineLabel}</strong><small>enrollment checkpoint</small></article>
      </section>

      <section className="section-stack" aria-labelledby="attention-heading">
        <div className="section-heading">
          <div><p className="eyebrow">Priority queue</p><h2 id="attention-heading">Act with context</h2></div>
          <p>Safety and setup come before ordinary value.</p>
        </div>

        <div className="attention-list">
          {useSoon.map((item, index) => (
            <article className={`attention-card attention-${item.tone}`} key={item.id}>
              <div className="attention-order" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div>
              <div className="attention-copy">
                <div className="attention-meta">
                  <StatePill tone={item.knowledge === "unknown" ? "unknown" : item.tone}>{item.eyebrow}</StatePill>
                  <span>{item.dueLabel}</span>
                </div>
                <h3>{item.title}</h3>
                <p className="card-context">{item.cardName}</p>
                <p>{item.detail}</p>
              </div>
              <div className="attention-action">
                <strong>{item.valueLabel}</strong>
                <Link className="text-link" href={item.href}>{item.actionLabel} <span aria-hidden="true">→</span></Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
