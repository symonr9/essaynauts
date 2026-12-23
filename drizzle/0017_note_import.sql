CREATE TABLE `note_import` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`state` text NOT NULL,
	`generation` integer NOT NULL,
	`headings` integer NOT NULL,
	`quotes` integer NOT NULL,
	`undo` text,
	`recheck` integer DEFAULT false NOT NULL,
	`outcome` text,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`finished_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `note_import_recent` ON `note_import` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `note_import_file` (
	`batch_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`origin` text NOT NULL,
	`digest` text NOT NULL,
	`problem` text,
	`unfinished` integer DEFAULT false NOT NULL,
	`text` text,
	`remarks` text,
	PRIMARY KEY(`batch_id`, `position`),
	FOREIGN KEY (`batch_id`) REFERENCES `note_import`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_import_file_digest` ON `note_import_file` (`digest`);--> statement-breakpoint
CREATE TABLE `note_import_mark` (
	`owner_id` text NOT NULL,
	`exact` text NOT NULL,
	`words` text,
	`place` text,
	`batch_id` text NOT NULL,
	`note_id` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`owner_id`, `exact`),
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `note_import`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `note_import_mark_note` ON `note_import_mark` (`note_id`);--> statement-breakpoint
CREATE INDEX `note_import_mark_batch` ON `note_import_mark` (`batch_id`);--> statement-breakpoint
CREATE TABLE `note_import_row` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`position` integer NOT NULL,
	`file` integer NOT NULL,
	`line` integer NOT NULL,
	`kind` text NOT NULL,
	`work_id` text,
	`status` text NOT NULL,
	`out` integer NOT NULL,
	`edited` integer DEFAULT false NOT NULL,
	`known` text,
	`earlier_id` text,
	`read` text,
	`draft` text,
	`original` text,
	`before` text,
	`tags` text,
	`exact` text NOT NULL,
	`words` text,
	`place` text,
	FOREIGN KEY (`batch_id`) REFERENCES `note_import`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `note_import_row_position` ON `note_import_row` (`batch_id`,`position`);--> statement-breakpoint
CREATE INDEX `note_import_row_status` ON `note_import_row` (`batch_id`,`status`,`position`);--> statement-breakpoint
CREATE TABLE `note_import_work` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`key` text NOT NULL,
	`ref` text NOT NULL,
	`match` text NOT NULL,
	`candidates` text NOT NULL,
	`answer` text,
	`book_id` text,
	`hidden` integer DEFAULT false NOT NULL,
	`created` integer DEFAULT false NOT NULL,
	`before` text,
	FOREIGN KEY (`batch_id`) REFERENCES `note_import`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `note_import_work_key` ON `note_import_work` (`batch_id`,`key`);