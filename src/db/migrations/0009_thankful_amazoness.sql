ALTER TABLE "auth_login_attempts" ADD COLUMN "ip_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "stage_state" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "presentation_token" varchar(64);--> statement-breakpoint
CREATE INDEX "auth_login_attempts_email_ip_time_idx" ON "auth_login_attempts" USING btree ("email","ip_hash","attempted_at");--> statement-breakpoint
CREATE INDEX "draws_prize_slot_status_idx" ON "draws" USING btree ("prize_slot_id","status");--> statement-breakpoint
CREATE INDEX "winners_event_coupon_idx" ON "winners" USING btree ("event_id","coupon_id");--> statement-breakpoint
UPDATE "events" SET "presentation_token" = md5(random()::text || clock_timestamp()::text || "id"::text) WHERE "presentation_token" IS NULL;
