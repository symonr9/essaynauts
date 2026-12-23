ALTER TABLE `reflection` ADD `from_anecdote` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `reflection` SET `from_anecdote` = 1 WHERE `note_id` IN (SELECT `id` FROM `note` WHERE `kind` = 'anecdote') OR `id` IN (SELECT `reflection_id` FROM `reflection_evidence` WHERE `note_id` IN (SELECT `id` FROM `note` WHERE `kind` = 'anecdote'));
