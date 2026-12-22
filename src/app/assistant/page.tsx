import { ApplicationFrame } from "../../components/application-frame";
import Link from "next/link";
import { hostedMarketplaceQuota } from "../../assistant/preview-quota";
import { assistantLoopbackFixtureOrigin, assistantTrainingFixturesEnabled } from "../../assistant/training";
import { currentAccount, currentWorkspaceIdentity } from "../../auth/server";
import { AppearanceToggle } from "../../components/appearance";
import { VerifiedSessionNotice } from "../../components/auth-form";
import { CataloguePrivacy } from "../../components/catalogue-privacy";
import { ProfileMenu } from "../../components/profile-menu";
import { RepairAssistant } from "../../components/repair-assistant";
import "../account/catalogue/catalogue.css";
import "./assistant.css";

export const metadata = { title: "PartLink AI Assistant", robots: { index: false, follow: false } };

export default async function AssistantPage() {
  const account = await currentAccount();
  const identity = account ? await currentWorkspaceIdentity() : null;
  const owner = account?.user.id;
  const local = !process.env.VERCEL_ENV && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.PARTLINK_AUTH_ORIGIN ?? "http://127.0.0.1:3000").hostname);
  const modelConsentAvailable = ((local || hostedMarketplaceQuota()) && process.env.PARTLINK_MARKETPLACE_GEMINI === "free-approved" && Boolean(process.env.GEMINI_API_KEY)) ||
    (process.env.PARTLINK_LOCAL_MARKETPLACE_MODEL === "1" && Boolean(assistantLoopbackFixtureOrigin()));
  const actions = <><AppearanceToggle />{identity ? <ProfileMenu identity={identity} avatar /> :
    <Link href="/auth/sign-in?next=%2Fassistant" prefetch={false}>Sign in</Link>}</>;
  const assistant = <RepairAssistant key={owner ?? "guest"} headerActions={actions} owner={owner} training={assistantTrainingFixturesEnabled()} modelConsentAvailable={modelConsentAvailable} profileName={identity?.name} />;
  return <ApplicationFrame chat>
    {!owner && <a className="skip-link" href="#assistant-main">Skip to content</a>}
    <main className="content catalogue-content chat-main" id="assistant-main" tabIndex={-1}>
      {owner ? <><VerifiedSessionNotice owner={owner} /><CataloguePrivacy owner={owner}>{assistant}</CataloguePrivacy></> : assistant}
    </main>
  </ApplicationFrame>;
}
