import type { Metadata } from "next";
import { Suspense } from "react";
import { NewEssay } from "@/features/essays/client/essays-page";

export const metadata: Metadata = { title: "New essay" };

export default function Page() {
  return (
    <Suspense>
      <NewEssay />
    </Suspense>
  );
}
