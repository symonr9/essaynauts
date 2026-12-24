CREATE TABLE `import_source` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`place` integer NOT NULL,
	`title` text NOT NULL,
	`person` text NOT NULL,
	`show` text NOT NULL,
	`medium` text,
	`kind` text,
	`text` text NOT NULL,
	`lines` integer NOT NULL,
	`state` text NOT NULL,
	`problem` text,
	`proposal` text,
	`notes` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `import_source_place` ON `import_source` (`owner_id`,`place`);