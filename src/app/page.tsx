import { redirect } from "next/navigation";
import { currentAccount } from "../auth/server";
import { Workspace } from "../components/workspace";
import { publicMetadata } from "./seo";

export const metadata = publicMetadata(
  "/", "PartLink AI | Electronics Repair Workspace",
  "Try a browser-based repair workflow for identifying devices, checking component fit, comparing entered supplier offers and estimating repair costs with a synthetic demo catalogue.",
);

export default async function Page() {
  if (await currentAccount()) redirect("/account/workspace");
  return <Workspace />;
}
