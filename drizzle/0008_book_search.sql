ALTER TABLE `book` ADD `cover_file` text;--> statement-breakpoint
ALTER TABLE `book` ADD `lookup_key` text;--> statement-breakpoint
CREATE INDEX `book_lookup` ON `book` (`owner_id`,`lookup_key`);--> statement-breakpoint
CREATE INDEX `book_cover` ON `book` (`cover_file`);--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `book_search` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `lookup_contact` text;