export type KnowledgeState = "confirmed" | "unknown";
export type AttentionTone = "urgent" | "soon" | "setup" | "review";

export interface UseSoonItemViewModel {
  id: string;
  tone: AttentionTone;
  eyebrow: string;
  title: string;
  cardName: string;
  dueLabel: string;
  valueLabel: string;
  detail: string;
  actionLabel: string;
  href: string;
  knowledge: KnowledgeState;
}

export interface CardBenefitViewModel {
  id: string;
  name: string;
  cadence: string;
  allowanceLabel: string;
  progressLabel: string;
  remainingLabel: string;
  progressPercent: number | null;
  knowledge: KnowledgeState;
  instruction: string;
}

export interface CardViewModel {
  id: string;
  issuerName: string;
  productName: string;
  nickname: string;
  annualFeeLabel: string;
  reviewLabel: string;
  activeBenefitCount: number;
  confirmedRemainingLabel: string;
  benefits: readonly CardBenefitViewModel[];
}

export type BestCardCategory = "dining" | "groceries" | "travel";

export const BEST_CARD_CATEGORIES: readonly { id: BestCardCategory; label: string }[] = [
  { id: "dining", label: "Dining" },
  { id: "groceries", label: "Groceries" },
  { id: "travel", label: "Travel" },
] as const;

export const samplePrivatePortfolio = {
  ownerLabel: "Local private preview",
  asOfLabel: "August 3, 2026",
  overview: {
    attentionCount: 4,
    confirmedRemainingLabel: "$341.67",
    unknownUsageCount: 1,
    nextDeadlineLabel: "August 18",
  },
  useSoon: [
    {
      id: "enroll-hotel",
      tone: "urgent",
      eyebrow: "Enrollment needed",
      title: "Choose your hotel credit option",
      cardName: "Example Bank Premium Travel",
      dueLabel: "Do this before booking",
      valueLabel: "$200 annual value",
      detail: "This benefit cannot be tracked as available until you confirm enrollment.",
      actionLabel: "Review enrollment",
      href: "/cards/example-premium-travel",
      knowledge: "confirmed",
    },
    {
      id: "monthly-entertainment",
      tone: "soon",
      eyebrow: "28 days left",
      title: "Use your entertainment credit",
      cardName: "Example Bank Premium Travel",
      dueLabel: "Resets August 31",
      valueLabel: "$16.67 confirmed remaining",
      detail: "You reported $8.33 used this month. The issuer may take time to post the credit.",
      actionLabel: "Update usage",
      href: "/cards/example-premium-travel",
      knowledge: "confirmed",
    },
    {
      id: "welcome-offer",
      tone: "soon",
      eyebrow: "29 days left",
      title: "Check your welcome-offer pace",
      cardName: "Harbor Flexible Rewards",
      dueLabel: "Deadline September 1",
      valueLabel: "$1,350 to target",
      detail: "Progress is based only on the cumulative total you reported.",
      actionLabel: "Report progress",
      href: "/cards/harbor-flexible-rewards",
      knowledge: "confirmed",
    },
    {
      id: "airline-unknown",
      tone: "review",
      eyebrow: "Usage unknown",
      title: "Confirm your airline-credit usage",
      cardName: "Example Bank Premium Travel",
      dueLabel: "Calendar-year benefit",
      valueLabel: "Up to $200",
      detail: "No usage total has been reported. Unknown is kept separate from unused.",
      actionLabel: "Confirm status",
      href: "/cards/example-premium-travel",
      knowledge: "unknown",
    },
  ] satisfies readonly UseSoonItemViewModel[],
  cards: [
    {
      id: "example-premium-travel",
      issuerName: "Example Bank",
      productName: "Premium Travel",
      nickname: "Travel card",
      annualFeeLabel: "$695 annual fee",
      reviewLabel: "Review before June 1, 2027",
      activeBenefitCount: 4,
      confirmedRemainingLabel: "$316.67",
      benefits: [
        {
          id: "entertainment",
          name: "Digital entertainment credit",
          cadence: "Monthly · resets August 31",
          allowanceLabel: "$25 allowance",
          progressLabel: "$8.33 reported used",
          remainingLabel: "$16.67 remaining",
          progressPercent: 33,
          knowledge: "confirmed",
          instruction: "Use the eligible services listed in the reviewed benefit terms.",
        },
        {
          id: "airline",
          name: "Airline incidentals credit",
          cadence: "Calendar year",
          allowanceLabel: "$200 allowance",
          progressLabel: "Usage not reported",
          remainingLabel: "Remaining amount unknown",
          progressPercent: null,
          knowledge: "unknown",
          instruction: "Confirm your selected airline and manually report the credited total.",
        },
        {
          id: "hotel",
          name: "Hotel statement credit",
          cadence: "Annual · enrollment required",
          allowanceLabel: "$200 allowance",
          progressLabel: "Enrollment not confirmed",
          remainingLabel: "$200 potential value",
          progressPercent: 0,
          knowledge: "confirmed",
          instruction: "Choose an eligible option before relying on this benefit.",
        },
      ],
    },
    {
      id: "harbor-flexible-rewards",
      issuerName: "Harbor Bank",
      productName: "Flexible Rewards",
      nickname: "Everyday points",
      annualFeeLabel: "$95 annual fee",
      reviewLabel: "Review before October 12, 2026",
      activeBenefitCount: 2,
      confirmedRemainingLabel: "$25",
      benefits: [],
    },
    {
      id: "cityline-cash",
      issuerName: "Cityline",
      productName: "Cash Card",
      nickname: "No-fee fallback",
      annualFeeLabel: "$0 annual fee",
      reviewLabel: "No annual-fee review due",
      activeBenefitCount: 1,
      confirmedRemainingLabel: "$0",
      benefits: [],
    },
  ] satisfies readonly CardViewModel[],
  reminders: [
    {
      id: "monthly-credit",
      title: "Entertainment credit resets",
      context: "Example Bank Premium Travel",
      timing: "14 days before · next August 17",
      state: "Enabled",
    },
    {
      id: "welcome-deadline",
      title: "Welcome-offer deadline",
      context: "Harbor Flexible Rewards",
      timing: "30 days before · active now",
      state: "Enabled",
    },
    {
      id: "annual-review",
      title: "Annual card review",
      context: "Harbor Flexible Rewards",
      timing: "45 days before · next August 28",
      state: "Enabled",
    },
  ],
} as const;

export function getSampleCard(cardId: string): CardViewModel | null {
  return samplePrivatePortfolio.cards.find(({ id }) => id === cardId) ?? null;
}

export function normalizeBestCardCategory(value: string | string[] | undefined): BestCardCategory {
  const candidate = Array.isArray(value) ? value[0] : value;
  return BEST_CARD_CATEGORIES.some(({ id }) => id === candidate) ? (candidate as BestCardCategory) : "dining";
}

export function getBestCardGuidance(category: BestCardCategory) {
  const result = {
    dining: {
      cardName: "Harbor Flexible Rewards",
      earningLabel: "3× points",
      valueLabel: "About 4.5¢ per dollar",
      reason: "Your 1.5¢ point valuation makes this the strongest reviewed dining rule in your portfolio.",
      warning: "Merchant coding and realized rewards are never guaranteed.",
    },
    groceries: {
      cardName: "Cityline Cash Card",
      earningLabel: "3% cash back",
      valueLabel: "3¢ per dollar",
      reason: "This reviewed grocery rule outranks the confirmed alternatives in your portfolio.",
      warning: "The catalog does not evaluate a specific store or purchase.",
    },
    travel: {
      cardName: null,
      earningLabel: "Recommendation withheld",
      valueLabel: "Catalog terms need review",
      reason: "One high-earning travel rule is stale, so the tool will not guess which card is best.",
      warning: "Refresh the catalog evidence before relying on this guidance.",
    },
  } as const;
  return result[category];
}
