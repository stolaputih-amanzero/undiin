CREATE TABLE "prize_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prize_id" uuid NOT NULL,
	"slot_number" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draws" ADD COLUMN "prize_slot_id" uuid;--> statement-breakpoint
ALTER TABLE "prize_slots" ADD CONSTRAINT "prize_slots_prize_id_prizes_id_fk" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prize_slots_prize_number_unique" ON "prize_slots" USING btree ("prize_id","slot_number");--> statement-breakpoint
INSERT INTO "prize_slots" ("prize_id", "slot_number")
SELECT prizes.id, generated.slot_number
FROM "prizes"
CROSS JOIN LATERAL generate_series(1, LEAST(GREATEST(prizes.quantity, 0), 25000))
  AS generated(slot_number)
ON CONFLICT ("prize_id", "slot_number") DO NOTHING;--> statement-breakpoint
ALTER TABLE "draws" ADD CONSTRAINT "draws_prize_slot_id_prize_slots_id_fk" FOREIGN KEY ("prize_slot_id") REFERENCES "public"."prize_slots"("id") ON DELETE restrict ON UPDATE no action;