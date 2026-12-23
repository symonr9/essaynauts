import type { Metadata } from "next";
import { SpecimenPageView } from "@/features/worlds/client/specimen-page";

export const metadata: Metadata = { title: "Discovery" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SpecimenPageView key={id} id={id} />;
}
