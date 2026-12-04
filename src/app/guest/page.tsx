import { currentWorkspaceIdentity } from "../../auth/server";
import { ProfileMenu } from "../../components/profile-menu";
import { Workspace } from "../../components/workspace";

export default async function GuestPage() {
  const identity = await currentWorkspaceIdentity();
  return <Workspace accountMenu={identity && <ProfileMenu identity={identity} />} />;
}
