-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "note" VARCHAR(2000),
    "case_id" UUID,
    "assignee_id" UUID,
    "due_on" DATE,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5),
    "place" VARCHAR(200),
    "note" VARCHAR(2000),
    "client_id" UUID,
    "case_id" UUID,
    "member_id" UUID,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasks_firm_id_status_due_on_idx" ON "tasks"("firm_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "tasks_firm_id_assignee_id_status_idx" ON "tasks"("firm_id", "assignee_id", "status");

-- CreateIndex
CREATE INDEX "tasks_firm_id_case_id_idx" ON "tasks"("firm_id", "case_id");

-- CreateIndex
CREATE INDEX "appointments_firm_id_status_date_idx" ON "appointments"("firm_id", "status", "date");

-- CreateIndex
CREATE INDEX "appointments_firm_id_client_id_idx" ON "appointments"("firm_id", "client_id");

-- CreateIndex
CREATE INDEX "appointments_firm_id_case_id_idx" ON "appointments"("firm_id", "case_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_firm_id_assignee_id_fkey" FOREIGN KEY ("firm_id", "assignee_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_firm_id_member_id_fkey" FOREIGN KEY ("firm_id", "member_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules that must hold even if the code has a fault.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_finished_complete"
  CHECK (("status" = 'TODO') = ("finished_at" IS NULL));
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_times"
  CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND ("end_time" IS NULL OR "end_time" > "start_time"));

-- The API can add and change these rows but never delete them.
GRANT SELECT, INSERT, UPDATE ON "tasks", "appointments" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin must never read these tables.
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "tasks" USING (app_can_access("firm_id"));
ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "appointments" USING (app_can_access("firm_id"));
