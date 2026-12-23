import type { Metadata } from "next";
import { Tour } from "../shell/tour";

export const metadata: Metadata = { title: "Welcome" };

export default function Page() {
  return <Tour />;
}
