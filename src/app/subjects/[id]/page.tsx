import type { Metadata } from "next";
import { SubjectPageView } from "@/features/connections/client/subject-page";

export const metadata: Metadata = { title: "Subject" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SubjectPageView key={id} id={id} />;
}
