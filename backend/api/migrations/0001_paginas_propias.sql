CREATE TABLE "sites" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" integer NOT NULL,
	"files" integer NOT NULL,
	"start" text NOT NULL,
	"php" boolean NOT NULL,
	"personal" boolean NOT NULL,
	"warnings" jsonb NOT NULL,
	"sha256" text NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_orgId_id_unique" UNIQUE("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "sites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "kind" text;--> statement-breakpoint
-- Los retos que ya existían: el tipo sale de lo que tenían.
UPDATE "challenges" SET "kind" = CASE
	WHEN "template" IS NOT NULL THEN 'template'
	WHEN "connection_info" <> '' THEN 'server'
	ELSE 'question'
END;--> statement-breakpoint
ALTER TABLE "challenges" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_org_id_site_id_sites_org_id_id_fk" FOREIGN KEY ("org_id","site_id") REFERENCES "public"."sites"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "challenges_site_id_index" ON "challenges" USING btree ("site_id");--> statement-breakpoint
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_template_kind" CHECK (("challenges"."kind" = 'template') = ("challenges"."template" is not null));--> statement-breakpoint
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_site_kind" CHECK ("challenges"."site_id" is null or "challenges"."kind" = 'site');--> statement-breakpoint
CREATE POLICY "own_organization" ON "sites" AS PERMISSIVE FOR ALL TO public USING (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid)) WITH CHECK (org_id = (select nullif(current_setting('app.org_id', true), '')::uuid));