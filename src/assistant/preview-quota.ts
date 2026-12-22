import "server-only";
import { frontierEvaluation } from "../auth/frontier-evaluation";
import { founderPreview, sharedProjectRef } from "../auth/founder-preview.mjs";

export function hostedMarketplaceQuota() {
  const preview = process.env.VERCEL_ENV === "preview";
  const production = process.env.VERCEL_ENV === "production" && frontierEvaluation();
  if (!preview && !production) return;
  const ref = production ? sharedProjectRef : process.env.PARTLINK_PREVIEW_SUPABASE_REF;
  const key = production ? process.env.PARTLINK_PRODUCTION_QUOTA_SECRET : process.env.PARTLINK_PREVIEW_QUOTA_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!ref || (preview && ref === sharedProjectRef && !founderPreview(process.env)) ||
    !/^[a-z0-9]{20}$/.test(ref) || url !== "https://" + ref + ".supabase.co" ||
    !key?.startsWith("sb_secret_")) return;
  return async (minute: number, daily: number, signal: AbortSignal) => {
    try {
      const response = await fetch(url + "/rest/v1/rpc/reserve_marketplace_model_call", {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ p_minute_limit: minute, p_daily_limit: daily }),
        cache: "no-store", redirect: "error", signal,
      });
      if (!response.ok) {
        console.info("PartLink Gemini quota", JSON.stringify({ outcome: "rpc-http", status: response.status }));
        return false;
      }
      const allowed = await response.text() === "true";
      if (!allowed) console.info("PartLink Gemini quota", JSON.stringify({ outcome: "limit" }));
      return allowed;
    } catch {
      console.info("PartLink Gemini quota", JSON.stringify({ outcome: signal.aborted ? "timeout" : "transport" }));
      return false;
    }
  };
}
