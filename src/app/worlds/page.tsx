import { redirect } from "next/navigation";

/** Worlds are part of the library. Older links still lead there. */
export default function Page() {
  redirect("/library");
}
