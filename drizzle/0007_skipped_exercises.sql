CREATE TABLE `skipped_exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`workout_session_id` text NOT NULL,
	`exercise_name` text NOT NULL,
	`reason` text NOT NULL,
	FOREIGN KEY (`workout_session_id`) REFERENCES `workout_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `workout_day_status` ADD `skipped_exercises` integer DEFAULT 0 NOT NULL;
