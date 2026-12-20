CREATE TABLE `connection` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`pair` text NOT NULL,
	`note_id` text,
	`other_note_id` text,
	`essay_id` text,
	`other_essay_id` text,
	`subject_id` text,
	`other_subject_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connection_pair` ON `connection` (`owner_id`,`pair`);--> statement-breakpoint
CREATE INDEX `connection_note` ON `connection` (`note_id`);--> statement-breakpoint
CREATE INDEX `connection_other_note` ON `connection` (`other_note_id`);--> statement-breakpoint
CREATE INDEX `connection_essay` ON `connection` (`essay_id`);--> statement-breakpoint
CREATE INDEX `connection_other_essay` ON `connection` (`other_essay_id`);--> statement-breakpoint
CREATE INDEX `connection_subject` ON `connection` (`subject_id`);--> statement-breakpoint
CREATE INDEX `connection_other_subject` ON `connection` (`other_subject_id`);--> statement-breakpoint
CREATE TABLE `reflection` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`revision` integer NOT NULL,
	`claim` text NOT NULL,
	`question` text DEFAULT '' NOT NULL,
	`decision` text,
	`text` text NOT NULL,
	`subject_id` text,
	`note_id` text,
	`essay_id` text,
	`created_at` text NOT NULL,
	`corrected_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reflection_recent` ON `reflection` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reflection_subject` ON `reflection` (`subject_id`);--> statement-breakpoint
CREATE INDEX `reflection_note` ON `reflection` (`note_id`);--> statement-breakpoint
CREATE INDEX `reflection_essay` ON `reflection` (`essay_id`);--> statement-breakpoint
CREATE TABLE `reflection_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`reflection_id` text NOT NULL,
	`position` integer NOT NULL,
	`note_id` text,
	`note_revision` integer NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`reflection_id`) REFERENCES `reflection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reflection_evidence_owner` ON `reflection_evidence` (`reflection_id`,`position`);--> statement-breakpoint
CREATE INDEX `reflection_evidence_note` ON `reflection_evidence` (`note_id`);--> statement-breakpoint
CREATE TABLE `subject` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	`main_essay_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`main_essay_id`) REFERENCES `essay`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subject_key` ON `subject` (`owner_id`,`key`);