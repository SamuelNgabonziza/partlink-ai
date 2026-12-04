import { finishAuthCallback } from "../../../../auth/callback";

export function GET(request: Request) {
  return finishAuthCallback(request, "google");
}
