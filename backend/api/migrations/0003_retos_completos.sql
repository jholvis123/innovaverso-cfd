CREATE TABLE "challenge_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"challenge_id" uuid NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "challenge_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "challenge_ratings" (
	"org_id" uuid NOT NULL,
	"challenge_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"positive" boolean NOT NULL,
	"comment" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "challenge_ratings_challenge_id_membership_id_pk" PRIMARY KEY("challenge_id","membership_id")
);
--> statement-breakpoint
ALTER TABLE "challenge_ratings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "module_divisions" (
	"org_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"division_id" uuid NOT NULL,
	CONSTRAINT "module_divisions_module_id_division_id_pk" PRIMARY KEY("module_id","division_id")
);
--> statement-breakpoint
ALTER TABLE "module_divisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "modules" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"restricted" boolean NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "modules_orgId_eventId_id_unique" UNIQUE("org_id","event_id","id")
);
--> statement-breakpoint
ALTER TABLE "modules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "submission_reviews" (
	"org_id" uuid NOT NULL,
	"submission_id" uuid PRIMARY KEY NOT NULL,
	"verdict" text NOT NULL,
	"reviewer" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "submission_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "challenge_hints" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "solve_rule" text DEFAULT 'any' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "hints_in_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "module_id" uuid;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "publish_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "next_id" uuid;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "solution" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "solution_time" text DEFAULT 'never' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "topics" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "credit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "show_submissions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "retry_minutes" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ratings" text DEFAULT 'private' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenge_notes" ADD CONSTRAINT "challenge_notes_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_notes" ADD CONSTRAINT "challenge_notes_org_id_challenge_id_challenges_org_id_id_fk" FOREIGN KEY ("org_id","challenge_id") REFERENCES "public"."challenges"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_ratings" ADD CONSTRAINT "challenge_ratings_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_ratings" ADD CONSTRAINT "challenge_ratings_org_id_challenge_id_challenges_org_id_id_fk" FOREIGN KEY ("org_id","challenge_id") REFERENCES "public"."challenges"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_ratings" ADD CONSTRAINT "challenge_ratings_org_id_membership_id_memberships_org_id_id_fk" FOREIGN KEY ("org_id","membership_id") REFERENCES "public"."memberships"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_divisions" ADD CONSTRAINT "module_divisions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_divisions" ADD CONSTRAINT "module_divisions_org_id_event_id_module_id_modules_org_id_event_id_id_fk" FOREIGN KEY ("org_id","event_id","module_id") REFERENCES "public"."modules"("org_id","event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_divisions" ADD CONSTRAINT "module_divisions_org_id_event_id_division_id_divisions_org_id_event_id_id_fk" FOREIGN KEY ("org_id","event_id","division_id") REFERENCES "public"."divisions"("org_id","event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_org_id_event_id_events_org_id_id_fk" FOREIGN KEY ("org_id","event_id") REFERENCES "public"."events"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_reviews" ADD CONSTRAINT "submission_reviews_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_orgId_id_unique" UNIQUE("org_id","id");--> statement-breakpoint
ALTER TABLE "submission_reviews" ADD CONSTRAINT "submission_reviews_org_id_submission_id_submissions_org_id_id_fk" FOREIGN KEY ("org_id","submission_id") REFERENCES "public"."submissions"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "challenge_notes_challenge_id_index" ON "challenge_notes" USING btree ("challenge_id");--> statement-breakpoint
CREATE INDEX "challenge_ratings_membership_id_index" ON "challenge_ratings" USING btree ("membership_id");--> statement-breakpoint
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_org_id_event_id_module_id_modules_org_id_event_id_id_fk" FOREIGN KEY ("org_id","event_id","module_id") REFERENCES "public"."modules"("org_id","event_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_org_id_event_id_next_id_challenges_org_id_event_id_id_fk" FOREIGN KEY ("org_id","event_id","next_id") REFERENCES "public"."challenges"("org_id","event_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "challenges_module_id_index" ON "challenges" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "challenges_next_id_index" ON "challenges" USING btree ("next_id");--> statement-breakpoint
CREATE POLICY "own_organization" ON "challenge_notes" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "own_organization" ON "challenge_ratings" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "own_organization" ON "module_divisions" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "own_organization" ON "modules" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "own_organization" ON "submission_reviews" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));--> statement-breakpoint
-- Las respuestas que ya se habían dado por buenas a mano: antes solo se notaba en el acierto.
INSERT INTO "submission_reviews" ("org_id", "submission_id", "verdict", "reviewer", "created_at")
SELECT solve."org_id", solve."submission_id", 'accepted', 'La organización', solve."created_at"
FROM "solves" solve
JOIN "submissions" sent ON sent."id" = solve."submission_id"
WHERE NOT sent."correct";