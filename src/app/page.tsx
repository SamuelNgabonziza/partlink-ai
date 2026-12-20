import { redirect } from "next/navigation";
import { currentAccount } from "../auth/server";
import { readWorkspaceCatalogue } from "../database/workspace-catalogue";
import { Workspace } from "../components/workspace";
import { publicMetadata } from "./seo";

export const dynamic = "force-dynamic";

export const metadata = publicMetadata(
  "/", "PartLink AI | Electronics Repair Workspace",
  "Identify electronics, review published compatibility evidence, compare supplier replies and prepare repair estimates.",
);

export default async function Page() {
  if (await currentAccount()) redirect("/account/workspace");
  return <Workspace catalogueContext={await readWorkspaceCatalogue()} />;
}
