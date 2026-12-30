ALTER TABLE `creature` ADD `preset` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `audit_recent` ON `audit_event` (`action`,`at`);