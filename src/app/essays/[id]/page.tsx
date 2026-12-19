import type { Metadata } from "next";
import { EssayEditor } from "@/features/essays/client/essay-editor";

export const metadata: Metadata = { title: "Essay" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EssayEditor key={id} id={id} />;
}
