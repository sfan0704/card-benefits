import Link from "next/link";

import { StatePill } from "./app-shell.tsx";
import { downgradeCardInTracker } from "../server/lifecycle/actions.ts";
import type {
  DowngradeTarget,
  ProductChangeSummary,
} from "../server/lifecycle/product-change-adapter.ts";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

function formatMoney(amount: string, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 })
    .format(Number(amount));
}

export function ProductChangePanel({
  cardId,
  summary,
  targets,
  unavailable,
}: {
  cardId: string;
  summary: ProductChangeSummary | null;
  targets: readonly DowngradeTarget[];
  unavailable: boolean;
}) {
  if (unavailable || summary === null) {
    return (
      <section className="settings-card product-change-panel">
        <p className="eyebrow">Catalog-backed downgrade</p>
        <h2>Downgrade tracking is temporarily unavailable.</h2>
        <p>No card, catalog assignment, benefit period, or lifecycle history was changed.</p>
      </section>
    );
  }

  if (summary.lifecycleStatus === "downgraded") {
    return (
      <section className="settings-card product-change-panel">
        <div className="benefit-heading">
          <div><p className="eyebrow">Catalog-backed downgrade</p><h2>Historical product-change record</h2></div>
          <StatePill tone="review">Tracker only</StatePill>
        </div>
        {summary.change ? (
          <>
            <p>
              Recorded on {formatDate(summary.change.changedOn)}: this tracker linked the historical card to {summary.change.successorIssuerName} {summary.change.successorProductName}.
            </p>
            <Link className="button button-secondary" href={`/cards/${summary.change.successorUserCardId}`}>
              Open active successor card
            </Link>
          </>
        ) : (
          <p>This historical card has no catalog-backed successor link. No relationship is inferred.</p>
        )}
        <small>The record preserved tracker history and did not contact the issuer or submit a product change.</small>
      </section>
    );
  }

  if (summary.lifecycleStatus !== "active") return null;

  return (
    <section className="settings-card product-change-panel">
      <div className="benefit-heading">
        <div><p className="eyebrow">Catalog-backed downgrade</p><h2>Record a completed product change.</h2></div>
        <StatePill tone="private">Tracker only</StatePill>
      </div>
      <p>
        Eligible targets must be reviewed products from the same issuer, use the same currency, and have an equal-or-lower published annual fee. The app cannot request or complete a downgrade with the issuer.
      </p>

      {!summary.safetyReady ? (
        <div className="tracker-closure-panel">
          <h3>Downgrade tracking is locked until the safety review is complete.</h3>
          <p>
            {summary.latestAnnualReviewId === null
              ? "Record an annual-fee review and resolve all four checklist items first."
              : "The latest annual-fee review still has unresolved checklist items."}
          </p>
        </div>
      ) : targets.length === 0 ? (
        <div className="tracker-closure-panel">
          <h3>No catalog-backed downgrade targets are available.</h3>
          <p>The reviewed catalog does not currently contain an eligible same-issuer, same-currency product with an equal-or-lower annual fee. Nothing is guessed.</p>
        </div>
      ) : (
        <form action={downgradeCardInTracker} className="welcome-offer-form">
          <input name="cardId" type="hidden" value={cardId} />
          <div className="welcome-terms-grid">
            <label>
              Reviewed target product
              <select name="targetCardProductId" required>
                <option value="">Choose a product</option>
                {targets.map((target) => (
                  <option key={target.cardProductId} value={target.cardProductId}>
                    {target.productName} · {formatMoney(target.annualFee, target.currency)} · {target.catalogStatus}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Changed on
              <input defaultValue={summary.localToday} max={summary.localToday} min={summary.latestAnnualReviewOn ?? undefined} name="changedOn" required type="date" />
            </label>
            <label>
              Type DOWNGRADE IN TRACKER
              <input autoComplete="off" name="confirmation" pattern="DOWNGRADE IN TRACKER" required />
            </label>
          </div>
          <button className="button button-secondary" type="submit">Record downgrade in tracker</button>
          <small>A new active tracker card will be linked to this historical card. No application, issuer login, payment-card number, purchase, or transaction is requested.</small>
        </form>
      )}
    </section>
  );
}
