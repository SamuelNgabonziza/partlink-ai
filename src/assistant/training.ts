import "server-only";
import { authConfig } from "../auth/config";

export function assistantTrainingFixturesEnabled() {
  const config = authConfig();
  return process.env.PARTLINK_LOCAL_ASSISTANT_FIXTURES === "1" &&
    config?.origin === "http://127.0.0.1:3100" && config.key === "sb_publishable_synthetic-test" &&
    new URL(config.url).hostname === "127.0.0.1";
}
