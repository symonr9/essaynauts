ALTER TABLE `specimen` ADD `favorite` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `specimen` ADD `seen_at` text;--> statement-breakpoint
ALTER TABLE `wonder` ADD `favorite` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `wonder` ADD `seen_at` text;--> statement-breakpoint
UPDATE `specimen` SET `seen_at` = `found_at`;--> statement-breakpoint
UPDATE `wonder` SET `seen_at` = `found_at`;