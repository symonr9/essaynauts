CREATE TABLE `book` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`author` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `book_title` ON `book` (`owner_id`,`title`);--> statement-breakpoint
CREATE TABLE `creature` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`essay_id` text,
	`seed` text NOT NULL,
	`reserved_at` text NOT NULL,
	`unlocked_at` text,
	`context` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `creature_essay` ON `creature` (`essay_id`);--> statement-breakpoint
CREATE TABLE `essay` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`revision` integer NOT NULL,
	`content` text NOT NULL,
	`content_hash` text NOT NULL,
	`last_operation` text,
	`state` text NOT NULL,
	`type` text,
	`word_target` integer,
	`word_count` integer NOT NULL,
	`sidebar_open` integer NOT NULL,
	`created_at` text NOT NULL,
	`modified_at` text NOT NULL,
	`completed_at` text,
	`archived_at` text,
	`trashed_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `essay_recent` ON `essay` (`owner_id`,`trashed_at`,`archived_at`,`modified_at`);--> statement-breakpoint
CREATE TABLE `essay_citation` (
	`id` text PRIMARY KEY NOT NULL,
	`essay_id` text NOT NULL,
	`label` text NOT NULL,
	`note_id` text NOT NULL,
	`note_revision` integer NOT NULL,
	`book_id` text,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `essay_citation_label` ON `essay_citation` (`essay_id`,`label`);--> statement-breakpoint
CREATE TABLE `essay_image` (
	`essay_id` text NOT NULL,
	`file_name` text NOT NULL,
	PRIMARY KEY(`essay_id`, `file_name`),
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`file_name`) REFERENCES `image`(`file_name`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `image` (
	`file_name` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `note` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`revision` integer NOT NULL,
	`text` text NOT NULL,
	`book_id` text,
	`location` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `note_recent` ON `note` (`owner_id`,`kind`,`updated_at`);--> statement-breakpoint
CREATE TABLE `recovery_point` (
	`id` text PRIMARY KEY NOT NULL,
	`essay_id` text NOT NULL,
	`revision` integer NOT NULL,
	`reason` text NOT NULL,
	`title` text NOT NULL,
	`content` blob NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `recovery_point_recent` ON `recovery_point` (`essay_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `completion_minimum` integer DEFAULT 500 NOT NULL;