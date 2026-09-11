import { reportBenefitUsageTotal } from "../server/benefits/actions.ts";

export function BenefitUsageControl({
  allowance,
  benefitName,
  benefitPeriodId,
  cardId,
  currentTotal,
  returnTo,
}: {
  allowance: string;
  benefitName: string;
  benefitPeriodId: string;
  cardId: string;
  currentTotal: string | null;
  returnTo?: "/use-soon";
}) {
  const routingFields = (
    <>
      <input name="cardId" type="hidden" value={cardId} />
      <input name="benefitPeriodId" type="hidden" value={benefitPeriodId} />
      {returnTo ? <input name="returnTo" type="hidden" value={returnTo} /> : null}
    </>
  );

  return (
    <div className="usage-choice" aria-label={`Report ${benefitName} usage`}>
      <form action={reportBenefitUsageTotal}>
        {routingFields}
        <button className="button button-secondary" name="reportedTotal" type="submit" value="0">Untouched</button>
      </form>
      <details>
        <summary className="button button-secondary">Partly used</summary>
        <form action={reportBenefitUsageTotal} className="usage-partial-form">
          {routingFields}
          <label>
            Cumulative amount used
            <input
              autoComplete="off"
              defaultValue={currentTotal === null || currentTotal === "0" || currentTotal === allowance ? "" : currentTotal}
              inputMode="decimal"
              maxLength={64}
              name="reportedTotal"
              pattern="[0-9]+([.][0-9]+)?"
              placeholder={`Less than ${allowance}`}
              required
            />
          </label>
          <button className="button button-secondary" type="submit">Save partial amount</button>
          <small>Enter only the cumulative benefit total—not a purchase or merchant.</small>
        </form>
      </details>
      <form action={reportBenefitUsageTotal}>
        {routingFields}
        <button className="button button-secondary" name="reportedTotal" type="submit" value={allowance}>Fully used</button>
      </form>
    </div>
  );
}
