ALTER TYPE "public"."coupon_import_status" ADD VALUE 'CANCELLED';--> statement-breakpoint
CREATE TABLE "coupon_import_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"coupon_number" varchar(128) DEFAULT '' NOT NULL,
	"normalized_number" varchar(128) DEFAULT '' NOT NULL,
	"holder_name" varchar(200),
	"phone" varchar(32),
	"email" varchar(254),
	"block_key" varchar(100),
	"metadata" jsonb,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_valid" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coupon_import_rows" ADD CONSTRAINT "coupon_import_rows_import_id_coupon_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."coupon_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_import_rows_import_row_unique" ON "coupon_import_rows" USING btree ("import_id","row_number");--> statement-breakpoint
CREATE INDEX "coupon_import_rows_import_valid_idx" ON "coupon_import_rows" USING btree ("import_id","is_valid");