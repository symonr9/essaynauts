import type { Metadata } from "next";
import { ExamplePage } from "@/app/shell/example";

export const metadata: Metadata = { title: "Guided example" };

export default function Page() {
  return <ExamplePage />;
}
