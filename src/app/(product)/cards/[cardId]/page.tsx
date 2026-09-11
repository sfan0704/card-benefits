import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader, StatePill } from "../../../../components/app-shell.tsx";
import { CatalogMatchPanel } from "../../../../components/catalog-match-panel.tsx";
import { ManualBenefitList } from "../../../../components/manual-benefit-list.tsx";
import { WelcomeOfferPanel } from "../../../../components/welcome-offer-panel.tsx";
import { CardDatePanel } from "../../../../components/card-date-panel.tsx";
import { AnnualReviewPanel } from "../../../../components/annual-review-panel.tsx";
import { LifecycleOutcomePanel } from "../../../../components/lifecycle-outcome-panel.tsx";
import { ProductChangePanel } from "../../../../components/product-change-panel.tsx";
import { createSupabaseServerClient } from "../../../../server/auth/supabase-server-client.ts";
import {
  listCurrentUserCardBenefits,
  type ManualBenefitPeriodSummary,
} from "../../../../server/benefits/manual-benefit-adapter.ts";
import {
  getCurrentUserCard,
  type ManualCardSummary,
} from "../../../../server/portfolio/manual-card-adapter.ts";
import {
  getCurrentUserCardCatalogStatus,
  listSupportedCatalogProducts,
  type CardCatalogStatus,
  type SupportedCatalogProduct,
} from "../../../../server/catalog/catalog-match-adapter.ts";
import {
  getSampleCard,
  type CardViewModel,
} from "../../../../server/view-models/sample-private-portfolio.ts";
import {
  getCurrentUserCardWelcomeOffer,
  type WelcomeOfferSummary,
} from "../../../../server/lifecycle/welcome-offer-adapter.ts";
import {
  getCurrentUserCardAnnualReview,
  type AnnualReviewSummary,
} from "../../../../server/lifecycle/annual-review-adapter.ts";
import {
  getCurrentUserCardLifecycleOutcomes,
  type LifecycleOutcomeSummary,
} from "../../../../server/lifecycle/lifecycle-outcome-adapter.ts";
import {
  getCurrentUserCardProductChange,
  listCurrentUserDowngradeTargets,
  type DowngradeTarget,
  type ProductChangeSummary,
} from "../../../../server/lifecycle/product-change-adapter.ts";

export const metadata = { title: "Card details" };

type DetailSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatOpenedOn(openedOn: string | null): string {
  if (openedOn === null) return "Not set";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${openedOn}T00:00:00Z`));
}

function formatAnniversary(card: ManualCardSummary): string {
  if (card.anniversaryMonth === null || card.anniversaryDay === null) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(2024, card.anniversaryMonth - 1, card.anniversaryDay)));
}

type HostedCardDetail =
  | {
      kind: "found";
      card: ManualCardSummary;
      benefits: readonly ManualBenefitPeriodSummary[];
      benefitsUnavailable: boolean;
      catalogStatus: CardCatalogStatus | null;
      catalogProducts: readonly SupportedCatalogProduct[];
      catalogUnavailable: boolean;
      welcomeOffer: WelcomeOfferSummary | null;
      welcomeOfferUnavailable: boolean;
      annualReview: AnnualReviewSummary | null;
      annualReviewUnavailable: boolean;
      lifecycleOutcomes: LifecycleOutcomeSummary | null;
      lifecycleOutcomesUnavailable: boolean;
      productChange: ProductChangeSummary | null;
      downgradeTargets: readonly DowngradeTarget[];
      productChangeUnavailable: boolean;
    }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function loadHostedCardDetail(cardId: string): Promise<HostedCardDetail> {
  try {
    const client = await createSupabaseServerClient(process.env, false);
    const card = await getCurrentUserCard(client, cardId);
    if (card === null) return { kind: "not_found" };
    const [benefitResult, statusResult, productResult, welcomeOfferResult, annualReviewResult, lifecycleOutcomeResult, productChangeResult, downgradeTargetResult] = await Promise.allSettled([
      listCurrentUserCardBenefits(client, cardId),
      getCurrentUserCardCatalogStatus(client, cardId),
      listSupportedCatalogProducts(client),
      getCurrentUserCardWelcomeOffer(client, cardId),
      getCurrentUserCardAnnualReview(client, cardId),
      getCurrentUserCardLifecycleOutcomes(client, cardId),
      getCurrentUserCardProductChange(client, cardId),
      listCurrentUserDowngradeTargets(client, cardId),
    ]);
    return {
      kind: "found",
      card,
      benefits: benefitResult.status === "fulfilled" ? benefitResult.value : [],
      benefitsUnavailable: benefitResult.status === "rejected",
      catalogStatus: statusResult.status === "fulfilled" ? statusResult.value : null,
      catalogProducts: productResult.status === "fulfilled" ? productResult.value : [],
      catalogUnavailable: statusResult.status === "rejected" || productResult.status === "rejected",
      welcomeOffer: welcomeOfferResult.status === "fulfilled" ? welcomeOfferResult.value : null,
      welcomeOfferUnavailable: welcomeOfferResult.status === "rejected",
      annualReview: annualReviewResult.status === "fulfilled" ? annualReviewResult.value : null,
      annualReviewUnavailable: annualReviewResult.status === "rejected",
      lifecycleOutcomes: lifecycleOutcomeResult.status === "fulfilled" ? lifecycleOutcomeResult.value : null,
      lifecycleOutcomesUnavailable: lifecycleOutcomeResult.status === "rejected",
      productChange: productChangeResult.status === "fulfilled" ? productChangeResult.value : null,
      downgradeTargets: downgradeTargetResult.status === "fulfilled" ? downgradeTargetResult.value : [],
      productChangeUnavailable: productChangeResult.status === "rejected" || downgradeTargetResult.status === "rejected",
    };
  } catch {
    return { kind: "unavailable" };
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
  const usageUpdated = firstValue(query.usage) === "updated";
  const benefitUpdated = firstValue(query.benefit) === "updated";
  const enrollmentUpdated = firstValue(query.enrollment) === "updated";
  const welcomeUpdate = firstValue(query.welcome);
  const datesUpdated = firstValue(query.dates) === "updated";
  const annualReviewRecorded = firstValue(query["annual-review"]) === "recorded";
  const retentionRecorded = firstValue(query.retention) === "recorded";
  const lifecycleClosed = firstValue(query.lifecycle) === "closed";
  const lifecycleDowngraded = firstValue(query.lifecycle) === "downgraded";
  const catalogConfirmed = firstValue(query.catalog) === "confirmed";
  const error = firstValue(query.error);
  const administrativeUpdate = created
    || welcomeUpdate !== undefined
    || datesUpdated
    || annualReviewRecorded
    || retentionRecorded
    || lifecycleClosed
    || lifecycleDowngraded
    || catalogConfirmed
    || (error !== undefined && !error.startsWith("invalid-benefit") && error !== "benefit-unavailable");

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

  const detail = await loadHostedCardDetail(cardId);
  if (detail.kind === "not_found") notFound();
  if (detail.kind === "unavailable") {
    return (
      <div className="page-stack">
        <Link className="back-link" href="/cards">← My cards</Link>
        <section className="empty-state">
          <p className="eyebrow">Card details temporarily unavailable</p>
          <h2>Your private data was not changed.</h2>
          <p>Try again after the portfolio service recovers.</p>
        </section>
      </div>
    );
  }
  const { card, benefits, benefitsUnavailable } = detail;

  return (
    <div className="page-stack">
      <Link className="back-link" href="/cards">← My cards</Link>
      {created ? (
        <p className="settings-message settings-message-success" role="status">
          Your private card was saved. No payment-card credentials were requested.
        </p>
      ) : null}
      {usageUpdated ? (
        <p className="settings-message settings-message-success" role="status">
          Your cumulative benefit usage was saved without storing purchases or transactions.
        </p>
      ) : null}
      {benefitUpdated ? (
        <p className="settings-message settings-message-success" role="status">
          Benefit tracking status was updated. Your append-only manual history was preserved.
        </p>
      ) : null}
      {enrollmentUpdated ? (
        <p className="settings-message settings-message-success" role="status">
          Enrollment status was updated without connecting to or storing issuer credentials.
        </p>
      ) : null}
      {welcomeUpdate === "created" ? (
        <p className="settings-message settings-message-success" role="status">
          Welcome-offer terms were saved. No purchases or transactions were collected.
        </p>
      ) : null}
      {welcomeUpdate === "updated" ? (
        <p className="settings-message settings-message-success" role="status">
          Welcome-offer status was updated and your append-only manual history was preserved.
        </p>
      ) : null}
      {welcomeUpdate === "terms-corrected" ? (
        <p className="settings-message settings-message-success" role="status">
          Corrected welcome-offer terms were saved without overwriting the prior snapshot.
        </p>
      ) : null}
      {datesUpdated ? (
        <p className="settings-message settings-message-success" role="status">
          Card dates were updated and fixed audit evidence was appended.
        </p>
      ) : null}
      {annualReviewRecorded ? (
        <p className="settings-message settings-message-success" role="status">
          Annual-fee review evidence was saved without importing transactions or choosing an outcome.
        </p>
      ) : null}
      {retentionRecorded ? (
        <p className="settings-message settings-message-success" role="status">
          Retention-offer evidence was saved. No issuer action was initiated.
        </p>
      ) : null}
      {lifecycleClosed ? (
        <p className="settings-message settings-message-success" role="status">
          The card was marked closed in this tracker. Historical evidence was preserved; the issuer was not contacted.
        </p>
      ) : null}
      {lifecycleDowngraded ? (
        <p className="settings-message settings-message-success" role="status">
          The downgrade was recorded in this tracker. The historical card and new active successor are linked; the issuer was not contacted.
        </p>
      ) : null}
      {catalogConfirmed ? (
        <p className="settings-message settings-message-success" role="status">
          Product confirmed. Current reviewed benefit periods were generated without importing transactions.
        </p>
      ) : null}
      {error === "invalid-benefit-total" ? (
        <p className="settings-message settings-message-error" role="alert">
          Enter a cumulative amount from zero through the benefit allowance. No usage was saved.
        </p>
      ) : null}
      {error === "invalid-benefit-state" ? (
        <p className="settings-message settings-message-error" role="alert">
          Choose one of the listed benefit states. No benefit history was changed.
        </p>
      ) : null}
      {error === "benefit-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Benefit usage is temporarily unavailable or this period is no longer active. No usage was changed.
        </p>
      ) : null}
      {error === "invalid-welcome-offer" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the offer dates, positive target and reward, unit, and timezone. No offer terms were changed.
        </p>
      ) : null}
      {error === "invalid-welcome-total" ? (
        <p className="settings-message settings-message-error" role="alert">
          Enter a cumulative qualifying amount of zero or more. No progress was changed.
        </p>
      ) : null}
      {error === "invalid-welcome-state" ? (
        <p className="settings-message settings-message-error" role="alert">
          Choose one of the listed welcome-offer states. No history was changed.
        </p>
      ) : null}
      {error === "welcome-offer-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Welcome-offer tracking is unavailable or the card is not eligible. No data was changed.
        </p>
      ) : null}
      {error === "invalid-card-dates" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the opening date, anniversary rule, custom month and day, and timezone. No dates were changed.
        </p>
      ) : null}
      {error === "card-dates-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Card date correction is temporarily unavailable. No private data was changed.
        </p>
      ) : null}
      {error === "invalid-annual-review" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the review date, non-negative values, checklist, and optional note. No review was saved.
        </p>
      ) : null}
      {error === "annual-review-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Annual-fee review evidence is unavailable or the catalog match is not ready. No history was changed.
        </p>
      ) : null}
      {error === "invalid-retention-offer" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the offer dates, non-negative estimated value, and short summary. No retention evidence was saved.
        </p>
      ) : null}
      {error === "lifecycle-outcome-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Lifecycle evidence is unavailable or this card cannot accept the update. No history was changed.
        </p>
      ) : null}
      {error === "invalid-tracker-closure" ? (
        <p className="settings-message settings-message-error" role="alert">
          Check the closure date and type CLOSE IN TRACKER exactly. The card remains active here.
        </p>
      ) : null}
      {error === "tracker-closure-blocked" ? (
        <p className="settings-message settings-message-error" role="alert">
          Tracker closure is unavailable or the latest safety checklist is incomplete. The card remains active here.
        </p>
      ) : null}
      {error === "invalid-tracker-downgrade" ? (
        <p className="settings-message settings-message-error" role="alert">
          Choose a reviewed target, check the effective date, and type DOWNGRADE IN TRACKER exactly. No card history was changed.
        </p>
      ) : null}
      {error === "tracker-downgrade-blocked" ? (
        <p className="settings-message settings-message-error" role="alert">
          Downgrade tracking is unavailable, the safety review is incomplete, or the catalog target is not eligible. No card history was changed.
        </p>
      ) : null}
      {error === "invalid-catalog-match" ? (
        <p className="settings-message settings-message-error" role="alert">
          Choose a valid supported product. No catalog match was saved.
        </p>
      ) : null}
      {error === "catalog-match-unavailable" ? (
        <p className="settings-message settings-message-error" role="alert">
          Catalog confirmation is unavailable or the card is not eligible. No match or benefit period was changed.
        </p>
      ) : null}
      <PageHeader
        eyebrow={card.issuerName}
        title={card.productName}
        description="Benefit terms come from the reviewed catalog. Usage is based only on cumulative totals you report, never on imported purchases."
        aside={<StatePill tone={card.lifecycleStatus === "active" ? "private" : "review"}>{card.lifecycleStatus}</StatePill>}
      />

      {card.lifecycleStatus === "active" ? (
        <ManualBenefitList asOf={utcToday()} cardId={card.id} benefits={benefits} unavailable={benefitsUnavailable} />
      ) : null}

      <details className="card-administration" open={administrativeUpdate}>
        <summary>
          <span><strong>Card setup and annual review</strong><small>Dates, product match, welcome offer, fee review, retention, and product changes</small></span>
          <span aria-hidden="true">Open</span>
        </summary>
        <div className="card-administration-content">
          <section className="settings-card">
            <p className="eyebrow">Private card profile</p>
            {card.nickname ? <h2>{card.nickname}</h2> : <p className="unset-value">Nickname not set</p>}
            <div className="boundary-table">
              <div><div><strong>Opening date</strong><p>Used later for welcome-offer and anniversary timing.</p></div><span className={card.openedOn === null ? "unset-value" : "populated-value"}>{formatOpenedOn(card.openedOn)}</span></div>
              <div><div><strong>Anniversary</strong><p>Stored separately when an annual-fee date differs from opening.</p></div><span className={card.anniversaryMonth === null || card.anniversaryDay === null ? "unset-value" : "populated-value"}>{formatAnniversary(card)}</span></div>
              <div><div><strong>Next annual review</strong><p>Calculated in {card.lifecycleTimezone}; no issuer date is inferred.</p></div><span className={card.nextReviewOn === null ? "unset-value" : "populated-value"}>{formatOpenedOn(card.nextReviewOn)}</span></div>
              <div><div><strong>Identification source</strong><p>Connected discovery remains gated by provider validation.</p></div><strong>{card.identificationSource === "manual" ? "Added manually" : "Confirmed connection"}</strong></div>
              <div><div><strong>Catalog-backed periods</strong><p>The application does not infer benefits from a name alone.</p></div><strong>{benefits.length > 0 ? "Available" : "Not confirmed"}</strong></div>
            </div>
            {card.lifecycleStatus === "active" ? <CardDatePanel card={card} /> : (
              <small>Card-date history is preserved. Active tracking controls are hidden for this lifecycle state.</small>
            )}
          </section>

          {card.lifecycleStatus === "active" ? (
            <>
          <CatalogMatchPanel
            cardId={card.id}
            products={detail.catalogProducts}
            status={detail.catalogStatus}
            unavailable={detail.catalogUnavailable}
          />

          <WelcomeOfferPanel
            cardId={card.id}
            openedOn={card.openedOn}
            offer={detail.welcomeOffer}
            unavailable={detail.welcomeOfferUnavailable}
          />

          <AnnualReviewPanel
            cardId={card.id}
            summary={detail.annualReview}
            unavailable={detail.annualReviewUnavailable}
          />
            </>
          ) : null}

          <LifecycleOutcomePanel
            cardId={card.id}
            summary={detail.lifecycleOutcomes}
            unavailable={detail.lifecycleOutcomesUnavailable}
          />

          <ProductChangePanel
            cardId={card.id}
            summary={detail.productChange}
            targets={detail.downgradeTargets}
            unavailable={detail.productChangeUnavailable}
          />
        </div>
      </details>
    </div>
  );
}
