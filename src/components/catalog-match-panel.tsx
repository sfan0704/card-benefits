import { confirmCatalogCardProduct } from "../server/catalog/actions.ts";
import type {
  CardCatalogStatus,
  CatalogBenefitUnit,
  CatalogGenerationStatus,
  CatalogScheduleKind,
  SupportedCatalogProduct,
} from "../server/catalog/catalog-match-adapter.ts";
import { StatePill } from "./app-shell.tsx";

function formatAmount(amount: string, unit: CatalogBenefitUnit, currency: string | null): string {
  const numericAmount = Number(amount);
  if (unit === "currency" && currency !== null && Number.isFinite(numericAmount)) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  }
  return `${amount}${unit === "points" ? " points" : unit === "uses" ? " uses" : ` ${currency ?? "currency"}`}`;
}

function scheduleLabel(schedule: CatalogScheduleKind): string {
  const labels: Record<CatalogScheduleKind, string> = {
    calendar_month: "Monthly",
    calendar_quarter: "Quarterly",
    calendar_half_year: "Every six months",
    calendar_year: "Calendar year",
    cardmember_year: "Cardmember year",
    statement_cycle: "Statement cycle",
    rolling_window: "Rolling window",
    one_time: "One time",
  };
  return labels[schedule];
}

function generationLabel(status: CatalogGenerationStatus): string {
  const labels: Record<CatalogGenerationStatus, string> = {
    ready: "Current period can be created",
    needs_opened_on: "Opening date required",
    needs_statement_cycle: "Statement-cycle date required",
    needs_last_used: "Last-use date required",
  };
  return labels[status];
}

function formatAnnualFee(product: SupportedCatalogProduct): string {
  const numericAmount = Number(product.annualFee);
  if (!Number.isFinite(numericAmount)) return `${product.annualFee} ${product.currency}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: product.currency,
    maximumFractionDigits: 2,
  }).format(numericAmount);
}

export function CatalogMatchPanel({
  cardId,
  products,
  status,
  unavailable,
}: {
  cardId: string;
  products: readonly SupportedCatalogProduct[];
  status: CardCatalogStatus | null;
  unavailable: boolean;
}) {
  if (unavailable) {
    return (
      <section className="empty-state">
        <p className="eyebrow">Catalog temporarily unavailable</p>
        <h2>Your unmatched card was not changed.</h2>
        <p>Try again after the reviewed catalog service recovers. No product match or benefit was inferred.</p>
      </section>
    );
  }

  if (status?.cardProductId !== null && status !== null) {
    return (
      <section className="settings-card">
        <div className="benefit-heading">
          <div><p className="eyebrow">Catalog confirmation</p><h2>Exact product confirmed</h2></div>
          <StatePill tone="private">User confirmed</StatePill>
        </div>
        <p>Reviewed terms generated {status.generatedPeriodCount} current {status.generatedPeriodCount === 1 ? "benefit period" : "benefit periods"}.</p>
        {status.setupRequiredCount > 0 ? (
          <p className="settings-message settings-message-error">
            {status.setupRequiredCount} {status.setupRequiredCount === 1 ? "benefit still needs" : "benefits still need"} an anchor or last-use detail. No date was guessed.
          </p>
        ) : null}
      </section>
    );
  }

  if (products.length === 0) {
    return (
      <section className="empty-state">
        <p className="eyebrow">No supported match</p>
        <h2>This card stays unmatched.</h2>
        <p>No approved, effective catalog product is available yet. The tool will not invent benefits from the name you entered.</p>
      </section>
    );
  }

  return (
    <section className="section-stack" aria-labelledby="catalog-match-heading">
      <div className="section-heading">
        <div><p className="eyebrow">Explicit catalog match</p><h2 id="catalog-match-heading">Confirm the exact product</h2></div>
        <p>Choose only if the issuer and product name match. Nothing is selected automatically.</p>
      </div>
      <div className="benefit-grid">
        {products.map((product) => (
          <article className="benefit-card" key={product.cardProductVersionId}>
            <div className="benefit-heading">
              <div><p className="eyebrow">{product.issuerName}</p><h3>{product.productName}</h3></div>
              <StatePill tone={product.catalogStatus === "verified" ? "private" : "review"}>
                {product.catalogStatus === "verified" ? "Reviewed" : "Review due"}
              </StatePill>
            </div>
            <p>{product.network ?? "Network not listed"} · Published annual fee: {formatAnnualFee(product)}</p>
            {product.packageKind === "synthetic_fixture" ? (
              <p className="settings-message settings-message-error">
                Synthetic test catalog item. Do not treat these terms as a real issuer product.
              </p>
            ) : null}
            <div className="boundary-table">
              {product.benefits.map((benefit) => (
                <div key={benefit.benefitVersionId}>
                  <div>
                    <strong>{benefit.name}</strong>
                    <p>{scheduleLabel(benefit.scheduleKind)} · {generationLabel(benefit.generationStatus)}</p>
                  </div>
                  <strong>{formatAmount(benefit.allowance, benefit.unit, benefit.currency)}</strong>
                </div>
              ))}
            </div>
            <p>
              This reviewed catalog covers the trackable benefits shown here—not every card feature,
              protection, earning rule, or account-specific term. Verify current issuer terms before relying on it.
            </p>
            {product.benefits.length === 0 ? (
              <p>No current reviewed benefits are attached. Confirmation records identity only.</p>
            ) : null}
            <form action={confirmCatalogCardProduct} className="benefit-update-form">
              <input name="cardId" type="hidden" value={cardId} />
              <input name="cardProductId" type="hidden" value={product.cardProductId} />
              <button className="button button-primary" type="submit">Confirm {product.productName}</button>
              <small>This stores canonical product identity and generated benefit periods—not account or transaction data.</small>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
