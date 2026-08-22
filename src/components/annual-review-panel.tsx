import { StatePill } from "./app-shell.tsx";
import { recordAnnualReview } from "../server/lifecycle/actions.ts";
import type {
  AnnualReviewChecklistKey,
  AnnualReviewSummary,
} from "../server/lifecycle/annual-review-adapter.ts";

const WARNING_LABELS: Record<AnnualReviewChecklistKey, string> = {
  points: "Transfer or redeem points before a product change or closure",
  certificates: "Check unused certificates, guest passes, or awards",
  benefits: "Check remaining benefit periods and enrollment-dependent credits",
  subscriptions: "Move subscriptions and autopay before changing this card",
};

function formatMoney(amount: string, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

export function AnnualReviewPanel({
  cardId,
  summary,
  unavailable,
}: {
  cardId: string;
  summary: AnnualReviewSummary | null;
  unavailable: boolean;
}) {
  if (unavailable || summary === null) {
    return (
      <section className="settings-card annual-review-panel">
        <p className="eyebrow">Annual-fee review</p>
        <h2>Review evidence is temporarily unavailable.</h2>
        <p>No review or lifecycle history was changed. Try again after the private review service recovers.</p>
      </section>
    );
  }

  if (!summary.ready || summary.currentCatalog === null) {
    return (
      <section className="settings-card annual-review-panel">
        <p className="eyebrow">Annual-fee review</p>
        <h2>Confirm the exact card product first.</h2>
        <p>A reviewed catalog version is required so the annual fee and catalog face value never come from browser input or a guessed product match.</p>
      </section>
    );
  }

  const catalog = summary.currentCatalog;
  const latest = summary.latestReview;

  return (
    <section className="settings-card annual-review-panel">
      <div className="benefit-heading">
        <div>
          <p className="eyebrow">Annual-fee review</p>
          <h2>Build your evidence, then make your own decision.</h2>
        </div>
        <StatePill tone={catalog.status === "verified" ? "private" : "review"}>
          {catalog.status === "verified" ? "Catalog verified" : "Catalog needs review"}
        </StatePill>
      </div>
      <p>
        The fee and catalog face value come from the confirmed product version. Your estimates are manual,
        cumulative values—not purchases or transactions. This tool does not recommend or initiate an issuer action.
      </p>

      <div className="welcome-offer-facts">
        <div><span>Published annual fee</span><strong>{formatMoney(catalog.annualFee, catalog.currency)}</strong><small>Reviewed catalog</small></div>
        <div><span>Recurring catalog face value</span><strong>{formatMoney(catalog.recurringFaceValue, catalog.currency)}</strong><small>{catalog.knownRecurringItemCount} known currency items</small></div>
        <div><span>Not in recurring face value</span><strong>{catalog.unknownRecurringItemCount + catalog.oneTimeItemCount}</strong><small>{catalog.unknownRecurringItemCount} unknown · {catalog.oneTimeItemCount} one-time</small></div>
      </div>

      {latest ? (
        <div className="annual-review-latest">
          <div className="section-heading">
            <div><p className="eyebrow">Latest evidence · {formatDate(latest.reviewOn)}</p><h2>Recurring value stays separate.</h2></div>
            <p>{summary.reviewCount} append-only {summary.reviewCount === 1 ? "review" : "reviews"}</p>
          </div>
          <div className="annual-review-values">
            <div><span>Expected recurring value</span><strong>{formatMoney(latest.expectedRecurringValue, latest.currency)}</strong><small>Net vs fee: {formatMoney(latest.netExpectedRecurringValue, latest.currency)}</small></div>
            <div><span>Realized recurring value</span><strong>{formatMoney(latest.realizedRecurringValue, latest.currency)}</strong><small>Net vs fee: {formatMoney(latest.netRealizedRecurringValue, latest.currency)}</small></div>
            <div><span>First-year-only value</span><strong>{formatMoney(latest.firstYearOnlyValue, latest.currency)}</strong><small>Excluded from recurring comparison</small></div>
            <div><span>One-time current-year value</span><strong>{formatMoney(latest.oneTimeCurrentYearValue, latest.currency)}</strong><small>Excluded from recurring comparison</small></div>
          </div>
          {latest.unresolvedChecklist.length > 0 ? (
            <aside className="annual-review-warnings" aria-label="Items still to review">
              <strong>Before you act, review:</strong>
              <ul>{latest.unresolvedChecklist.map((key) => <li key={key}>{WARNING_LABELS[key]}</li>)}</ul>
            </aside>
          ) : (
            <p className="settings-message settings-message-success">All four safety checks were marked reviewed in this snapshot.</p>
          )}
          {latest.note ? <p><strong>Your note:</strong> {latest.note}</p> : null}
        </div>
      ) : (
        <div className="boundary-banner">
          <span className="boundary-icon">i</span>
          <div><strong>No annual review recorded yet.</strong><p>Start with your own conservative values. Unknown or unused benefits can be valued at zero.</p></div>
        </div>
      )}

      <details className="welcome-correction-panel">
        <summary>{latest ? "Update annual-fee review" : "Start annual-fee review"}</summary>
        <form action={recordAnnualReview} className="welcome-offer-form">
          <input name="cardId" type="hidden" value={cardId} />
          <div className="welcome-terms-grid">
            <label>
              Review date
              <input defaultValue={latest?.reviewOn ?? summary.localToday} max={summary.localToday} name="reviewOn" required type="date" />
            </label>
            <label>
              Expected recurring value ({catalog.currency})
              <input defaultValue={latest?.expectedRecurringValue ?? "0"} min="0" name="expectedRecurringValue" required step="0.01" type="number" />
            </label>
            <label>
              Realized recurring value ({catalog.currency})
              <input defaultValue={latest?.realizedRecurringValue ?? "0"} min="0" name="realizedRecurringValue" required step="0.01" type="number" />
            </label>
            <label>
              First-year-only value ({catalog.currency})
              <input defaultValue={latest?.firstYearOnlyValue ?? "0"} min="0" name="firstYearOnlyValue" required step="0.01" type="number" />
            </label>
            <label>
              One-time current-year value ({catalog.currency})
              <input defaultValue={latest?.oneTimeCurrentYearValue ?? "0"} min="0" name="oneTimeCurrentYearValue" required step="0.01" type="number" />
            </label>
          </div>
          <fieldset className="annual-review-checklist">
            <legend>Safety checklist</legend>
            <label><input defaultChecked={latest?.pointsReviewed ?? false} name="pointsReviewed" type="checkbox" value="reviewed" /> Points or miles reviewed</label>
            <label><input defaultChecked={latest?.certificatesReviewed ?? false} name="certificatesReviewed" type="checkbox" value="reviewed" /> Certificates and awards reviewed</label>
            <label><input defaultChecked={latest?.benefitsReviewed ?? false} name="benefitsReviewed" type="checkbox" value="reviewed" /> Remaining benefits reviewed</label>
            <label><input defaultChecked={latest?.subscriptionsReviewed ?? false} name="subscriptionsReviewed" type="checkbox" value="reviewed" /> Subscriptions and autopay reviewed</label>
          </fieldset>
          <label className="annual-review-note">
            Optional review note
            <textarea defaultValue={latest?.note ?? ""} maxLength={2000} name="note" rows={4} />
          </label>
          <button className="button button-secondary" type="submit">Save review evidence</button>
          <small>Saving appends evidence only when something changed. It will not contact the issuer or choose an outcome.</small>
        </form>
      </details>
    </section>
  );
}
