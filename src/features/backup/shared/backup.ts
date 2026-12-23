import { z } from "zod";

export const BACKUP_EXTENSION = ".essaynauts";
/** Daily backups kept in the chosen folder. */
export const DAILY_KEPT = 7;
/** Libraries kept aside by a restore. */
export const EARLIER_KEPT = 3;

export interface LibraryCounts {
  books: number;
  notes: number;
  essays: number;
  images: number;
}

export interface PreparedBackup {
  id: string;
  /** Pictures whose files were already missing or damaged in this library. */
  missing: number;
}

/** A backup that passed every check and waits for the reader's yes. */
export interface CheckedRestore {
  id: string;
  madeAt: string;
  backup: LibraryCounts;
  current: LibraryCounts;
  missing: number;
}

export interface DailyStatus {
  folder: string;
  /** When the last daily backup was finished. */
  lastAt: string | null;
  /** Why the latest try failed, in words for the reader. Null after a success. */
  problem: string | null;
  missing: number;
}

export interface BackupStatus {
  daily: DailyStatus | null;
  /** A folder to offer when daily backups are off. */
  suggested: string;
  /** Libraries that a restore replaced, newest first. */
  earlier: { name: string; madeAt: string }[];
}

export const dailyInput = z.strictObject({ folder: z.string().trim().min(1).max(500).nullable() });
export const earlierInput = z.strictObject({ name: z.string().max(100) });
