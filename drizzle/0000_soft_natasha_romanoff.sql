CREATE TABLE "audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" text NOT NULL,
	"requested_url" text NOT NULL,
	"final_url" text,
	"user_agent" text NOT NULL,
	"render_mode" text DEFAULT 'static' NOT NULL,
	"status" text NOT NULL,
	"error_code" text,
	"error_message" text,
	"score" integer,
	"score_breakdown" jsonb,
	"raw_facts" jsonb,
	"findings" jsonb,
	"engine_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" text NOT NULL,
	"google_account_email" text NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"access_token_enc" text,
	"token_expires_at" timestamp with time zone,
	"scope" text NOT NULL,
	"status" text DEFAULT 'connected' NOT NULL,
	"last_refresh_at" timestamp with time zone,
	"last_error" text,
	"refresh_lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_daily_totals" (
	"property_id" uuid NOT NULL,
	"date" date NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"ctr" numeric(7, 4) DEFAULT '0' NOT NULL,
	"position" numeric(7, 2) DEFAULT '0' NOT NULL,
	CONSTRAINT "gsc_daily_totals_property_id_date_pk" PRIMARY KEY("property_id","date")
);
--> statement-breakpoint
CREATE TABLE "gsc_properties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"site_url" text NOT NULL,
	"permission_level" text NOT NULL,
	"kind" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_sync_error" text
);
--> statement-breakpoint
CREATE TABLE "gsc_query_page_cache" (
	"property_id" uuid NOT NULL,
	"page" text NOT NULL,
	"range_start" date NOT NULL,
	"range_end" date NOT NULL,
	"payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gsc_query_page_cache_property_id_page_range_start_range_end_pk" PRIMARY KEY("property_id","page","range_start","range_end")
);
--> statement-breakpoint
CREATE TABLE "rate_limit_hits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rate_limit_key" text NOT NULL,
	"bucket" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"via_share_link" boolean DEFAULT false NOT NULL,
	"viewer_ip_hash" text,
	"user_agent" text,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_id" uuid NOT NULL,
	"visitor_id" text NOT NULL,
	"share_token" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seranking_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" text NOT NULL,
	"api_key_enc" text NOT NULL,
	"status" text DEFAULT 'connected' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seranking_keyword_positions" (
	"project_id" uuid NOT NULL,
	"date" date NOT NULL,
	"keyword" text NOT NULL,
	"search_engine" text NOT NULL,
	"device" text NOT NULL,
	"position" integer,
	"url" text,
	"search_volume" integer,
	CONSTRAINT "seranking_keyword_positions_project_id_date_keyword_search_engine_device_pk" PRIMARY KEY("project_id","date","keyword","search_engine","device")
);
--> statement-breakpoint
CREATE TABLE "seranking_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"seranking_site_id" text NOT NULL,
	"domain" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_sync_error" text
);
--> statement-breakpoint
ALTER TABLE "gsc_daily_totals" ADD CONSTRAINT "gsc_daily_totals_property_id_gsc_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."gsc_properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_properties" ADD CONSTRAINT "gsc_properties_connection_id_gsc_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."gsc_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_query_page_cache" ADD CONSTRAINT "gsc_query_page_cache_property_id_gsc_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."gsc_properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_views" ADD CONSTRAINT "report_views_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seranking_keyword_positions" ADD CONSTRAINT "seranking_keyword_positions_project_id_seranking_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."seranking_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seranking_projects" ADD CONSTRAINT "seranking_projects_connection_id_seranking_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."seranking_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audits_visitor_created_idx" ON "audits" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE INDEX "audits_requested_url_idx" ON "audits" USING btree ("requested_url");--> statement-breakpoint
CREATE UNIQUE INDEX "gsc_properties_connection_site_idx" ON "gsc_properties" USING btree ("connection_id","site_url");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_limit_key_bucket_window_idx" ON "rate_limit_hits" USING btree ("rate_limit_key","bucket","window_start");--> statement-breakpoint
CREATE INDEX "report_views_report_idx" ON "report_views" USING btree ("report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_share_token_idx" ON "reports" USING btree ("share_token");--> statement-breakpoint
CREATE INDEX "reports_visitor_created_idx" ON "reports" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "seranking_projects_connection_site_idx" ON "seranking_projects" USING btree ("connection_id","seranking_site_id");