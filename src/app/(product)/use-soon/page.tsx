import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { BenefitUsageControl } from "../../../components/benefit-usage-control.tsx";
import { UsageProvenancePill } from "../../../components/usage-provenance-pill.tsx";
import { reportBenefitUsageTotal } from "../../../server/benefits/actions.ts";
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

function formatUsd(value: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function LocalUseSoonPreview() {
  const { overview, useSoon, asOfLabel } = samplePrivatePortfolio;
  return (
    <div className="page-stack use-soon-page">
      <PageHeader
        eyebrow={`Use Soon · ${asOfLabel}`}
        title="Four things deserve your attention."
        description="Prioritized from benefit deadlines, enrollment, and the card details you confirmed—never from purchase history."
        aside={<StatePill tone="private">Manual-first</StatePill>}
      />

      <section className="use-soon-summary" aria-label="Portfolio benefit value">
        <div><span>Unclaimed benefit value</span><strong>{overview.confirmedRemainingLabel}</strong><small>confirmed face value, not cash earned</small></div>
        <p><strong>Nearest deadline</strong><span>{overview.nextDeadlineLabel}</span></p>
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
    <div className="page-stack use-soon-page">
      <PageHeader
        eyebrow={`Use Soon · ${formatDate(dashboard.asOf)}`}
        title={title}
        description="Prioritized from your active benefit periods and cumulative manual reports—never from purchase history."
        aside={<StatePill tone="private">Owner-scoped</StatePill>}
      />

      {usageUpdated ? <p className="success-banner" role="status">Benefit usage saved. No purchase or transaction details were collected.</p> : null}

      <section className="use-soon-summary" aria-label="Portfolio benefit value">
        <div>
          <span>Unclaimed benefit value</span>
          <strong>Up to {formatUsd(dashboard.unclaimedUsdTotal)}</strong>
          <small>USD face value; unknown usage is included at full allowance</small>
        </div>
        <p>
          <strong>Nearest deadline</strong>
          <span>{dashboard.nearestDeadline === null ? "No fixed deadline" : formatDate(dashboard.nearestDeadline)}</span>
        </p>
      </section>

      {dashboard.staleReports.length > 0 ? (
        <section className="stale-report-panel" aria-labelledby="stale-report-heading">
          <div className="section-heading">
            <div><p className="eyebrow">Quick check-in</p><h2 id="stale-report-heading">Are these usage totals still right?</h2></div>
            <p>Old reports still count toward your totals. Reconfirming only updates their date.</p>
          </div>
          <div className="stale-report-list">
            {dashboard.staleReports.map((item) => (
              <article key={item.id}>
                <div><strong>{item.title}</strong><span>{item.cardName}</span>{item.lastReportedAt ? <small>Reported {formatTimestamp(item.lastReportedAt)}</small> : null}{item.usageProvenance ? <UsageProvenancePill provenance={item.usageProvenance} /> : null}</div>
                <form action={reportBenefitUsageTotal}>
                  <input name="cardId" type="hidden" value={item.cardId} />
                  <input name="benefitPeriodId" type="hidden" value={item.id} />
                  <input name="returnTo" type="hidden" value="/use-soon" />
                  <button className="button button-secondary" name="reportedTotal" type="submit" value={item.usedAmount ?? "0"}>Still correct</button>
                </form>
              </article>
            ))}
          </div>
        </section>
      ) : null}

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
      <div className="page-stack use-soon-page">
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
