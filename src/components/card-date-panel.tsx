import { correctCardDates } from "../server/portfolio/actions.ts";
import type { ManualCardSummary } from "../server/portfolio/manual-card-adapter.ts";

const TIMEZONES = [
  ["America/New_York", "Eastern Time"],
  ["America/Chicago", "Central Time"],
  ["America/Denver", "Mountain Time"],
  ["America/Phoenix", "Arizona Time"],
  ["America/Los_Angeles", "Pacific Time"],
  ["America/Anchorage", "Alaska Time"],
  ["Pacific/Honolulu", "Hawaii Time"],
] as const;

export function CardDatePanel({ card }: { card: ManualCardSummary }) {
  const usesOpeningDate = card.openedOn !== null
    && Number(card.openedOn.slice(5, 7)) === card.anniversaryMonth
    && Number(card.openedOn.slice(8, 10)) === card.anniversaryDay;
  const hasCustomAnniversary = card.anniversaryMonth !== null && card.anniversaryDay !== null && !usesOpeningDate;

  return (
    <details className="welcome-correction-panel">
      <summary>{card.openedOn === null ? "Set card dates" : "Correct card dates"}</summary>
      <form action={correctCardDates} className="welcome-offer-form">
        <input name="cardId" type="hidden" value={card.id} />
        <div className="welcome-terms-grid">
          <label>
            Opening date
            <input defaultValue={card.openedOn ?? ""} name="openedOn" type="date" />
            <small>Optional when only the renewal anniversary is known.</small>
          </label>
          <label>
            Anniversary rule
            <select defaultValue={hasCustomAnniversary || card.openedOn === null ? "custom" : "opening_date"} name="anniversaryMode">
              <option disabled={card.openedOn === null} value="opening_date">Same month and day as opening</option>
              <option value="custom">Use custom month and day below</option>
            </select>
          </label>
          <label>
            Lifecycle timezone
            <select defaultValue={card.lifecycleTimezone} name="lifecycleTimezone">
              {TIMEZONES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Custom anniversary month
            <input defaultValue={card.anniversaryMonth ?? ""} inputMode="numeric" max="12" min="1" name="anniversaryMonth" type="number" />
          </label>
          <label>
            Custom anniversary day
            <input defaultValue={card.anniversaryDay ?? ""} inputMode="numeric" max="31" min="1" name="anniversaryDay" type="number" />
          </label>
        </div>
        <button className="button button-secondary" type="submit">Save card dates</button>
        <small>Use the custom month and day for a statement-confirmed renewal even when the opening date is unknown. Corrections preserve fixed audit evidence.</small>
      </form>
    </details>
  );
}
