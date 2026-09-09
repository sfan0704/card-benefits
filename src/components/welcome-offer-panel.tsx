import {
  correctWelcomeOfferTerms,
  createWelcomeOffer,
  reportWelcomeOfferTotal,
  updateWelcomeOfferState,
} from "../server/lifecycle/actions.ts";
import {
  WELCOME_OFFER_TIMEZONES,
  type WelcomeOfferSummary,
} from "../server/lifecycle/welcome-offer-adapter.ts";
import { StatePill } from "./app-shell.tsx";

const TIMEZONE_LABELS: Record<(typeof WELCOME_OFFER_TIMEZONES)[number], string> = {
  "America/New_York": "Eastern Time",
  "America/Chicago": "Central Time",
  "America/Denver": "Mountain Time",
  "America/Phoenix": "Arizona Time",
  "America/Los_Angeles": "Pacific Time",
  "America/Anchorage": "Alaska Time",
  "Pacific/Honolulu": "Hawaii Time",
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}

function formatUsd(value: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatReward(offer: WelcomeOfferSummary): string {
  const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(offer.rewardAmount));
  return `${amount} ${offer.rewardUnit}`;
}

function stateLabel(state: WelcomeOfferSummary["progressState"]): string {
  const labels = {
    not_started: "Not started",
    unknown: "Progress unknown",
    tracking: "Tracking",
    target_reached: "Target reached",
    completed: "Completed",
    expired: "Deadline passed",
    cancelled: "Cancelled",
  } as const;
  return labels[state];
}

function deadlineLabel(offer: WelcomeOfferSummary): string {
  if (offer.daysRemaining < 0) return `${Math.abs(offer.daysRemaining)} days past deadline`;
  if (offer.daysRemaining === 0) return "Deadline is today";
  return `${offer.daysRemaining} days remaining`;
}

function progressPercent(offer: WelcomeOfferSummary): number | null {
  if (offer.reportedTotal === null) return null;
  const total = Number(offer.reportedTotal);
  const target = Number(offer.spendTarget);
  if (!Number.isFinite(total) || !Number.isFinite(target) || target <= 0) return null;
  return Math.min(100, Math.max(0, (total / target) * 100));
}

function OfferTermsFields({ offer, defaultStartsOn }: { offer?: WelcomeOfferSummary; defaultStartsOn: string }) {
  return (
    <div className="welcome-terms-grid">
      <label>
        Offer start date
        <input defaultValue={offer?.startsOn ?? defaultStartsOn} name="startsOn" required type="date" />
      </label>
      <label>
        Deadline
        <input defaultValue={offer?.deadline} name="deadline" required type="date" />
      </label>
      <label>
        Qualifying target (USD)
        <input
          autoComplete="off"
          defaultValue={offer?.spendTarget}
          inputMode="decimal"
          maxLength={64}
          name="spendTarget"
          pattern="[0-9]+([.][0-9]+)?"
          placeholder="4000"
          required
        />
      </label>
      <label>
        Reward amount
        <input
          autoComplete="off"
          defaultValue={offer?.rewardAmount}
          inputMode="decimal"
          maxLength={64}
          name="rewardAmount"
          pattern="[0-9]+([.][0-9]+)?"
          placeholder="80000"
          required
        />
      </label>
      <label>
        Reward unit
        <select defaultValue={offer?.rewardUnit ?? "points"} name="rewardUnit" required>
          <option value="points">Points</option>
          <option value="miles">Miles</option>
          <option value="cash back">Cash back</option>
        </select>
      </label>
      <label>
        Deadline timezone
        <select defaultValue={offer?.timezone ?? "America/New_York"} name="timezone" required>
          {WELCOME_OFFER_TIMEZONES.map((timezone) => (
            <option key={timezone} value={timezone}>{TIMEZONE_LABELS[timezone]}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function CreateOfferForm({ cardId, defaultStartsOn }: { cardId: string; defaultStartsOn: string }) {
  return (
    <form action={createWelcomeOffer} className="welcome-offer-form">
      <input name="cardId" type="hidden" value={cardId} />
      <OfferTermsFields defaultStartsOn={defaultStartsOn} />
      <button className="button button-primary" type="submit">Save welcome offer</button>
      <small>Enter offer terms and one cumulative qualifying amount only. Do not enter purchases, merchants, or transactions.</small>
    </form>
  );
}

export function WelcomeOfferPanel({
  cardId,
  openedOn,
  offer,
  unavailable,
}: {
  cardId: string;
  openedOn: string | null;
  offer: WelcomeOfferSummary | null;
  unavailable: boolean;
}) {
  const defaultStartsOn = openedOn ?? new Date().toISOString().slice(0, 10);
  if (unavailable) {
    return (
      <section className="empty-state">
        <p className="eyebrow">Welcome offer temporarily unavailable</p>
        <h2>Your card data was not changed.</h2>
        <p>Try again after the lifecycle service recovers.</p>
      </section>
    );
  }

  if (offer === null) {
    return (
      <section className="settings-card welcome-offer-panel">
        <p className="eyebrow">First-year value</p>
        <h2>Track a welcome offer</h2>
        <p>Keep the target and deadline beside this card. Progress is manual and cumulative—this tool does not import transactions.</p>
        <CreateOfferForm cardId={cardId} defaultStartsOn={defaultStartsOn} />
      </section>
    );
  }

  const progress = progressPercent(offer);
  const stateTone = offer.progressState === "completed" || offer.progressState === "target_reached"
    ? "private"
    : offer.progressState === "expired" || offer.progressState === "cancelled" ? "review" : "unknown";

  return (
    <section className="settings-card welcome-offer-panel">
      <div className="benefit-heading">
        <div>
          <p className="eyebrow">First-year value · separate from recurring benefits</p>
          <h2>{formatReward(offer)} welcome offer</h2>
        </div>
        <StatePill tone={stateTone}>{stateLabel(offer.progressState)}</StatePill>
      </div>
      <div className={`progress-track${progress === null ? " progress-unknown" : ""}`} aria-label={stateLabel(offer.progressState)}>
        {progress === null ? null : <span style={{ width: `${progress}%` }} />}
      </div>
      <div className="progress-labels">
        <strong>{offer.reportedTotal === null ? "Qualifying progress not reported" : `${formatUsd(offer.reportedTotal)} reported`}</strong>
        <span>{offer.remainingAmount === null ? `${formatUsd(offer.spendTarget)} target` : `${formatUsd(offer.remainingAmount)} remaining`}</span>
      </div>
      <div className="welcome-offer-facts">
        <div><span>Deadline</span><strong>{formatDate(offer.deadline)}</strong><small>{deadlineLabel(offer)}</small></div>
        <div><span>Timezone</span><strong>{TIMEZONE_LABELS[offer.timezone as keyof typeof TIMEZONE_LABELS] ?? offer.timezone}</strong><small>Deadline uses this local date</small></div>
        <div><span>Manual history</span><strong>{offer.progressEventCount} progress updates</strong><small>{offer.termEventCount} term snapshots preserved</small></div>
      </div>

      {offer.progressState !== "cancelled" ? (
        <form action={reportWelcomeOfferTotal} className="benefit-update-form">
          <input name="cardId" type="hidden" value={cardId} />
          <input name="welcomeOfferId" type="hidden" value={offer.offerId} />
          <label>
            Cumulative qualifying amount (USD)
            <input
              autoComplete="off"
              defaultValue={offer.reportedTotal ?? ""}
              inputMode="decimal"
              maxLength={64}
              name="reportedTotal"
              pattern="[0-9]+([.][0-9]+)?"
              placeholder="Enter 0 to confirm no progress"
              required
            />
          </label>
          <button className="button button-secondary" type="submit">Save total</button>
          <small>Report one cumulative amount. Purchases, merchants, and transaction history are never collected.</small>
        </form>
      ) : null}

      <form action={updateWelcomeOfferState} className="benefit-action-form benefit-control-section">
        <input name="cardId" type="hidden" value={cardId} />
        <input name="welcomeOfferId" type="hidden" value={offer.offerId} />
        {offer.progressState === "completed" || offer.progressState === "cancelled" ? (
          <button className="button button-secondary" name="welcomeState" type="submit" value="reopened">Reopen tracking</button>
        ) : (
          <button className="button button-secondary" name="welcomeState" type="submit" value="completed">Mark completed</button>
        )}
        <button className="text-button" name="welcomeState" type="submit" value="unknown">Reset progress to unknown</button>
        {offer.progressState !== "cancelled" ? (
          <button className="text-button" name="welcomeState" type="submit" value="cancelled">Cancel this offer</button>
        ) : null}
        <small>Completion and cancellation are your manual records. The tool does not make an issuer request or financial decision.</small>
      </form>

      <details className="welcome-correction-panel">
        <summary>Correct offer terms</summary>
        <form action={correctWelcomeOfferTerms} className="welcome-offer-form">
          <input name="cardId" type="hidden" value={cardId} />
          <input name="welcomeOfferId" type="hidden" value={offer.offerId} />
          <OfferTermsFields defaultStartsOn={defaultStartsOn} offer={offer} />
          <button className="button button-secondary" type="submit">Save corrected terms</button>
          <small>The prior term snapshot remains in your private audit history.</small>
        </form>
      </details>

      {offer.progressState === "cancelled" ? (
        <details className="welcome-correction-panel">
          <summary>Add a replacement offer</summary>
          <CreateOfferForm cardId={cardId} defaultStartsOn={defaultStartsOn} />
        </details>
      ) : null}
    </section>
  );
}
