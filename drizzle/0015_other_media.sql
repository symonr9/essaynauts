ALTER TABLE `book` ADD `medium` text DEFAULT 'book' NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `facts` text;--> statement-breakpoint
ALTER TABLE `book` ADD `cover_source` text;--> statement-breakpoint
ALTER TABLE `import_batch` ADD `source` text DEFAULT 'goodreads' NOT NULL;--> statement-breakpoint
ALTER TABLE `reader_settings` ADD `image_search` text DEFAULT 'google' NOT NULL;