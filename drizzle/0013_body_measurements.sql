CREATE TABLE `body_measurements` (
	`date` text NOT NULL,
	`place` text NOT NULL,
	`value_cm` real NOT NULL,
	PRIMARY KEY(`date`, `place`)
);
