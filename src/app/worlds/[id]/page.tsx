import type { Metadata } from "next";
import { WorldPageView } from "@/features/worlds/client/world-page";

export const metadata: Metadata = { title: "World" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorldPageView key={id} id={id} />;
}
