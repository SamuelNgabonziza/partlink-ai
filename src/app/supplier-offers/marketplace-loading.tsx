import { AuthShell } from "../../components/auth-shell";
import { Feedback } from "../../components/ui";

export function MarketplaceLoading() {
  return <AuthShell wide title="Supplier marketplace" description="Find published spare parts." identity={null}>
    <Feedback>Loading published offers…</Feedback>
  </AuthShell>;
}
