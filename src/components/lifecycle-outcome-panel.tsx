import { StatePill } from "./app-shell.tsx";
import {
  closeCardInTracker,
  recordRetentionOffer,
} from "../server/lifecycle/actions.ts";
import type {
  LifecycleOutcomeSummary,
} from "../server/lifecycle/lifecycle-outcome-adapter.ts";
import type { AnnualReviewChecklistKey } from "../server/lifecycle/annual-review-adapter.ts";

const WARNING_LABELS: Record<AnnualReviewChecklistKey, string> = {
  points: "points or miles",
  certificates: "certificates or awards",
  benefits: "remaining benefits",
  subscriptions: "subscriptions or autopay",
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

function formatMoney(amount: string, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 })
    .format(Number(amount));
}

function RetentionEvidence({ summary }: { summary: LifecycleOutcomeSummary }) {
  const offer = summary.latestRetentionOffer;
  if (offer === null) return <p>No retention offer recorded.</p>;
  return (
    <div className="annual-review-latest">
      <div className="benefit-heading">
        <div><p className="eyebrow">Latest retention evidence · {formatDate(offer.offeredOn)}</p><h3>{formatMoney(offer.estimatedValue, offer.currency)} estimated value</h3></div>
        <StatePill tone="private">{summary.retentionOfferCount} {summary.retentionOfferCount === 1 ? "snapshot" : "snapshots"}</StatePill>
      </div>
      <p>{offer.offerSummary}</p>
      <small>{offer.expiresOn ? `Reported expiry: ${formatDate(offer.expiresOn)}` : "No expiry reported"}. Currency came from the confirmed catalog version.</small>
    </div>
  );
}

export function LifecycleOutcomePanel({
  cardId,
  summary,
  unavailable,
}: {
  cardId: string;
  summary: LifecycleOutcomeSummary | null;
  unavailable: boolean;
}) {
  if (unavailable || summary === null) {
    return (
      <section className="settings-card lifecycle-outcome-panel">
        <p className="eyebrow">Lifecycle outcomes</p>
        <h2>Lifecycle evidence is temporarily unavailable.</h2>
        <p>No retention or closure history was changed.</p>
      </section>
    );
  }

  if (summary.lifecycleStatus !== "active") {
    return (
      <section className="settings-card lifecycle-outcome-panel">
        <div className="benefit-heading">
          <div><p className="eyebrow">Lifecycle outcomes</p><h2>{summary.lifecycleStatus === "closed" ? "Closed in this tracker" : "Product change recorded"}</h2></div>
          <StatePill tone="review">{summary.lifecycleStatus}</StatePill>
        </div>
        <p>
          {summary.lifecycleStatus === "closed" && summary.closedOn
            ? `Tracker closure date: ${formatDate(summary.closedOn)}. `
            : ""}
          Historical evidence is preserved. This status did not contact the issuer or change the issuer account.
        </p>
        <RetentionEvidence summary={summary} />
        <small>{summary.lifecycleEventCount} append-only lifecycle {summary.lifecycleEventCount === 1 ? "event" : "events"} preserved.</small>
      </section>
    );
  }

  return (
    <section className="settings-card lifecycle-outcome-panel">
      <div className="benefit-heading">
        <div><p className="eyebrow">Lifecycle outcomes</p><h2>Record what happened—never an issuer action.</h2></div>
        <StatePill tone="private">Tracker only</StatePill>
      </div>
      <p>Retention and closure records stay private and append-only. The app cannot accept an offer, redeem rewards, transfer points, or close the issuer account.</p>

      <RetentionEvidence summary={summary} />

      <details className="welcome-correction-panel">
        <summary>{summary.latestRetentionOffer ? "Update retention-offer evidence" : "Record a retention offer"}</summary>
        <form action={recordRetentionOffer} className="welcome-offer-form">
          <input name="cardId" type="hidden" value={cardId} />
          <div className="welcome-terms-grid">
            <label>
              Offered on
              <input defaultValue={summary.latestRetentionOffer?.offeredOn ?? summary.localToday} max={summary.localToday} name="offeredOn" required type="date" />
            </label>
            <label>
              Expires on <span>Optional</span>
              <input defaultValue={summary.latestRetentionOffer?.expiresOn ?? ""} name="expiresOn" type="date" />
            </label>
            <label>
              Estimated offer value
              <input defaultValue={summary.latestRetentionOffer?.estimatedValue ?? "0"} min="0" name="estimatedValue" required step="0.01" type="number" />
            </label>
          </div>
          <label className="annual-review-note">
            Short offer summary
            <textarea defaultValue={summary.latestRetentionOffer?.offerSummary ?? ""} maxLength={1000} name="offerSummary" required rows={3} />
          </label>
          <button className="button button-secondary" type="submit">Save retention evidence</button>
          <small>Enter a summary and estimated value only. Do not enter purchases, transactions, issuer credentials, or payment-card details.</small>
        </form>
      </details>

      <div className="tracker-closure-panel">
        <p className="eyebrow">Close in tracker</p>
        {summary.closureReady ? (
          <>
            <h3>All four annual-review safety checks are resolved.</h3>
            <p>This only stops active tracking here and preserves history. You must handle any issuer closure separately.</p>
            <form action={closeCardInTracker} className="welcome-offer-form">
              <input name="cardId" type="hidden" value={cardId} />
              <div className="welcome-terms-grid">
                <label>
                  Closed on
                  <input defaultValue={summary.localToday} max={summary.localToday} min={summary.latestAnnualReviewOn ?? undefined} name="closedOn" required type="date" />
                </label>
                <label>
                  Type CLOSE IN TRACKER
                  <input autoComplete="off" name="confirmation" pattern="CLOSE IN TRACKER" required />
                </label>
              </div>
              <button className="button button-danger" type="submit">Mark closed in tracker</button>
            </form>
          </>
        ) : (
          <>
            <h3>Closure is locked until the safety review is complete.</h3>
            {summary.latestAnnualReviewId === null ? (
              <p>Record an annual-fee review and resolve all four checklist items first.</p>
            ) : (
              <p>Still unresolved: {summary.unresolvedChecklist.map((key) => WARNING_LABELS[key]).join(", ")}.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
