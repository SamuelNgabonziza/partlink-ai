import Link from "next/link";
import { AuthShell } from "../../components/auth-shell";
import { marketplacePath } from "../../supplier/marketplace";

export default function UnavailableMarketplacePage() {
  return <AuthShell wide title="Marketplace page unavailable" description="This offer or supplier page may have been withdrawn.">
    <p><Link href={marketplacePath} prefetch={false}>Back to marketplace</Link></p>
  </AuthShell>;
}
