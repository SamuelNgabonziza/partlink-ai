import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, Package, Radar } from "lucide-react";
import { accountProfile, requireAccount } from "../../../auth/server";
import { workspaceIdentity } from "../../../auth/workspace-identity";
import { AuthShell } from "../../../components/auth-shell";
import { VerifiedSessionNotice } from "../../../components/auth-form";
import { Feedback, Panel } from "../../../components/ui";
import { SupplierBusinessForm } from "../../../components/supplier-business-form";
import { saveMarketplaceQuotePreference } from "./actions";
import "./supplier.css";

const statusLabels = { pending: "Pending review", verified: "Verified", changes_requested: "Changes requested" };
const statusDescriptions = {
  pending: "Your business details have been submitted for review.",
  verified: "A PartLink operator verified these business details.",
  changes_requested: "Update your business details and save them for another review.",
};
type Status = keyof typeof statusLabels;
function isStatus(value: string): value is Status { return Object.hasOwn(statusLabels, value); }

export const metadata: Metadata = { title: "Supplier business profile | PartLink AI", robots: { index: false, follow: false } };

export default async function SupplierPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { auth, user } = await requireAccount();
  const [account, { state }] = await Promise.all([accountProfile(auth.client, user), searchParams]);
  if (account && !account.profile) redirect("/onboarding");
  const result = account?.profile ? await Promise.resolve(auth.client.from("supplier_business_profiles")
    .select("business_name,business_email,business_phone,country_code,locality,service_areas,device_categories,part_categories,verification_status,updated_at,accepts_marketplace_quotes")
    .eq("user_id", user.id).maybeSingle()).catch(() => null) : null;
  const profile = result?.data;
  const verification = profile && isStatus(profile.verification_status) ? profile.verification_status : undefined;
  const sourcingEnabled = account?.roles.includes("supplier") && Boolean(account.supplierProfile);

  return <AuthShell title="Supplier business profile" description="Register your business and tell PartLink which devices, parts and areas you serve."
    identity={workspaceIdentity(user, account?.profile?.display_name)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    <div className="stack supplier-profile">
      <Link href="/account" prefetch={false}>Back to your account</Link>
      {state === "saved" && profile && <Feedback>Business profile saved.</Feedback>}
      <Panel title="Business verification" icon={Building2}>
        <p><strong className="state-pill" data-state={verification}>{verification ? statusLabels[verification] : "Not submitted"}</strong></p>
        <p>{verification ? statusDescriptions[verification] : "Save your business profile to request a review."}</p>
        <p>{sourcingEnabled ? "Your supplier role is active. Technicians still need your consent to share individual requests."
          : "A PartLink operator grants sourcing access separately. You can prepare your private catalogue while you wait."}</p>
      </Panel>
      {state === "quote-saved" && <Feedback>Marketplace quotation preference saved.</Feedback>}
      {state === "quote-error" && <Feedback error>This preference requires an active supplier role and verified business profile.</Feedback>}
      {profile && verification === "verified" && sourcingEnabled && <Panel title="Marketplace quotation requests" icon={Radar}>
        <form action={saveMarketplaceQuotePreference} className="stack">
          <input type="hidden" name="owner" value={user.id} />
          <label className="check"><input type="checkbox" name="acceptsMarketplaceQuotes" value="yes"
            defaultChecked={profile.accepts_marketplace_quotes} /> Accept quotation requests for my published inventory</label>
          <p>Buyers can share a request about a published part with your business. The request arrives in your private quotation inbox.</p>
          <div><button className="button secondary">Save quotation preference</button></div>
        </form>
        <p><Link href="/account/orders" prefetch={false}>Open supplier orders</Link></p>
        <p><Link href="/account/quotations" prefetch={false}>Open marketplace quotation inbox</Link></p>
      </Panel>}
      <Panel title={profile ? "Edit business details" : "Register your business"} icon={Building2}
        description="Only you and authorized reviewers can see these details. Enter business contact information you are authorized to use.">
        {result && !result.error ? <SupplierBusinessForm key={profile?.updated_at ?? "new"} owner={user.id} profile={profile ?? null} />
          : <Feedback error>Your business profile could not be loaded. Refresh the page to try again.</Feedback>}
      </Panel>
      {account?.profile && <Panel title="Your supplier tools" icon={Package}>
        <p>Import inventory privately using the catalogue import preview. Review each record before saving it.</p>
        <p><Link href="/account/supplier/inventory" prefetch={false}>Manage supplier inventory</Link></p>
        <p><Link href="/account/catalogue" prefetch={false}>Manage your private catalogue</Link></p>
        {sourcingEnabled && <p><Link href="/account/sourcing" prefetch={false}><Radar size={16} aria-hidden /> Open your sourcing inbox</Link></p>}
      </Panel>}
    </div>
  </AuthShell>;
}
