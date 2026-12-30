-- Planets stop belonging to one work each. Every planet and find stays, with its home, and what is already here counts as counted.
CREATE TABLE `earning` (
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`find_id` text,
	`waits` integer DEFAULT false NOT NULL,
	`counted_at` text NOT NULL,
	PRIMARY KEY(`kind`, `item_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `earning_find` ON `earning` (`find_id`);--> statement-breakpoint
CREATE INDEX `earning_waits` ON `earning` (`owner_id`) WHERE "earning"."waits" = 1;--> statement-breakpoint
CREATE TABLE `planet_source` (
	`planet_id` text NOT NULL,
	`book_id` text NOT NULL,
	`added_at` text NOT NULL,
	PRIMARY KEY(`planet_id`, `book_id`),
	FOREIGN KEY (`planet_id`) REFERENCES `planet`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `planet_source_book` ON `planet_source` (`book_id`);--> statement-breakpoint
CREATE TABLE `plant` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`book_id` text,
	`seed` text NOT NULL,
	`goal` integer NOT NULL,
	`notes` integer NOT NULL,
	`recipe` text,
	`import_id` text,
	`planted_at` text NOT NULL,
	`grown_at` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `plant_work` ON `plant` (`owner_id`,`book_id`,`grown_at`);--> statement-breakpoint
CREATE INDEX `plant_growing` ON `plant` (`owner_id`,`planted_at`) WHERE "plant"."grown_at" is null;--> statement-breakpoint
CREATE TABLE `__new_planet` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`seed` text NOT NULL,
	`name` text,
	`nickname` text DEFAULT '' NOT NULL,
	`favorite` integer DEFAULT false NOT NULL,
	`stage` integer DEFAULT 0 NOT NULL,
	`grows_from` text NOT NULL,
	`moons` integer DEFAULT 0 NOT NULL,
	`import_id` text,
	`created_at` text NOT NULL,
	`revealed_at` text,
	`seen_at` text,
	`recipe` text,
	`influence` text,
	`forming_since` text,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_planet`("id", "owner_id", "seed", "stage", "grows_from", "moons", "created_at", "revealed_at", "seen_at", "recipe", "influence", "forming_since")
SELECT p."id", p."owner_id", p."seed",
	CASE WHEN EXISTS (SELECT 1 FROM `milestone` m WHERE m.`book_id` = p.`book_id` AND m.`kind` = 'finished' AND m.`revealed_at` IS NOT NULL) THEN 2
		WHEN EXISTS (SELECT 1 FROM `milestone` m WHERE m.`book_id` = p.`book_id` AND m.`revealed_at` IS NOT NULL) THEN 1 ELSE 0 END,
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
	coalesce((SELECT min(6, (e.`pages` + 249) / 250) FROM `book` b JOIN `edition` e ON e.`id` = b.`preferred_edition_id` WHERE b.`id` = p.`book_id`), 0),
	p."created_at", p."revealed_at", p."revealed_at", p."recipe", p."influence", p."forming_since"
FROM `planet` p;--> statement-breakpoint
INSERT INTO `planet_source`("planet_id", "book_id", "added_at") SELECT "id", "book_id", "created_at" FROM `planet`;--> statement-breakpoint
DROP TABLE `planet`;--> statement-breakpoint
ALTER TABLE `__new_planet` RENAME TO `planet`;--> statement-breakpoint
CREATE INDEX `planet_found` ON `planet` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `planet_unseen` ON `planet` (`owner_id`) WHERE "planet"."seen_at" is null;--> statement-breakpoint
CREATE INDEX `planet_import` ON `planet` (`import_id`) WHERE "planet"."import_id" is not null;--> statement-breakpoint
CREATE INDEX `planet_forming` ON `planet` (`owner_id`,`forming_since`) WHERE "planet"."forming_since" is not null;--> statement-breakpoint
DROP INDEX `specimen_offer`;--> statement-breakpoint
DROP INDEX `specimen_need`;--> statement-breakpoint
ALTER TABLE `specimen` ADD `planet_id` text REFERENCES planet(id);--> statement-breakpoint
ALTER TABLE `specimen` ADD `placed_at` text;--> statement-breakpoint
CREATE INDEX `specimen_home` ON `specimen` (`planet_id`,`placed_at`);--> statement-breakpoint
CREATE INDEX `specimen_unseen` ON `specimen` (`owner_id`) WHERE "specimen"."seen_at" is null;--> statement-breakpoint
CREATE INDEX `specimen_book` ON `specimen` (`book_id`);--> statement-breakpoint
CREATE INDEX `specimen_offer` ON `specimen` (`planet_id`,`offers`,`id`);--> statement-breakpoint
CREATE INDEX `specimen_need` ON `specimen` (`planet_id`,`needs`,`id`);--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `works_per_planet` integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `notes_per_plant` integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `planet_capacity` integer DEFAULT 12 NOT NULL;--> statement-breakpoint
UPDATE `specimen` SET `planet_id` = (SELECT `planet_id` FROM `planet_source` WHERE `planet_source`.`book_id` = `specimen`.`book_id`);--> statement-breakpoint
UPDATE `specimen` SET `placed_at` = `found_at` WHERE `planet_id` IS NOT NULL;--> statement-breakpoint
UPDATE `planet` SET `revealed_at` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE `revealed_at` IS NULL AND `id` IN (SELECT `planet_id` FROM `specimen` WHERE `planet_id` IS NOT NULL);--> statement-breakpoint
INSERT INTO `earning`("kind", "item_id", "owner_id", "find_id", "counted_at")
SELECT 'work', b.`id`, b.`owner_id`, s.`planet_id`, b.`created_at` FROM `book` b LEFT JOIN `planet_source` s ON s.`book_id` = b.`id`
WHERE s.`planet_id` IS NOT NULL OR b.`medium` <> 'article' OR b.`status` <> 'unread';--> statement-breakpoint
INSERT INTO `earning`("kind", "item_id", "owner_id", "counted_at") SELECT 'note', `id`, `owner_id`, `created_at` FROM `note`;