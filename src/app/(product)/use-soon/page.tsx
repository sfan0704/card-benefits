import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { BenefitUsageControl } from "../../../components/benefit-usage-control.tsx";
import { createSupabaseServerClient } from "../../../server/auth/supabase-server-client.ts";
import {
  buildUseSoonDashboard,
  listCurrentUserUseSoonBenefits,
  type UseSoonDashboardViewModel,
} from "../../../server/use-soon/use-soon-adapter.ts";
import { samplePrivatePortfolio } from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Use Soon" };

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function LocalUseSoonPreview() {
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

async function loadHostedUseSoon(): Promise<{
  dashboard: UseSoonDashboardViewModel | null;
  unavailable: boolean;
}> {
  try {
    const client = await createSupabaseServerClient(process.env, false);
    const benefits = await listCurrentUserUseSoonBenefits(client);
    return { dashboard: buildUseSoonDashboard(benefits, utcToday()), unavailable: false };
  } catch {
    return { dashboard: null, unavailable: true };
  }
}

function HostedUseSoon({ dashboard, usageUpdated }: { dashboard: UseSoonDashboardViewModel; usageUpdated: boolean }) {
  const itemCountLabel = dashboard.attentionCount === 1 ? "One benefit deserves" : `${dashboard.attentionCount} benefits deserve`;
  const title = dashboard.attentionCount === 0
    ? "You're caught up on active benefits."
    : `${itemCountLabel} your attention.`;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Use Soon · ${formatDate(dashboard.asOf)}`}
        title={title}
        description="Prioritized from your active benefit periods and cumulative manual reports—never from purchase history."
        aside={<StatePill tone="private">Owner-scoped</StatePill>}
      />

      {usageUpdated ? <p className="success-banner" role="status">Benefit usage saved. No purchase or transaction details were collected.</p> : null}

      <section className="metric-strip" aria-label="Benefit attention summary">
        <article><span>Needs attention</span><strong>{dashboard.attentionCount}</strong><small>active owner-scoped benefits</small></article>
        <article><span>Due within 30 days</span><strong>{dashboard.dueSoonCount}</strong><small>based on period deadlines</small></article>
        <article><span>Usage unknown</span><strong>{dashboard.unknownUsageCount}</strong><small>never assumed unused</small></article>
        <article><span>Enrollment setup</span><strong>{dashboard.enrollmentAttentionCount}</strong><small>required enrollment stays visible</small></article>
      </section>

      {dashboard.items.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">No active benefit action</p>
          <h2>Nothing needs attention right now.</h2>
          <p>Add or match cards and benefit periods to build this queue. The tool will not infer benefits from transactions or a card name.</p>
        </section>
      ) : (
        <section className="section-stack" aria-labelledby="attention-heading">
          <div className="section-heading">
            <div><p className="eyebrow">Priority queue</p><h2 id="attention-heading">Act with context</h2></div>
            <p>Enrollment setup comes first, then deadlines and confirmed value; unknown data remains explicit.</p>
          </div>

          <div className="attention-list">
            {dashboard.items.map((item, index) => (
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
                  {item.actionLabel === "Report usage" ? (
                    <BenefitUsageControl
                      allowance={item.allowance}
                      benefitName={item.title}
                      benefitPeriodId={item.id}
                      cardId={item.cardId}
                      currentTotal={item.usedAmount}
                      returnTo="/use-soon"
                    />
                  ) : <Link className="text-link" href={item.href}>{item.actionLabel} <span aria-hidden="true">→</span></Link>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default async function UseSoonPage({ searchParams }: { searchParams: Promise<{ usage?: string | string[] }> }) {
  if (process.env.APP_ENV === "local") return <LocalUseSoonPreview />;

  const [{ dashboard, unavailable }, query] = await Promise.all([loadHostedUseSoon(), searchParams]);
  if (unavailable || dashboard === null) {
    return (
      <div className="page-stack">
        <PageHeader
          eyebrow="Use Soon"
          title="Benefit attention is temporarily unavailable."
          description="Your private cards and manual usage reports were not changed."
          aside={<StatePill tone="review">Try again later</StatePill>}
        />
        <section className="empty-state">
          <p className="eyebrow">Private failure state</p>
          <h2>No portfolio details were disclosed.</h2>
          <p>Return after the benefit service recovers. No transaction or issuer-account data is used by this page.</p>
        </section>
      </div>
    );
  }

  return <HostedUseSoon dashboard={dashboard} usageUpdated={query.usage === "updated"} />;
}
