import { redirect } from "next/navigation";

/** Prompts are part of My essays. Older links still lead there. */
export default function Page() {
  redirect("/essays?tab=prompt");
}
