import type { Metadata } from "next";
import { SettingsPage } from "@/features/settings/client/settings-page";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <SettingsPage />;
}
