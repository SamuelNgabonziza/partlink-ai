import "server-only";
import { authConfig } from "../auth/config";

export function assistantLoopbackFixtureOrigin() {
  const config = authConfig();
  if (config?.origin === "http://127.0.0.1:3100" && config.key === "sb_publishable_synthetic-test" &&
    new URL(config.url).hostname === "127.0.0.1") return config.url;
}

export function assistantTrainingFixturesEnabled() {
  return process.env.PARTLINK_LOCAL_ASSISTANT_FIXTURES === "1" && Boolean(assistantLoopbackFixtureOrigin());
}
