ALTER TABLE `import_source` ADD `is_alone` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `import_source` ADD `added` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `import_source` ADD `editor` text;