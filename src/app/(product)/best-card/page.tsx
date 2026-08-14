import Link from "next/link";

import { PageHeader, StatePill } from "../../../components/app-shell.tsx";
import {
  BEST_CARD_CATEGORIES,
  getBestCardGuidance,
  normalizeBestCardCategory,
} from "../../../server/view-models/sample-private-portfolio.ts";

export const metadata = { title: "Best Card" };

export default async function BestCardPage({ searchParams }: { searchParams: Promise<{ category?: string | string[] }> }) {
  const category = normalizeBestCardCategory((await searchParams).category);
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
