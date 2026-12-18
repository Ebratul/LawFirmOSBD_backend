-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('INDIVIDUAL', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "CaseCategory" AS ENUM ('CIVIL', 'CRIMINAL', 'FAMILY', 'WRIT', 'LABOUR', 'REVENUE', 'OTHER');

-- CreateEnum
CREATE TYPE "PartyRole" AS ENUM ('PLAINTIFF', 'DEFENDANT', 'COMPLAINANT', 'ACCUSED', 'PETITIONER', 'RESPONDENT', 'APPELLANT');

-- CreateEnum
CREATE TYPE "CourtLevel" AS ENUM ('APPELLATE_DIVISION', 'HIGH_COURT_DIVISION', 'JUDGE_COURT', 'MAGISTRATE_COURT', 'TRIBUNAL');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "CaseOutcome" AS ENUM ('WON', 'LOST', 'SETTLED', 'WITHDRAWN', 'OTHER');

-- CreateEnum
CREATE TYPE "HearingStatus" AS ENUM ('SCHEDULED', 'HELD', 'ADJOURNED', 'CANCELLED');

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "type" "ClientType" NOT NULL DEFAULT 'INDIVIDUAL',
    "name" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(16),
    "contact_name" VARCHAR(150),
    "address" VARCHAR(300),
    "note" VARCHAR(2000),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cases" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "client_role" "PartyRole" NOT NULL,
    "opposing_party" VARCHAR(200) NOT NULL,
    "category" "CaseCategory" NOT NULL,
    "case_type" VARCHAR(80),
    "number" VARCHAR(40),
    "year" SMALLINT,
    "court_level" "CourtLevel" NOT NULL,
    "court_name" VARCHAR(150),
    "district" VARCHAR(20),
    "law_sections" VARCHAR(300),
    "filed_on" DATE,
    "responsible_id" UUID,
    "note" VARCHAR(5000),
    "status" "CaseStatus" NOT NULL DEFAULT 'OPEN',
    "outcome" "CaseOutcome",
    "closed_on" DATE,
    "closing_note" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hearings" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "purpose" VARCHAR(150) NOT NULL,
    "status" "HearingStatus" NOT NULL DEFAULT 'SCHEDULED',
    "result" VARCHAR(5000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "hearings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clients_firm_id_name_idx" ON "clients"("firm_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "clients_firm_id_id_key" ON "clients"("firm_id", "id");

-- CreateIndex
CREATE INDEX "cases_firm_id_status_created_at_idx" ON "cases"("firm_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "cases_firm_id_client_id_idx" ON "cases"("firm_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "cases_firm_id_id_key" ON "cases"("firm_id", "id");

-- CreateIndex
CREATE INDEX "hearings_firm_id_status_date_idx" ON "hearings"("firm_id", "status", "date");

-- CreateIndex
CREATE INDEX "hearings_firm_id_case_id_date_idx" ON "hearings"("firm_id", "case_id", "date");

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_firm_id_responsible_id_fkey" FOREIGN KEY ("firm_id", "responsible_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hearings" ADD CONSTRAINT "hearings_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hearings" ADD CONSTRAINT "hearings_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One next date per case.
CREATE UNIQUE INDEX "hearings_one_next_date" ON "hearings"("case_id") WHERE "status" = 'SCHEDULED';

-- Rules that must hold even if the code has a fault.
ALTER TABLE "cases" ADD CONSTRAINT "cases_closing_complete"
  CHECK (("status" = 'CLOSED') = ("closed_on" IS NOT NULL AND "outcome" IS NOT NULL));

-- The API can add and change these rows but never delete them.
GRANT SELECT, INSERT, UPDATE ON "clients", "cases", "hearings" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin must never read these tables.
ALTER TABLE "clients" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "clients" USING (app_can_access("firm_id"));
ALTER TABLE "cases" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "cases" USING (app_can_access("firm_id"));
ALTER TABLE "hearings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "hearings" USING (app_can_access("firm_id"));
