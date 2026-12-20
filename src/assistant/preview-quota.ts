import "server-only";
import { founderPreview, sharedProjectRef } from "../auth/founder-preview.mjs";

export function previewQuota() {
  const ref = process.env.PARTLINK_PREVIEW_SUPABASE_REF;
  const key = process.env.PARTLINK_PREVIEW_QUOTA_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (process.env.VERCEL_ENV !== "preview" || !ref || (ref === sharedProjectRef && !founderPreview(process.env)) ||
    !/^[a-z0-9]{20}$/.test(ref) || url !== "https://" + ref + ".supabase.co" ||
    !key?.startsWith("sb_secret_")) return;
  return async (minute: number, daily: number, signal: AbortSignal) => {
    try {
      const response = await fetch(url + "/rest/v1/rpc/reserve_marketplace_model_call", {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ p_minute_limit: minute, p_daily_limit: daily }),
        cache: "no-store", redirect: "error", signal,
      });
      return response.ok && await response.text() === "true";
    } catch { return false; }
  };
}
