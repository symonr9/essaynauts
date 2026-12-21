"use client";

import Link from "next/link";
import { Message } from "@/ui/controls";
import { useResource } from "@/ui/use-resource";
import type { BackupStatus } from "../shared/backup";

/** Shown on Home only while daily backups are failing, so they never stop unnoticed. */
export function BackupNotice() {
  const { data } = useResource<BackupStatus>("/backup");
  if (!data?.daily?.problem) return null;
  return (
    <Message tone="warn">
      Your latest daily backup did not work. <Link href="/settings#backup">See why in Settings</Link>
    </Message>
  );
}
