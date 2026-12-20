CREATE TABLE `book_tag` (
	`tag_id` text NOT NULL,
	`book_id` text NOT NULL,
	PRIMARY KEY(`book_id`, `tag_id`),
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `book_tag_tag` ON `book_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `edition` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`book_id` text NOT NULL,
	`isbn` text,
	`binding` text,
	`publisher` text,
	`year` integer,
	`pages` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `edition_book` ON `edition` (`book_id`);--> statement-breakpoint
CREATE INDEX `edition_isbn` ON `edition` (`owner_id`,`isbn`);--> statement-breakpoint
CREATE TABLE `essay_book` (
	`essay_id` text NOT NULL,
	`book_id` text NOT NULL,
	`added_at` text NOT NULL,
	PRIMARY KEY(`essay_id`, `book_id`),
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `essay_book_book` ON `essay_book` (`book_id`);--> statement-breakpoint
CREATE TABLE `essay_note` (
	`essay_id` text NOT NULL,
	`note_id` text NOT NULL,
	PRIMARY KEY(`essay_id`, `note_id`),
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `essay_note_note` ON `essay_note` (`note_id`);--> statement-breakpoint
CREATE TABLE `essay_tag` (
	`tag_id` text NOT NULL,
	`essay_id` text NOT NULL,
	PRIMARY KEY(`essay_id`, `tag_id`),
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `essay_tag_tag` ON `essay_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `highlight` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`note_id` text NOT NULL,
	`note_revision` integer NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`text` text NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`unplaced` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `highlight_note` ON `highlight` (`note_id`);--> statement-breakpoint
CREATE TABLE `import_batch` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`state` text NOT NULL,
	`generation` integer NOT NULL,
	`exported_on` text,
	`careful` integer NOT NULL,
	`missing` integer NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`finished_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `import_batch_recent` ON `import_batch` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `import_link` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`source_key` text NOT NULL,
	`book_id` text NOT NULL,
	`edition_id` text NOT NULL,
	`applied` text NOT NULL,
	`declined` text NOT NULL,
	`exported_on` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`edition_id`) REFERENCES `edition`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_link_source` ON `import_link` (`owner_id`,`source_key`);--> statement-breakpoint
CREATE INDEX `import_link_book` ON `import_link` (`book_id`);--> statement-breakpoint
CREATE TABLE `import_row` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`line` integer NOT NULL,
	`shelf` text,
	`incoming` text,
	`proposal` text,
	`choice` text,
	`selected` integer NOT NULL,
	`target_revision` integer,
	`result` text,
	`book_id` text,
	`gained` integer DEFAULT 0 NOT NULL,
	`result_at` text,
	FOREIGN KEY (`batch_id`) REFERENCES `import_batch`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_row_line` ON `import_row` (`batch_id`,`line`);--> statement-breakpoint
CREATE TABLE `milestone` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`book_id` text NOT NULL,
	`kind` text NOT NULL,
	`seed` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`revealed_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `milestone_once` ON `milestone` (`book_id`,`kind`);--> statement-breakpoint
CREATE TABLE `note_book` (
	`note_id` text NOT NULL,
	`book_id` text NOT NULL,
	PRIMARY KEY(`note_id`, `book_id`),
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `note_book_book` ON `note_book` (`book_id`);--> statement-breakpoint
CREATE TABLE `note_revision` (
	`note_id` text NOT NULL,
	`revision` integer NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`note_id`, `revision`),
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `note_tag` (
	`tag_id` text NOT NULL,
	`note_id` text NOT NULL,
	PRIMARY KEY(`note_id`, `tag_id`),
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_tag_tag` ON `note_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `planet` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`book_id` text NOT NULL,
	`seed` text NOT NULL,
	`created_at` text NOT NULL,
	`revealed_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `planet_book` ON `planet` (`book_id`);--> statement-breakpoint
CREATE TABLE `tag` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tag_key` ON `tag` (`owner_id`,`key`);--> statement-breakpoint
DROP INDEX `note_recent`;--> statement-breakpoint
ALTER TABLE `note` ADD `commentary` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `note` ADD `edition_id` text REFERENCES edition(id);--> statement-breakpoint
ALTER TABLE `note` ADD `chapter` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `note` ADD `page` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `note` ADD `attribution` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `note` ADD `url` text;--> statement-breakpoint
ALTER TABLE `note` ADD `happened_on` text;--> statement-breakpoint
ALTER TABLE `note` ADD `trashed_at` text;--> statement-breakpoint
CREATE INDEX `note_source` ON `note` (`book_id`);--> statement-breakpoint
CREATE INDEX `note_recent` ON `note` (`owner_id`,`trashed_at`,`updated_at`);--> statement-breakpoint
ALTER TABLE `book` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `status` text DEFAULT 'unread' NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `rating` integer;--> statement-breakpoint
ALTER TABLE `book` ADD `started_on` text;--> statement-breakpoint
ALTER TABLE `book` ADD `finished_on` text;--> statement-breakpoint
ALTER TABLE `book` ADD `read_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `genre` text;--> statement-breakpoint
ALTER TABLE `book` ADD `description` text;--> statement-breakpoint
ALTER TABLE `book` ADD `reflection` text;--> statement-breakpoint
ALTER TABLE `book` ADD `preferred_edition_id` text;--> statement-breakpoint
ALTER TABLE `book` ADD `hidden_at` text;