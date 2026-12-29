CREATE TABLE scores (week INTEGER NOT NULL, nick TEXT NOT NULL, name TEXT NOT NULL, owner TEXT NOT NULL, score INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (week,nick), UNIQUE(week,owner));
--> statement-breakpoint
CREATE INDEX ranking ON scores(week,score DESC,updated);
