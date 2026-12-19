import type { Metadata } from "next";
import { SettingsPage } from "@/features/settings/client/settings-page";
import { StorageCheckPanel } from "@/features/storage-check/client/storage-check-panel";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <>
      <SettingsPage />
      <StorageCheckPanel />
    </>
  );
}
