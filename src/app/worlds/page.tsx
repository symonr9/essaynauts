import { redirect } from "next/navigation";

/** Worlds are planets now. Older links still lead there. */
export default function Page() {
  redirect("/planets");
}
