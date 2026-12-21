import "server-only";

export function frontierEvaluation() {
  return process.env.PARTLINK_FRONTIER_EVALUATION === "1";
}

export const evaluationNotice = "Sales, supplier requests and order changes are paused during the FRONTIER evaluation. Marketplace browsing and private repair estimates are available.";
