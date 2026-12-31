-- Planets get a log, finds get friends and creatures get forms. Nothing that is here changes.
CREATE TABLE `bond` (
	`one_id` text NOT NULL,
	`other_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`meetings` integer NOT NULL,
	`last_at` text NOT NULL,
	`friends_at` text,
	PRIMARY KEY(`one_id`, `other_id`),
	FOREIGN KEY (`one_id`) REFERENCES `specimen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_id`) REFERENCES `specimen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `bond_other` ON `bond` (`other_id`);--> statement-breakpoint
CREATE TABLE `planet_event` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`planet_id` text NOT NULL,
	`at` text NOT NULL,
	`kind` text NOT NULL,
	`big` integer DEFAULT false NOT NULL,
	`line` text NOT NULL,
	`one_id` text,
	`other_id` text,
	`book_id` text,
	`form` integer,
	`waits` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`planet_id`) REFERENCES `planet`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`one_id`) REFERENCES `specimen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`other_id`) REFERENCES `specimen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `event_recent` ON `planet_event` (`planet_id`,`at`,`id`);--> statement-breakpoint
CREATE INDEX `event_big` ON `planet_event` (`owner_id`,`at`) WHERE "planet_event"."big" = 1;--> statement-breakpoint
CREATE INDEX `event_one` ON `planet_event` (`one_id`,`at`);--> statement-breakpoint
CREATE INDEX `event_other` ON `planet_event` (`other_id`,`at`);--> statement-breakpoint
CREATE INDEX `event_book` ON `planet_event` (`book_id`);--> statement-breakpoint
CREATE INDEX `event_waits` ON `planet_event` (`owner_id`) WHERE "planet_event"."waits" = 1;--> statement-breakpoint
CREATE TABLE `specimen_form` (
	`specimen_id` text NOT NULL,
	`number` integer NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`signature` text NOT NULL,
	`recipe` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`specimen_id`, `number`),
	FOREIGN KEY (`specimen_id`) REFERENCES `specimen`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `form_signature` ON `specimen_form` (`owner_id`,`signature`);--> statement-breakpoint
CREATE UNIQUE INDEX `form_name` ON `specimen_form` (`owner_id`,`name`);--> statement-breakpoint
ALTER TABLE `planet` ADD `lived_to` text;--> statement-breakpoint
ALTER TABLE `planet` ADD `marks` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `planet_life` text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `life_since` text;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `evolves` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `specimen` ADD `form` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `specimen` ADD `held` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `specimen` ADD `evolved_at` text;--> statement-breakpoint
ALTER TABLE `specimen` ADD `evolving` text;--> statement-breakpoint
CREATE INDEX `specimen_evolving` ON `specimen` (`owner_id`) WHERE "specimen"."evolving" is not null;
