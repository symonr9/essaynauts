CREATE TABLE `specimen` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`book_id` text,
	`tier` text NOT NULL,
	`name` text NOT NULL,
	`signature` text NOT NULL,
	`offers` text NOT NULL,
	`needs` text NOT NULL,
	`recipe` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`nickname` text DEFAULT '' NOT NULL,
	`observation` text DEFAULT '' NOT NULL,
	`found_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `specimen_signature` ON `specimen` (`owner_id`,`signature`);--> statement-breakpoint
CREATE UNIQUE INDEX `specimen_name` ON `specimen` (`owner_id`,`name`);--> statement-breakpoint
CREATE INDEX `specimen_found` ON `specimen` (`owner_id`,`found_at`);--> statement-breakpoint
CREATE INDEX `specimen_offer` ON `specimen` (`book_id`,`offers`,`id`);--> statement-breakpoint
CREATE INDEX `specimen_need` ON `specimen` (`book_id`,`needs`,`id`);--> statement-breakpoint
ALTER TABLE `book` ADD `series` text;--> statement-breakpoint
ALTER TABLE `book` ADD `series_place` real;--> statement-breakpoint
CREATE INDEX `book_series` ON `book` (`owner_id`,`series`,`series_place`);--> statement-breakpoint
ALTER TABLE `edition` ADD `contents` text;--> statement-breakpoint
ALTER TABLE `planet` ADD `recipe` text;--> statement-breakpoint
ALTER TABLE `planet` ADD `influence` text;