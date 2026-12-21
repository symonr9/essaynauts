CREATE TABLE `wonder` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`book_id` text NOT NULL,
	`other_book_id` text,
	`reflection_id` text,
	`essay_id` text,
	`name` text NOT NULL,
	`recipe` text NOT NULL,
	`found_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`other_book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reflection_id`) REFERENCES `reflection`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wonder_artifact` ON `wonder` (`book_id`) WHERE "wonder"."kind" = 'artifact';--> statement-breakpoint
CREATE UNIQUE INDEX `wonder_pair` ON `wonder` (`book_id`,`other_book_id`) WHERE "wonder"."kind" = 'celestial';--> statement-breakpoint
CREATE UNIQUE INDEX `wonder_essay` ON `wonder` (`essay_id`);--> statement-breakpoint
CREATE INDEX `wonder_reflection` ON `wonder` (`reflection_id`);--> statement-breakpoint
CREATE INDEX `wonder_other_book` ON `wonder` (`other_book_id`);--> statement-breakpoint
CREATE INDEX `wonder_found` ON `wonder` (`owner_id`,`found_at`);