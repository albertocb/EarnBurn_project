CREATE TABLE `discomfort_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`workout_session_id` text NOT NULL,
	`kind` text NOT NULL,
	`exercise_name` text,
	`region` text NOT NULL,
	`side` text,
	`spot` text,
	`intensity` text,
	`eased_with_warmup` integer,
	`trend` text,
	`next_morning` text,
	`note` text,
	FOREIGN KEY (`workout_session_id`) REFERENCES `workout_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
