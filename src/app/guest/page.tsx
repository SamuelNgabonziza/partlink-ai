import type { Metadata } from "next";
import { currentWorkspaceIdentity } from "../../auth/server";
import { ProfileMenu } from "../../components/profile-menu";
import { readWorkspaceCatalogue } from "../../database/workspace-catalogue";
import { Workspace } from "../../components/workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Guest Workspace | PartLink AI" };

export default async function GuestPage() {
  const identity = await currentWorkspaceIdentity();
  return <Workspace catalogueContext={await readWorkspaceCatalogue()} accountMenu={identity && <ProfileMenu identity={identity} />} />;
}
