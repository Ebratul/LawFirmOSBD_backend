-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('CALL', 'MEETING', 'OTHER');

-- AlterTable
ALTER TABLE "sms_messages" ADD COLUMN     "case_id" UUID,
ADD COLUMN     "client_id" UUID,
ADD COLUMN     "request_id" UUID,
ADD COLUMN     "sent_by_id" UUID,
ALTER COLUMN "hearing_id" DROP NOT NULL,
ALTER COLUMN "hearing_date" DROP NOT NULL,
ALTER COLUMN "text" SET DATA TYPE VARCHAR(650);

-- Reminders that were sent before this migration.
UPDATE "sms_messages" AS m SET "case_id" = c."id", "client_id" = c."client_id"
FROM "hearings" AS h JOIN "cases" AS c ON c."firm_id" = h."firm_id" AND c."id" = h."case_id"
WHERE h."firm_id" = m."firm_id" AND h."id" = m."hearing_id";
ALTER TABLE "sms_messages" ALTER COLUMN "client_id" SET NOT NULL;

-- CreateTable
CREATE TABLE "sms_templates" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "removed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sms_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_notes" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "case_id" UUID,
    "kind" "NoteKind" NOT NULL,
    "happened_on" DATE NOT NULL,
    "text" VARCHAR(5000) NOT NULL,
    "author_id" UUID NOT NULL,
    "removed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contact_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sms_templates_firm_id_idx" ON "sms_templates"("firm_id");

-- CreateIndex
CREATE INDEX "contact_notes_firm_id_happened_on_idx" ON "contact_notes"("firm_id", "happened_on");

-- CreateIndex
CREATE INDEX "contact_notes_firm_id_client_id_idx" ON "contact_notes"("firm_id", "client_id");

-- CreateIndex
CREATE INDEX "contact_notes_firm_id_case_id_idx" ON "contact_notes"("firm_id", "case_id");

-- CreateIndex
CREATE INDEX "sms_messages_firm_id_client_id_idx" ON "sms_messages"("firm_id", "client_id");

-- CreateIndex
CREATE INDEX "sms_messages_firm_id_case_id_idx" ON "sms_messages"("firm_id", "case_id");

-- CreateIndex
CREATE UNIQUE INDEX "sms_messages_firm_id_request_id_key" ON "sms_messages"("firm_id", "request_id");

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_firm_id_sent_by_id_fkey" FOREIGN KEY ("firm_id", "sent_by_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_templates" ADD CONSTRAINT "sms_templates_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_firm_id_author_id_fkey" FOREIGN KEY ("firm_id", "author_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A message is either a reminder or sent by a person. Never both, never neither.
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_origin" CHECK (
  ("hearing_id" IS NOT NULL AND "hearing_date" IS NOT NULL AND "sent_by_id" IS NULL AND "request_id" IS NULL)
  OR ("hearing_id" IS NULL AND "hearing_date" IS NULL AND "sent_by_id" IS NOT NULL AND "request_id" IS NOT NULL)
);

-- The API never deletes these rows. A note keeps its writer, client and case.
GRANT SELECT, INSERT, UPDATE ON "sms_templates" TO lawfirmos_app;
GRANT SELECT, INSERT, UPDATE ("kind", "happened_on", "text", "removed_at", "updated_at") ON "contact_notes" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin must never read these tables.
ALTER TABLE "sms_templates" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "sms_templates" USING (app_can_access("firm_id"));
ALTER TABLE "contact_notes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "contact_notes" USING (app_can_access("firm_id"));
