ALTER TABLE `mesocycles` ADD `target_rir` integer DEFAULT 2 NOT NULL;
--> statement-breakpoint
CREATE TABLE `__new_workout_day_status` (
	`mesocycle_id` text NOT NULL,
	`week` text NOT NULL,
	`day_id` text NOT NULL,
	`status` text NOT NULL,
	`total_exercises` integer NOT NULL,
	`completed_exercises` integer NOT NULL,
	`completed_at` text NOT NULL,
	PRIMARY KEY(`mesocycle_id`, `week`, `day_id`),
	FOREIGN KEY (`mesocycle_id`) REFERENCES `mesocycles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_workout_day_status`("mesocycle_id", "week", "day_id", "status", "total_exercises", "completed_exercises", "completed_at")
SELECT (SELECT `id` FROM `mesocycles` ORDER BY rowid LIMIT 1), "week", "day_id", "status", "total_exercises", "completed_exercises", "completed_at"
FROM `workout_day_status`
WHERE EXISTS (SELECT 1 FROM `mesocycles`);
--> statement-breakpoint
DROP TABLE `workout_day_status`;
--> statement-breakpoint
ALTER TABLE `__new_workout_day_status` RENAME TO `workout_day_status`;
