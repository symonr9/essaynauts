ALTER TABLE `planet` ADD `forming_since` text;--> statement-breakpoint
CREATE INDEX `planet_forming` ON `planet` (`owner_id`,`forming_since`) WHERE "planet"."forming_since" is not null;