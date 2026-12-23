ALTER TABLE `book` ADD `url` text;--> statement-breakpoint
CREATE INDEX `book_url` ON `book` (`owner_id`,`url`);