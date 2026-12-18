-- CreateEnum
CREATE TYPE "FeatureKind" AS ENUM ('SWITCH', 'MONTHLY', 'CAPACITY');

-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'ADMIN_LOGIN';

-- CreateTable
CREATE TABLE "features" (
    "key" VARCHAR(40) NOT NULL,
    "kind" "FeatureKind" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "features_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "monthly_price_poisha" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "is_trial" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_features" (
    "plan_id" UUID NOT NULL,
    "feature_key" VARCHAR(40) NOT NULL,
    "limit" INTEGER,

    CONSTRAINT "plan_features_pkey" PRIMARY KEY ("plan_id","feature_key")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "firm_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "grace_ends_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("firm_id")
);

-- CreateTable
CREATE TABLE "firm_feature_overrides" (
    "firm_id" UUID NOT NULL,
    "feature_key" VARCHAR(40) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "limit" INTEGER,
    "expires_at" TIMESTAMPTZ(3),
    "reason" VARCHAR(200) NOT NULL,
    "set_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "firm_feature_overrides_pkey" PRIMARY KEY ("firm_id","feature_key")
);

-- CreateTable
CREATE TABLE "usage_counters" (
    "firm_id" UUID NOT NULL,
    "feature_key" VARCHAR(40) NOT NULL,
    "month" DATE NOT NULL,
    "used" INTEGER NOT NULL,

    CONSTRAINT "usage_counters_pkey" PRIMARY KEY ("firm_id","feature_key","month")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "admin_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "firm_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plans_name_key" ON "plans"("name");

-- CreateIndex
CREATE INDEX "subscriptions_plan_id_idx" ON "subscriptions"("plan_id");

-- CreateIndex
CREATE INDEX "subscriptions_period_end_idx" ON "subscriptions"("period_end");

-- CreateIndex
CREATE UNIQUE INDEX "admins_phone_key" ON "admins"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_admin_id_idx" ON "admin_sessions"("admin_id");

-- CreateIndex
CREATE INDEX "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_firm_id_created_at_idx" ON "admin_audit_logs"("firm_id", "created_at");

-- AddForeignKey
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_feature_key_fkey" FOREIGN KEY ("feature_key") REFERENCES "features"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firm_feature_overrides" ADD CONSTRAINT "firm_feature_overrides_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firm_feature_overrides" ADD CONSTRAINT "firm_feature_overrides_feature_key_fkey" FOREIGN KEY ("feature_key") REFERENCES "features"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firm_feature_overrides" ADD CONSTRAINT "firm_feature_overrides_set_by_id_fkey" FOREIGN KEY ("set_by_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_counters" ADD CONSTRAINT "usage_counters_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_counters" ADD CONSTRAINT "usage_counters_feature_key_fkey" FOREIGN KEY ("feature_key") REFERENCES "features"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Exactly one trial plan.
CREATE UNIQUE INDEX "plans_one_trial" ON "plans" ("is_trial") WHERE "is_trial";
ALTER TABLE "plans" ADD CONSTRAINT "plans_price_check" CHECK ("monthly_price_poisha" >= 0);
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_limit_check" CHECK ("limit" >= 0);
ALTER TABLE "firm_feature_overrides" ADD CONSTRAINT "overrides_limit_check" CHECK ("limit" >= 0);
ALTER TABLE "usage_counters" ADD CONSTRAINT "usage_counters_used_check" CHECK ("used" >= 0);
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_dates_check"
  CHECK ("period_end" > "starts_at" AND "grace_ends_at" >= "period_end");

-- Access for the restricted API role -----------------------------------------
GRANT SELECT, UPDATE ON "features" TO lawfirmos_app;
GRANT SELECT, INSERT, UPDATE ON "plans", "subscriptions", "usage_counters", "admin_sessions" TO lawfirmos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "plan_features", "firm_feature_overrides" TO lawfirmos_app;
-- The API can read admins but never create or change one. Use `npm run admin:create`.
GRANT SELECT ON "admins" TO lawfirmos_app;
GRANT SELECT, INSERT ON "admin_audit_logs" TO lawfirmos_app;

-- Row-Level Security ---------------------------------------------------------
CREATE FUNCTION app_is_system() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.system', true), '') = 'on'
$$;
-- Set by withPlatform(), for the Super Admin. Only the tables named below accept it,
-- so admin code cannot read case content even by mistake.
CREATE FUNCTION app_is_platform() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.platform', true), '') = 'on'
$$;

-- A firm can read its subscription and overrides, never change them.
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_read ON "subscriptions" FOR SELECT USING (app_can_access("firm_id"));
CREATE POLICY system_insert ON "subscriptions" FOR INSERT WITH CHECK (app_is_system());
CREATE POLICY platform ON "subscriptions" USING (app_is_platform());

ALTER TABLE "firm_feature_overrides" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_read ON "firm_feature_overrides" FOR SELECT USING (app_can_access("firm_id"));
CREATE POLICY platform ON "firm_feature_overrides" USING (app_is_platform());

ALTER TABLE "usage_counters" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "usage_counters" USING (app_can_access("firm_id"));
CREATE POLICY platform_read ON "usage_counters" FOR SELECT USING (app_is_platform());

CREATE POLICY platform_read ON "firms" FOR SELECT USING (app_is_platform());
CREATE POLICY platform_update ON "firms" FOR UPDATE USING (app_is_platform());
CREATE POLICY platform_read ON "firm_members" FOR SELECT USING (app_is_platform());

-- Feature catalogue ----------------------------------------------------------
INSERT INTO "features" ("key", "kind", "sort_order") VALUES
  ('CLIENTS', 'SWITCH', 10), ('CASES', 'SWITCH', 20), ('HEARINGS', 'SWITCH', 30),
  ('DOCUMENTS', 'SWITCH', 40), ('TASKS', 'SWITCH', 50), ('CALENDAR', 'SWITCH', 60),
  ('COMMUNICATION', 'SWITCH', 70), ('FEES', 'SWITCH', 80), ('REPORTS', 'SWITCH', 90),
  ('TEAM_MEMBERS', 'CAPACITY', 110), ('STORAGE_MB', 'CAPACITY', 120), ('SMS', 'MONTHLY', 130),
  ('AI_REQUESTS', 'MONTHLY', 200), ('AI_MESSAGE', 'SWITCH', 210), ('AI_NOTE', 'SWITCH', 220),
  ('AI_CASE_SUMMARY', 'SWITCH', 230), ('AI_DOCUMENT_SUMMARY', 'SWITCH', 240),
  ('AI_EXTRACTION', 'SWITCH', 250), ('AI_DOCUMENT_QA', 'SWITCH', 260);

-- Starting plans. The paid ones are inactive until the owner sets a price.
INSERT INTO "plans" ("id", "name", "monthly_price_poisha", "is_active", "is_trial", "updated_at") VALUES
  (gen_random_uuid(), 'Trial', 0, true, true, now()),
  (gen_random_uuid(), 'Solo', 0, false, false, now()),
  (gen_random_uuid(), 'Professional', 0, false, false, now()),
  (gen_random_uuid(), 'Chamber', 0, false, false, now());

INSERT INTO "plan_features" ("plan_id", "feature_key")
SELECT p."id", f."key" FROM "plans" p JOIN "features" f ON f."kind" = 'SWITCH'
WHERE f."key" NOT LIKE 'AI\_%'
   OR p."name" = 'Chamber'
   OR (p."name" IN ('Trial', 'Professional') AND f."key" IN ('AI_MESSAGE', 'AI_NOTE', 'AI_CASE_SUMMARY'));

INSERT INTO "plan_features" ("plan_id", "feature_key", "limit")
SELECT p."id", v.key, v.lim
FROM (VALUES
  ('Trial', 'TEAM_MEMBERS', 3), ('Trial', 'STORAGE_MB', 500), ('Trial', 'SMS', 30), ('Trial', 'AI_REQUESTS', 20),
  ('Solo', 'TEAM_MEMBERS', 2), ('Solo', 'STORAGE_MB', 2048), ('Solo', 'SMS', 100),
  ('Professional', 'TEAM_MEMBERS', 5), ('Professional', 'STORAGE_MB', 10240), ('Professional', 'SMS', 300), ('Professional', 'AI_REQUESTS', 200),
  ('Chamber', 'TEAM_MEMBERS', 20), ('Chamber', 'STORAGE_MB', 51200), ('Chamber', 'SMS', 1000), ('Chamber', 'AI_REQUESTS', 1000)
) AS v(plan, key, lim) JOIN "plans" p ON p."name" = v.plan;

-- Firms created before subscriptions existed start a trial now.
INSERT INTO "subscriptions" ("firm_id", "plan_id", "starts_at", "period_end", "grace_ends_at", "updated_at")
SELECT f."id", p."id", now(), now() + interval '14 days', now() + interval '14 days', now()
FROM "firms" f CROSS JOIN "plans" p WHERE p."is_trial";
