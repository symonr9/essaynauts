import { redirect } from "next/navigation";

/** Subjects are part of Notes. Older links still lead there. */
export default function Page() {
  redirect("/notes?tab=subjects");
}
