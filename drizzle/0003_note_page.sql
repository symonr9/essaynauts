-- Keep what earlier versions stored as one location. The page field shows it exactly as a reader would type it.
UPDATE `note` SET `page` = CASE WHEN `location` LIKE 'p. %' THEN substr(`location`, 4) ELSE `location` END;--> statement-breakpoint
ALTER TABLE `note` DROP COLUMN `location`;--> statement-breakpoint
-- Every book has one world. Books from earlier versions receive theirs here.
INSERT INTO `planet` (`id`, `owner_id`, `book_id`, `seed`, `created_at`, `revealed_at`)
SELECT lower(hex(randomblob(16))), `owner_id`, `id`, lower(hex(randomblob(16))), `created_at`, `created_at` FROM `book`
WHERE `id` NOT IN (SELECT `book_id` FROM `planet`);
