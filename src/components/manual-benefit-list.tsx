import {
  reportBenefitUsageTotal,
  updateBenefitAttentionState,
  updateBenefitEnrollment,
} from "../server/benefits/actions.ts";
import type { ManualBenefitPeriodSummary } from "../server/benefits/manual-benefit-adapter.ts";
import { StatePill } from "./app-shell.tsx";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatPeriod(period: ManualBenefitPeriodSummary): string {
  if (period.endsOn === null) return `Since ${formatDate(period.startsOn)}`;
  const lastEligibleDay = new Date(`${period.endsOn}T00:00:00Z`);
  lastEligibleDay.setUTCDate(lastEligibleDay.getUTCDate() - 1);
  return `${formatDate(period.startsOn)} – ${new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(lastEligibleDay)}`;
}

function formatAmount(amount: string, unit: ManualBenefitPeriodSummary["unit"], currency: string | null): string {
  const numericAmount = Number(amount);
  if (unit === "currency" && currency !== null && Number.isFinite(numericAmount)) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  }
  const suffix = unit === "points" ? " points" : unit === "uses" ? " uses" : ` ${currency ?? "currency"}`;
  return `${amount}${suffix}`;
}

function usageLabel(benefit: ManualBenefitPeriodSummary): string {
  if (benefit.usedAmount === null) return "Usage not reported";
  return `${formatAmount(benefit.usedAmount, benefit.unit, benefit.currency)} reported used`;
}

function remainingLabel(benefit: ManualBenefitPeriodSummary): string {
  if (benefit.remainingAmount === null) return "Remaining amount unknown";
  return `${formatAmount(benefit.remainingAmount, benefit.unit, benefit.currency)} remaining`;
}

function usageStateLabel(state: ManualBenefitPeriodSummary["usageState"]): string {
  const labels = {
    unknown: "Unknown",
    unused: "Unused",
    partial: "Partially used",
    used: "Used",
    skipped: "Skipped",
    unavailable: "Unavailable",
  } as const;
  return labels[state];
}

function enrollmentStateLabel(state: ManualBenefitPeriodSummary["enrollmentState"]): string {
  const labels = {
    not_required: "No enrollment required",
    unknown: "Enrollment unknown",
    enrolled: "Enrolled",
    not_enrolled: "Not enrolled",
  } as const;
  return labels[state];
}

function usageProgress(benefit: ManualBenefitPeriodSummary): number | null {
  if (benefit.usedAmount === null) return null;
  const used = Number(benefit.usedAmount);
  const allowance = Number(benefit.allowance);
  if (!Number.isFinite(used) || !Number.isFinite(allowance) || allowance <= 0) return null;
  return Math.min(100, Math.max(0, (used / allowance) * 100));
}

export function ManualBenefitList({
  cardId,
  benefits,
  unavailable,
}: {
  cardId: string;
  benefits: readonly ManualBenefitPeriodSummary[];
  unavailable: boolean;
}) {
  if (unavailable) {
    return (
      <section className="empty-state">
        <p className="eyebrow">Benefits temporarily unavailable</p>
        <h2>Your card is still safe.</h2>
        <p>No usage was changed. Try this card again after the benefit service recovers.</p>
      </section>
    );
  }

  if (benefits.length === 0) {
    return (
      <section className="empty-state">
        <p className="eyebrow">Catalog coverage incomplete</p>
        <h2>No active reviewed benefits are attached yet.</h2>
        <p>The tool will not infer benefits from a product name. Your card remains available in the private portfolio.</p>
      </section>
    );
  }

  return (
    <section className="benefit-grid" aria-label="Active benefits">
      {benefits.map((benefit) => {
        const progress = usageProgress(benefit);
        const stateTone = benefit.usageState === "skipped" || benefit.usageState === "unavailable"
          ? "review"
          : benefit.usedAmount === null ? "unknown" : "private";
        return (
          <article className="benefit-card" key={benefit.periodId}>
            <div className="benefit-heading">
              <div><p className="eyebrow">{formatPeriod(benefit)}</p><h2>{benefit.benefitName}</h2></div>
              <StatePill tone={stateTone}>{usageStateLabel(benefit.usageState)}</StatePill>
            </div>
            <div className={`progress-track${progress === null ? " progress-unknown" : ""}`} aria-label={usageLabel(benefit)}>
              {progress === null ? null : <span style={{ width: `${progress}%` }} />}
            </div>
            <div className="progress-labels"><strong>{usageLabel(benefit)}</strong><span>{remainingLabel(benefit)}</span></div>
            <p>{benefit.instructions}</p>
            {benefit.enrollmentRequired ? (
              <div className="benefit-control-section">
                <div className="benefit-control-heading">
                  <div>
                    <strong>Enrollment</strong>
                    <p>{enrollmentStateLabel(benefit.enrollmentState)}</p>
                  </div>
                  <StatePill tone={benefit.enrollmentState === "enrolled" ? "private" : "review"}>
                    {benefit.enrollmentState === "enrolled" ? "Ready" : "Needs setup"}
                  </StatePill>
                </div>
                <form action={updateBenefitEnrollment} className="benefit-action-form" aria-label={`Update ${benefit.benefitName} enrollment`}>
                  <input name="cardId" type="hidden" value={cardId} />
                  <input name="benefitPeriodId" type="hidden" value={benefit.periodId} />
                  <button className="button button-secondary" name="enrollmentState" type="submit" value="enrolled">Enrolled</button>
                  <button className="button button-secondary" name="enrollmentState" type="submit" value="not_enrolled">Not enrolled</button>
                  <button className="text-button" name="enrollmentState" type="submit" value="unknown">Set unknown</button>
                </form>
                <small>{benefit.enrollmentEventCount} enrollment {benefit.enrollmentEventCount === 1 ? "update" : "updates"} recorded.</small>
              </div>
            ) : null}
            <div className="benefit-footer">
              <span>{formatAmount(benefit.allowance, benefit.unit, benefit.currency)} allowance</span>
              <span>{benefit.eventCount} manual {benefit.eventCount === 1 ? "report" : "reports"}</span>
            </div>
            {benefit.usageState === "skipped" || benefit.usageState === "unavailable" ? (
              <form action={updateBenefitAttentionState} className="benefit-action-form benefit-control-section">
                <input name="cardId" type="hidden" value={cardId} />
                <input name="benefitPeriodId" type="hidden" value={benefit.periodId} />
                <button className="button button-secondary" name="attentionState" type="submit" value="available">
                  Restore active tracking
                </button>
                <small>Restoring does not change any cumulative usage you previously reported.</small>
              </form>
            ) : (
              <>
                <form action={reportBenefitUsageTotal} className="benefit-update-form">
                  <input name="cardId" type="hidden" value={cardId} />
                  <input name="benefitPeriodId" type="hidden" value={benefit.periodId} />
                  <label>
                    Cumulative amount used
                    <input
                      autoComplete="off"
                      defaultValue={benefit.usedAmount ?? ""}
                      inputMode="decimal"
                      maxLength={64}
                      name="reportedTotal"
                      pattern="[0-9]+([.][0-9]+)?"
                      placeholder={benefit.usedAmount === null ? "Enter 0 to confirm unused" : undefined}
                      required
                    />
                  </label>
                  <button className="button button-secondary" type="submit">Save total</button>
                  <small>Report only the cumulative credit, points, or uses. Do not enter purchases or merchants.</small>
                </form>
                <form action={updateBenefitAttentionState} className="benefit-action-form">
                  <input name="cardId" type="hidden" value={cardId} />
                  <input name="benefitPeriodId" type="hidden" value={benefit.periodId} />
                  <button className="text-button" name="attentionState" type="submit" value="unknown">Reset usage to unknown</button>
                  <button className="text-button" name="attentionState" type="submit" value="skipped">Skip this period</button>
                  <button className="text-button" name="attentionState" type="submit" value="unavailable">Mark unavailable</button>
                </form>
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
