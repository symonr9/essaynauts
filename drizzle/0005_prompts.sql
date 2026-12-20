CREATE TABLE `essay_prompt` (
	`essay_id` text PRIMARY KEY NOT NULL,
	`prompt_key` text NOT NULL,
	`text` text NOT NULL,
	`note_id` text,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `essay_prompt_note` ON `essay_prompt` (`note_id`);--> statement-breakpoint
CREATE TABLE `prompt_state` (
	`owner_id` text NOT NULL,
	`prompt_key` text NOT NULL,
	`turn` integer NOT NULL,
	`dismissed` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `prompt_key`),
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `saved_prompt` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`prompt_key` text NOT NULL,
	`text` text NOT NULL,
	`note_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `saved_prompt_recent` ON `saved_prompt` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `saved_prompt_note` ON `saved_prompt` (`note_id`);--> statement-breakpoint
CREATE TABLE `saved_prompt_book` (
	`prompt_id` text NOT NULL,
	`book_id` text NOT NULL,
	PRIMARY KEY(`prompt_id`, `book_id`),
	FOREIGN KEY (`prompt_id`) REFERENCES `saved_prompt`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `saved_prompt_book_book` ON `saved_prompt_book` (`book_id`);