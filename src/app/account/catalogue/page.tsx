import type { Metadata } from "next";
import { assistantTrainingFixturesEnabled } from "../../../assistant/training";
import { requireAccount } from "../../../auth/server";
import { CatalogAI } from "../../../components/catalogai";

export const metadata: Metadata = { title: "CatalogAI | PartLink AI" };

export default async function CataloguePage() {
  const { user } = await requireAccount();
  return <CatalogAI owner={user.id} training={assistantTrainingFixturesEnabled()} />;
}
