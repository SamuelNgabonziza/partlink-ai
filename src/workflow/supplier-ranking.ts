import { catalogue, evaluateDemoFit } from "./repair.ts";
import type { RepairDraft } from "./repair-draft.ts";
import { landedCost, parseQuantity, unknownOfferDetails } from "./quotation.ts";
import type { Offer } from "./quotation.ts";
import { offerPreference } from "./part-adapt.ts";
import type { RankingPreferences } from "./part-adapt.ts";

const evidenceOrder = { "label-reviewed": 2, stated: 1, none: 0 };
const availabilityOrder = { reported: 2, unknown: 1, unavailable: 0 };
const conditionOrder = { new: 4, refurbished: 3, used: 2, unknown: 1, "for-parts": 0 };

export function rankSupplierOffers(draft: RepairDraft, ranking?: RankingPreferences, reviewedVerdict?: ReturnType<typeof evaluateDemoFit>["verdict"]) {
  const currentFit = reviewedVerdict ?? evaluateDemoFit(draft).verdict;
  const rows = draft.offers.map(offer => {
    const row = assessOffer(offer, draft, currentFit, reviewedVerdict !== undefined);
    return { ...row, preference: offerPreference(row.usable ? ranking : undefined, { ...row.offer, total: row.total, condition: row.details.condition }) };
  });
  return ([false, true] as const).flatMap(simulated => {
    const entries = rows.filter(row => row.offer.simulated === simulated).sort((a, b) =>
      b.tier - a.tier || availabilityOrder[b.details.availability] - availabilityOrder[a.details.availability] ||
      evidenceOrder[b.details.evidence] - evidenceOrder[a.details.evidence] ||
      b.preference.score - a.preference.score ||
      conditionOrder[b.details.condition] - conditionOrder[a.details.condition] ||
      (a.total ?? Infinity) - (b.total ?? Infinity));
    return entries.length ? [{ simulated, entries: entries.map((row, index) => ({ ...row,
      recommended: index === 0 && row.tier === 2 && row.details.availability === "reported" })) }] : [];
  });
}

function assessOffer(offer: Offer, draft: RepairDraft, currentFit: ReturnType<typeof evaluateDemoFit>["verdict"], reviewed: boolean) {
  const details = offer.details ?? unknownOfferDetails;
  const part = !reviewed && offer.simulated && details.evidence !== "none" ? catalogue.parts.find(item => item.id === details.partId) : undefined;
  const fit = part ? evaluateDemoFit({ ...draft, partId: part.id }).verdict : null;
  let total: number | null = null;
  try { total = landedCost(offer.unitCost, offer.transport, parseQuantity(draft.quantity), offer.currency); }
  catch { /* Invalid amounts remain visible and cannot be applied. */ }

  const blockers = [
    [total === null, "Check quantity and amount"],
    [offer.currency !== draft.currency, "Currency differs from this estimate"],
    [details.availability === "unavailable", "Reported unavailable"],
    [details.condition === "for-parts", "For parts only"],
    [fit === "documented-mismatch" || currentFit === "documented-mismatch", "Documented mismatch"],
    [fit === "conflicting-evidence" || currentFit === "conflicting-evidence", "Conflicting compatibility evidence"],
    [Boolean(part && part.id !== draft.partId), "Review the quoted part in PartGraph first"],
  ] as const;
  const block = blockers.find(([applies]) => applies)?.[1];
  const supported = Boolean(part && fit === "documented-compatible");
  const reason = block || (supported ? "Documented fit in this training fixture" :
    "Fit unverified for this offer · provisional estimate");
  return { offer, details, part, total, usable: !block, tier: block ? 0 : supported ? 2 : 1, reason };
}
