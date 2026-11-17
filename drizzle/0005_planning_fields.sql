ALTER TABLE `mesocycles` ADD `split_strategy` text DEFAULT 'Full Body' NOT NULL;
--> statement-breakpoint
ALTER TABLE `mesocycles` ADD `sessions_per_week` integer DEFAULT 4 NOT NULL;
--> statement-breakpoint
ALTER TABLE `mesocycles` ADD `volume_preset` text DEFAULT 'Hypertrophy' NOT NULL;
--> statement-breakpoint
ALTER TABLE `mesocycles` ADD `exercise_ids` text;
--> statement-breakpoint
ALTER TABLE `planned_sessions` ADD `focus` text;
--> statement-breakpoint
ALTER TABLE `planned_exercises` ADD `original_exercise_id` text;
--> statement-breakpoint
ALTER TABLE `planned_exercises` ADD `prescription` text;
