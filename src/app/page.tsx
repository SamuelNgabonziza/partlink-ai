import { redirect } from "next/navigation";
import { currentAccount } from "../auth/server";
import { Workspace } from "../components/workspace";

export default async function Page() {
  if (await currentAccount()) redirect("/account/workspace");
  return <Workspace />;
}
