CREATE TYPE "public"."coupon_import_status" AS ENUM('PENDING', 'VALIDATING', 'VALID', 'INVALID', 'IMPORTED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."coupon_status" AS ENUM('ACTIVE', 'INACTIVE', 'DISQUALIFIED');--> statement-breakpoint
CREATE TYPE "public"."draw_session_status" AS ENUM('OPEN', 'CLOSED', 'ABORTED');--> statement-breakpoint
CREATE TYPE "public"."draw_status" AS ENUM('REQUESTED', 'SELECTED', 'CONFIRMED', 'REJECTED', 'FINALIZED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."draw_strategy" AS ENUM('RANDOM', 'HYBRID');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('DRAFT', 'READY', 'LOCKED', 'RUNNING', 'COMPLETED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."prize_status" AS ENUM('ACTIVE', 'INACTIVE', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."winner_status" AS ENUM('CONFIRMED', 'VOID');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"actor_id" uuid,
	"action" varchar(120) NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"entity_id" uuid,
	"before_json" jsonb,
	"after_json" jsonb,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coupon_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"filename" varchar(255) NOT NULL,
	"status" "coupon_import_status" DEFAULT 'PENDING' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"valid_rows" integer DEFAULT 0 NOT NULL,
	"invalid_rows" integer DEFAULT 0 NOT NULL,
	"checksum" varchar(128),
	"validation_report" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"coupon_number" varchar(128) NOT NULL,
	"normalized_number" varchar(128) NOT NULL,
	"holder_name" varchar(200),
	"phone" varchar(32),
	"email" varchar(254),
	"block_key" varchar(100),
	"status" "coupon_status" DEFAULT 'ACTIVE' NOT NULL,
	"source_import_id" uuid,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "draw_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"status" "draw_session_status" DEFAULT 'OPEN' NOT NULL,
	"started_by" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"config_snapshot" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "draws" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"prize_id" uuid NOT NULL,
	"coupon_id" uuid,
	"sequence_no" integer NOT NULL,
	"status" "draw_status" DEFAULT 'REQUESTED' NOT NULL,
	"strategy" "draw_strategy" NOT NULL,
	"policy_snapshot" jsonb NOT NULL,
	"pool_size" integer NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"rejection_reason" text,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"selected_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"finalized_at" timestamp with time zone,
	CONSTRAINT "draws_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "event_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"coupon_format" jsonb NOT NULL,
	"allow_repeat_winner" boolean DEFAULT false NOT NULL,
	"draw_strategy" "draw_strategy" DEFAULT 'RANDOM' NOT NULL,
	"block_strategy" jsonb,
	"animation_config" jsonb NOT NULL,
	"config_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"slug" varchar(220) NOT NULL,
	"description" text,
	"event_at" timestamp with time zone,
	"status" "event_status" DEFAULT 'DRAFT' NOT NULL,
	"logo_url" text,
	"theme_json" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "prizes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"category" varchar(120),
	"tier" integer DEFAULT 1 NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"draw_order" integer NOT NULL,
	"status" "prize_status" DEFAULT 'ACTIVE' NOT NULL,
	"eligibility_rule" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "winners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"draw_id" uuid NOT NULL,
	"coupon_id" uuid NOT NULL,
	"prize_id" uuid NOT NULL,
	"status" "winner_status" DEFAULT 'CONFIRMED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_imports" ADD CONSTRAINT "coupon_imports_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_source_import_id_coupon_imports_id_fk" FOREIGN KEY ("source_import_id") REFERENCES "public"."coupon_imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_sessions" ADD CONSTRAINT "draw_sessions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draws" ADD CONSTRAINT "draws_session_id_draw_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."draw_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draws" ADD CONSTRAINT "draws_prize_id_prizes_id_fk" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draws" ADD CONSTRAINT "draws_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_configs" ADD CONSTRAINT "event_configs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winners" ADD CONSTRAINT "winners_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winners" ADD CONSTRAINT "winners_draw_id_draws_id_fk" FOREIGN KEY ("draw_id") REFERENCES "public"."draws"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winners" ADD CONSTRAINT "winners_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "winners" ADD CONSTRAINT "winners_prize_id_prizes_id_fk" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_event_created_idx" ON "audit_logs" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "coupon_imports_event_id_idx" ON "coupon_imports" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coupons_event_normalized_unique" ON "coupons" USING btree ("event_id","normalized_number");--> statement-breakpoint
CREATE INDEX "coupons_event_status_idx" ON "coupons" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "coupons_event_block_idx" ON "coupons" USING btree ("event_id","block_key");--> statement-breakpoint
CREATE INDEX "draw_sessions_event_status_idx" ON "draw_sessions" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "draws_session_sequence_idx" ON "draws" USING btree ("session_id","sequence_no");--> statement-breakpoint
CREATE INDEX "draws_prize_status_idx" ON "draws" USING btree ("prize_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "event_configs_event_id_unique" ON "event_configs" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "events_slug_unique" ON "events" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "prizes_event_draw_order_idx" ON "prizes" USING btree ("event_id","draw_order");--> statement-breakpoint
CREATE UNIQUE INDEX "winners_draw_id_unique" ON "winners" USING btree ("draw_id");--> statement-breakpoint
CREATE INDEX "winners_event_status_idx" ON "winners" USING btree ("event_id","status");