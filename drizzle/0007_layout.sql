ALTER TABLE `reader_settings` ADD `rail_collapsed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `sidebar_starts_open` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `book_changed` ON `book` (`owner_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `creature_waiting` ON `creature` (`owner_id`,`unlocked_at`);--> statement-breakpoint
CREATE INDEX `essay_started` ON `essay` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `note_started` ON `note` (`owner_id`,`created_at`);