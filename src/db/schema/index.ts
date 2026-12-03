import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const eventStatusEnum = pgEnum("event_status", [
  "DRAFT",
  "READY",
  "LOCKED",
  "RUNNING",
  "COMPLETED",
  "ARCHIVED",
]);
export const couponStatusEnum = pgEnum("coupon_status", [
  "ACTIVE",
  "INACTIVE",
  "DISQUALIFIED",
]);
export const couponImportStatusEnum = pgEnum("coupon_import_status", [
  "PENDING",
  "VALIDATING",
  "VALID",
  "INVALID",
  "IMPORTED",
  "FAILED",
  "CANCELLED",
]);
export const drawStrategyEnum = pgEnum("draw_strategy", ["RANDOM", "HYBRID"]);
export const prizeStatusEnum = pgEnum("prize_status", [
  "ACTIVE",
  "INACTIVE",
  "COMPLETED",
]);
export const drawSessionStatusEnum = pgEnum("draw_session_status", [
  "OPEN",
  "CLOSED",
  "ABORTED",
]);
export const drawStatusEnum = pgEnum("draw_status", [
  "REQUESTED",
  "SELECTED",
  "CONFIRMED",
  "REJECTED",
  "FINALIZED",
  "CANCELLED",
]);
export const winnerStatusEnum = pgEnum("winner_status", ["CONFIRMED", "VOID"]);
export const userRoleEnum = pgEnum("user_role", [
  "SUPER_ADMIN",
  "ADMIN",
  "OPERATOR",
  "AUDITOR",
  "VIEWER",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    image: text("image"),
    passwordHash: text("password_hash"),
    role: userRoleEnum("role").notNull().default("VIEWER"),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_email_lower_unique").on(sql`lower(${table.email})`),
  ],
);

export const authLoginAttempts = pgTable(
  "auth_login_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 254 }).notNull(),
    ipHash: varchar("ip_hash", { length: 64 }),
    succeeded: boolean("succeeded").notNull(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("auth_login_attempts_email_time_idx").on(
      table.email,
      table.attemptedAt,
    ),
    index("auth_login_attempts_email_ip_time_idx").on(
      table.email,
      table.ipHash,
      table.attemptedAt,
    ),
    index("auth_login_attempts_time_idx").on(table.attemptedAt),
  ],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    slug: varchar("slug", { length: 220 }).notNull(),
    description: text("description"),
    location: varchar("location", { length: 255 }),
    eventAt: timestamp("event_at", { withTimezone: true }),
    status: eventStatusEnum("status").notNull().default("DRAFT"),
    logoUrl: text("logo_url"),
    themeJson: jsonb("theme_json").$type<Record<string, unknown>>(),
    stageState: jsonb("stage_state").$type<Record<string, unknown>>(),
    presentationToken: varchar("presentation_token", { length: 64 }),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("events_slug_unique").on(table.slug)],
);

export const eventConfigs = pgTable(
  "event_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    couponFormat: jsonb("coupon_format")
      .$type<Record<string, unknown>>()
      .notNull(),
    allowRepeatWinner: boolean("allow_repeat_winner").notNull().default(false),
    drawStrategy: drawStrategyEnum("draw_strategy").notNull().default("RANDOM"),
    blockStrategy: jsonb("block_strategy").$type<Record<string, unknown>>(),
    animationConfig: jsonb("animation_config")
      .$type<Record<string, unknown>>()
      .notNull(),
    configVersion: integer("config_version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("event_configs_event_id_unique").on(table.eventId)],
);

export const couponImports = pgTable(
  "coupon_imports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    filename: varchar("filename", { length: 255 }).notNull(),
    status: couponImportStatusEnum("status").notNull().default("PENDING"),
    totalRows: integer("total_rows").notNull().default(0),
    validRows: integer("valid_rows").notNull().default(0),
    invalidRows: integer("invalid_rows").notNull().default(0),
    checksum: varchar("checksum", { length: 128 }),
    validationReport:
      jsonb("validation_report").$type<Record<string, unknown>>(),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("coupon_imports_event_id_idx").on(table.eventId)],
);

export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    couponNumber: varchar("coupon_number", { length: 128 }).notNull(),
    normalizedNumber: varchar("normalized_number", { length: 128 }).notNull(),
    holderName: varchar("holder_name", { length: 200 }),
    phone: varchar("phone", { length: 32 }),
    email: varchar("email", { length: 254 }),
    blockKey: varchar("block_key", { length: 100 }),
    status: couponStatusEnum("status").notNull().default("ACTIVE"),
    sourceImportId: uuid("source_import_id").references(
      () => couponImports.id,
      { onDelete: "set null" },
    ),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("coupons_event_normalized_unique").on(
      table.eventId,
      table.normalizedNumber,
    ),
    index("coupons_event_status_idx").on(table.eventId, table.status),
    index("coupons_event_block_idx").on(table.eventId, table.blockKey),
  ],
);

export const couponImportRows = pgTable(
  "coupon_import_rows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    importId: uuid("import_id")
      .notNull()
      .references(() => couponImports.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    couponNumber: varchar("coupon_number", { length: 128 })
      .notNull()
      .default(""),
    normalizedNumber: varchar("normalized_number", { length: 128 })
      .notNull()
      .default(""),
    holderName: varchar("holder_name", { length: 200 }),
    phone: varchar("phone", { length: 32 }),
    email: varchar("email", { length: 254 }),
    blockKey: varchar("block_key", { length: 100 }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    errors: jsonb("errors").$type<string[]>().notNull().default([]),
    isValid: boolean("is_valid").notNull().default(false),
  },
  (table) => [
    uniqueIndex("coupon_import_rows_import_row_unique").on(
      table.importId,
      table.rowNumber,
    ),
    index("coupon_import_rows_import_valid_idx").on(
      table.importId,
      table.isValid,
    ),
  ],
);

export const prizes = pgTable(
  "prizes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    imageUrl: text("image_url"),
    category: varchar("category", { length: 120 }),
    tier: integer("tier").notNull().default(1),
    quantity: integer("quantity").notNull().default(1),
    drawOrder: integer("draw_order").notNull(),
    status: prizeStatusEnum("status").notNull().default("ACTIVE"),
    eligibilityRule: jsonb("eligibility_rule").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("prizes_event_draw_order_idx").on(table.eventId, table.drawOrder),
  ],
);

export const prizeSlots = pgTable(
  "prize_slots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    prizeId: uuid("prize_id")
      .notNull()
      .references(() => prizes.id, { onDelete: "cascade" }),
    slotNumber: integer("slot_number").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("prize_slots_prize_number_unique").on(
      table.prizeId,
      table.slotNumber,
    ),
  ],
);

export const drawSessions = pgTable(
  "draw_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    status: drawSessionStatusEnum("status").notNull().default("OPEN"),
    startedBy: uuid("started_by"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    configSnapshot: jsonb("config_snapshot")
      .$type<Record<string, unknown>>()
      .notNull(),
  },
  (table) => [
    index("draw_sessions_event_status_idx").on(table.eventId, table.status),
  ],
);

export const draws = pgTable(
  "draws",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => drawSessions.id, { onDelete: "cascade" }),
    prizeId: uuid("prize_id")
      .notNull()
      .references(() => prizes.id, { onDelete: "restrict" }),
    prizeSlotId: uuid("prize_slot_id").references(() => prizeSlots.id, {
      onDelete: "restrict",
    }),
    couponId: uuid("coupon_id").references(() => coupons.id, {
      onDelete: "restrict",
    }),
    sequenceNo: integer("sequence_no").notNull(),
    status: drawStatusEnum("status").notNull().default("REQUESTED"),
    strategy: drawStrategyEnum("strategy").notNull(),
    policySnapshot: jsonb("policy_snapshot")
      .$type<Record<string, unknown>>()
      .notNull(),
    poolSize: integer("pool_size").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 })
      .notNull()
      .unique(),
    rejectionCode: varchar("rejection_code", { length: 64 }),
    rejectionReason: text("rejection_reason"),
    requestedBy: uuid("requested_by"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    selectedAt: timestamp("selected_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  },
  (table) => [
    index("draws_session_sequence_idx").on(table.sessionId, table.sequenceNo),
    index("draws_prize_status_idx").on(table.prizeId, table.status),
    index("draws_prize_slot_status_idx").on(table.prizeSlotId, table.status),
  ],
);

export const winners = pgTable(
  "winners",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    drawId: uuid("draw_id")
      .notNull()
      .references(() => draws.id, { onDelete: "restrict" }),
    couponId: uuid("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "restrict" }),
    prizeId: uuid("prize_id")
      .notNull()
      .references(() => prizes.id, { onDelete: "restrict" }),
    status: winnerStatusEnum("status").notNull().default("CONFIRMED"),
    photoUrl: text("photo_url"),
    createdAt: createdAt(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
  },
  (table) => [
    uniqueIndex("winners_draw_id_unique").on(table.drawId),
    index("winners_event_status_idx").on(table.eventId, table.status),
    index("winners_event_coupon_idx").on(table.eventId, table.couponId),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "restrict",
    }),
    actorId: uuid("actor_id"),
    action: varchar("action", { length: 120 }).notNull(),
    entityType: varchar("entity_type", { length: 80 }).notNull(),
    entityId: uuid("entity_id"),
    beforeJson: jsonb("before_json").$type<Record<string, unknown>>(),
    afterJson: jsonb("after_json").$type<Record<string, unknown>>(),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_logs_event_created_idx").on(table.eventId, table.createdAt),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
  ],
);

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type Coupon = typeof coupons.$inferSelect;
export type NewCoupon = typeof coupons.$inferInsert;
export type Prize = typeof prizes.$inferSelect;
export type Draw = typeof draws.$inferSelect;
export type Winner = typeof winners.$inferSelect;
