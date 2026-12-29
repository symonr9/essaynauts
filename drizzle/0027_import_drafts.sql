CREATE TABLE `import_draft` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`text` text NOT NULL,
	`book` text,
	`sources` text,
	`answers` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `import_source` ADD `sorting` text;--> statement-breakpoint
ALTER TABLE `import_source` ADD `book_id` text;