-- Subjects are gone. Notes, essays and reflections stay, and so do the links between Notes and essays.
CREATE TABLE `__new_connection` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`pair` text NOT NULL,
	`note_id` text,
	`other_note_id` text,
	`essay_id` text,
	`other_essay_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_connection`("id", "owner_id", "pair", "note_id", "other_note_id", "essay_id", "other_essay_id", "created_at") SELECT "id", "owner_id", "pair", "note_id", "other_note_id", "essay_id", "other_essay_id", "created_at" FROM `connection`
WHERE `subject_id` IS NULL AND `other_subject_id` IS NULL;--> statement-breakpoint
DROP TABLE `connection`;--> statement-breakpoint
ALTER TABLE `__new_connection` RENAME TO `connection`;--> statement-breakpoint
CREATE UNIQUE INDEX `connection_pair` ON `connection` (`owner_id`,`pair`);--> statement-breakpoint
CREATE INDEX `connection_note` ON `connection` (`note_id`);--> statement-breakpoint
CREATE INDEX `connection_other_note` ON `connection` (`other_note_id`);--> statement-breakpoint
CREATE INDEX `connection_essay` ON `connection` (`essay_id`);--> statement-breakpoint
CREATE INDEX `connection_other_essay` ON `connection` (`other_essay_id`);--> statement-breakpoint
CREATE TABLE `__new_reflection` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`revision` integer NOT NULL,
	`claim` text NOT NULL,
	`question` text DEFAULT '' NOT NULL,
	`decision` text,
	`text` text NOT NULL,
	`note_id` text,
	`essay_id` text,
	`from_anecdote` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`corrected_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_reflection`("id", "owner_id", "revision", "claim", "question", "decision", "text", "note_id", "essay_id", "from_anecdote", "created_at", "corrected_at") SELECT "id", "owner_id", "revision", "claim", "question", "decision", "text", "note_id", "essay_id", "from_anecdote", "created_at", "corrected_at" FROM `reflection`;--> statement-breakpoint
DROP TABLE `reflection`;--> statement-breakpoint
ALTER TABLE `__new_reflection` RENAME TO `reflection`;--> statement-breakpoint
CREATE INDEX `reflection_recent` ON `reflection` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reflection_note` ON `reflection` (`note_id`);--> statement-breakpoint
CREATE INDEX `reflection_essay` ON `reflection` (`essay_id`);--> statement-breakpoint
DROP TABLE `subject`;
