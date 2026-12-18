-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('VAKALATNAMA', 'PLEADING', 'PETITION', 'ORDER', 'EVIDENCE', 'DEED', 'IDENTITY', 'LETTER', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "firm_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "file_name" VARCHAR(200) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADING',
    "case_id" UUID,
    "client_id" UUID,
    "uploaded_by_id" UUID NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "documents_firm_id_status_created_at_idx" ON "documents"("firm_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "documents_firm_id_case_id_idx" ON "documents"("firm_id", "case_id");

-- CreateIndex
CREATE INDEX "documents_firm_id_client_id_idx" ON "documents"("firm_id", "client_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_firm_id_fkey" FOREIGN KEY ("firm_id") REFERENCES "firms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_firm_id_case_id_fkey" FOREIGN KEY ("firm_id", "case_id") REFERENCES "cases"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_firm_id_client_id_fkey" FOREIGN KEY ("firm_id", "client_id") REFERENCES "clients"("firm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_firm_id_uploaded_by_id_fkey" FOREIGN KEY ("firm_id", "uploaded_by_id") REFERENCES "firm_members"("firm_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules that must hold even if the code has a fault.
ALTER TABLE "documents" ADD CONSTRAINT "documents_size" CHECK ("size" > 0);
ALTER TABLE "documents" ADD CONSTRAINT "documents_one_link" CHECK ("case_id" IS NULL OR "client_id" IS NULL);

-- The API can add and change these rows but never delete them.
GRANT SELECT, INSERT, UPDATE ON "documents" TO lawfirmos_app;

-- Row-Level Security. No policy for app.platform: the Super Admin must never read this table.
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY firm_isolation ON "documents" USING (app_can_access("firm_id"));

-- The space a firm uses, with reserved space for uploads in progress. It runs as the table owner, so the
-- Super Admin gets this one number and nothing else. A firm gets 0 for another firm.
CREATE FUNCTION firm_storage_bytes(target uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(sum(size), 0)::bigint FROM documents
  WHERE firm_id = target AND status <> 'FAILED'
    AND (app_can_access(target) OR current_setting('app.platform', true) = 'on')
$$;
REVOKE ALL ON FUNCTION firm_storage_bytes(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION firm_storage_bytes(uuid) TO lawfirmos_app;
