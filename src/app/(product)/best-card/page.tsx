import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import { createSupabaseServerClient } from "../../../server/auth/supabase-server-client.ts";
import {
  BEST_CARD_CATEGORIES as HOSTED_BEST_CARD_CATEGORIES,
  BestCardAdapterError,
  getCurrentUserBestCardRanking,
  normalizeBestCardQuery,
  type BestCardQuery,
  type HostedBestCardRanking,
} from "../../../server/best-card/best-card-adapter.ts";
import {
  BEST_CARD_CATEGORIES,
  getBestCardGuidance,
  normalizeBestCardCategory,
} from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Best Card" };

type BestCardSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function LocalBestCardPreview({ category }: { category: ReturnType<typeof normalizeBestCardCategory> }) {
  const guidance = getBestCardGuidance(category);
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Catalog-only guidance"
        title="Choose a category—not a purchase."
        description="Compare reviewed earn rules across your cards without entering a store, amount, receipt, or purchase history."
        aside={<StatePill tone="private">No purchase retained</StatePill>}
      />

      <section className="guidance-panel">
        <div className="category-picker" aria-label="Purchase category">
          <p className="eyebrow">What kind of purchase?</p>
          <div>{BEST_CARD_CATEGORIES.map((item) => <Link className={item.id === category ? "category-active" : ""} href={`/best-card?category=${item.id}`} key={item.id}>{item.label}</Link>)}</div>
        </div>

        <article className="guidance-result">
          <p className="eyebrow">Best supported match</p>
          <h2>{guidance.cardName ?? "No recommendation yet"}</h2>
          <div className="guidance-value"><strong>{guidance.earningLabel}</strong><span>{guidance.valueLabel}</span></div>
          <p>{guidance.reason}</p>
          <aside><span aria-hidden="true">!</span>{guidance.warning}</aside>
        </article>

        <div className="guidance-logic">
          <p className="eyebrow">Why this result</p>
          <ol><li>Only cards in this private portfolio</li><li>Reviewed category rules and caps</li><li>Your reward valuations</li><li>Unknown evidence withholds the answer</li></ol>
        </div>
      </section>
    </div>
  );
}

function HostedBestCardExperience({
  query,
  ranking,
  error,
}: {
  query: BestCardQuery | null;
  ranking: HostedBestCardRanking | null;
  error: "invalid" | "unavailable" | null;
}) {
  const selectedCategory = HOSTED_BEST_CARD_CATEGORIES.find(({ id }) => id === query?.category);
  const recommendation = ranking?.candidates.find(({ userCardId }) => userCardId === ranking.recommendedUserCardId);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Catalog-only guidance"
        title="Choose a category—not a purchase."
        description="Compare reviewed earning rules across cards in your private portfolio. No merchant, amount, receipt, or purchase history is collected."
        aside={<StatePill tone="private">No purchase retained</StatePill>}
      />

      {error === "invalid" ? <p className="settings-message settings-message-error" role="alert">Check the category, point value, and cap status. No preference was saved.</p> : null}
      {error === "unavailable" ? <p className="settings-message settings-message-error" role="alert">Best Card evidence is temporarily unavailable. No recommendation was made.</p> : null}

      <section className="guidance-panel">
        <form className="category-picker best-card-query" method="get">
          <p className="eyebrow">Compare a category</p>
          <label>
            Eligible category
            <select defaultValue={query?.category ?? ""} name="category" required>
              <option disabled value="">Select a category</option>
              {HOSTED_BEST_CARD_CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </label>
          <label>
            Value of one point in dollars
            <input
              autoComplete="off"
              defaultValue={query?.valuePerRewardUnit ?? ""}
              inputMode="decimal"
              max="1"
              min="0"
              name="pointValue"
              placeholder="Example: 0.01"
              step="0.001"
              type="number"
            />
          </label>
          <label>
            Flight cap status
            <select defaultValue={query?.capStatus ?? "unknown"} name="capStatus">
              <option value="unknown">Not sure</option>
              <option value="available">Below the annual cap</option>
              <option value="reached">Annual cap reached</option>
            </select>
          </label>
          <button className="button button-primary" type="submit">Compare my cards</button>
          <p className="field-help">These comparison inputs are used for this page only and are not saved as a purchase or transaction.</p>
        </form>

        <div className="guidance-result">
          <p className="eyebrow">Best supported match</p>
          <h2>{recommendation?.cardName ?? "No recommendation yet"}</h2>
          {recommendation ? (
            <>
              <div className="guidance-value"><strong>{recommendation.multiplier} points / $1</strong><span>{recommendation.estimatedValuePerDollar === null ? "Value unavailable" : `$${recommendation.estimatedValuePerDollar} estimated value / $1`}</span></div>
              <p>{recommendation.ruleLabel}</p>
              <aside><span aria-hidden="true">!</span>{recommendation.restrictionNote}</aside>
            </>
          ) : (
            <p>{ranking?.conclusion === "incomplete"
              ? "Complete the missing valuation, cap, or catalog evidence shown below before relying on a result."
              : ranking?.conclusion === "no_eligible_card"
                ? "Every reviewed card is currently ineligible or has its earning cap marked reached."
                : ranking?.conclusion === "no_matches"
                  ? "No reviewed earning rule matches this category yet. Add and catalog-match a supported card before comparing."
                  : "Choose a category and your point value to compare only the cards in your portfolio."}</p>
          )}
        </div>

        <div className="guidance-logic">
          <p className="eyebrow">Why this result</p>
          <ol><li>Only active cards in your private portfolio</li><li>Reviewed category rules and conditions</li><li>Your one-time point valuation and cap status</li><li>Unknown evidence withholds the answer</li></ol>
          {selectedCategory ? <p className="field-help"><strong>{selectedCategory.label}:</strong> {selectedCategory.description}</p> : null}
        </div>
      </section>

      {ranking && ranking.candidates.length > 0 ? (
        <section className="card-grid best-card-candidates" aria-label="Card comparison evidence">
          {ranking.candidates.map((candidate) => (
            <article className="portfolio-card" key={candidate.id}>
              <div className="card-topline"><StatePill tone={candidate.status === "rankable" ? "confirmed" : candidate.status === "uncertain" ? "unknown" : "neutral"}>{candidate.status}</StatePill><span>{candidate.catalogStatus} catalog</span></div>
              <h2>{candidate.cardName}</h2>
              <p>{candidate.ruleLabel}</p>
              <p><strong>{candidate.multiplier} points / $1</strong></p>
              {candidate.missingFacts.length > 0 ? <p>Missing: {candidate.missingFacts.join(", ").replaceAll("_", " ")}</p> : null}
              {candidate.warnings.map((warning) => <p className="field-help" key={warning}>{warning}</p>)}
              {candidate.sourceUrl && candidate.sourceTitle ? <a className="text-link" href={candidate.sourceUrl} rel="noreferrer" target="_blank">{candidate.sourceTitle} · verified {candidate.sourceVerifiedOn}</a> : null}
            </article>
          ))}
        </section>
      ) : null}

      <aside className="boundary-banner"><div className="boundary-icon" aria-hidden="true">i</div><div><strong>No purchase or merchant is collected</strong><p>Best Card uses a category you choose, reviewed catalog evidence, and the comparison settings above. It does not retain a purchase, amount, receipt, or transaction, and it cannot guarantee merchant coding.</p></div></aside>
    </div>
  );
}

export default async function BestCardPage({ searchParams }: { searchParams: BestCardSearchParams }) {
  const params = await searchParams;
  if (process.env.APP_ENV === "local") return <LocalBestCardPreview category={normalizeBestCardCategory(params.category)} />;

  const category = firstValue(params.category);
  if (category === undefined) return <HostedBestCardExperience error={null} query={null} ranking={null} />;

  let query: BestCardQuery;
  try {
    query = normalizeBestCardQuery({
      category,
      valuePerRewardUnit: firstValue(params.pointValue),
      capStatus: firstValue(params.capStatus),
    });
  } catch (error) {
    if (error instanceof BestCardAdapterError && error.code === "INVALID_INPUT") {
      return <HostedBestCardExperience error="invalid" query={null} ranking={null} />;
    }
    return <HostedBestCardExperience error="unavailable" query={null} ranking={null} />;
  }

  try {
    const client = await createSupabaseServerClient(process.env, false);
    const ranking = await getCurrentUserBestCardRanking(client, query);
    return <HostedBestCardExperience error={null} query={query} ranking={ranking} />;
  } catch {
    return <HostedBestCardExperience error="unavailable" query={query} ranking={null} />;
  }
}
