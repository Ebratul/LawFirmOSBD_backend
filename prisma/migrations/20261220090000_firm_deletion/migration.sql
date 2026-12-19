-- AlterTable
ALTER TABLE "firms" ADD COLUMN     "deletion_due_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "firm_deletions" (
    "firm_id" UUID NOT NULL,
    "clients" INTEGER NOT NULL,
    "cases" INTEGER NOT NULL,
    "documents" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "firm_deletions_pkey" PRIMARY KEY ("firm_id")
);

-- No rights for the API. Row-Level Security without a policy closes it as well.
ALTER TABLE "firm_deletions" ENABLE ROW LEVEL SECURITY;

-- The only way to remove a firm. The API may call it, but has no DELETE right of its own on business tables,
-- and this refuses a firm whose waiting time is not over or that is suspended.
-- A new firm-owned table must be added here; a test compares the list with the tables.
CREATE FUNCTION app_delete_firm(target uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  people uuid[];
BEGIN
  PERFORM 1 FROM firms WHERE id = target AND status = 'ACTIVE' AND deletion_due_at <= now() FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO firm_deletions (firm_id, clients, cases, documents) SELECT target,
    (SELECT count(*) FROM clients WHERE firm_id = target),
    (SELECT count(*) FROM cases WHERE firm_id = target),
    (SELECT count(*) FROM documents WHERE firm_id = target AND status = 'READY');
  SELECT array_agg(user_id) INTO people FROM firm_members WHERE firm_id = target;

  DELETE FROM sms_messages WHERE firm_id = target;
  DELETE FROM sms_templates WHERE firm_id = target;
  DELETE FROM contact_notes WHERE firm_id = target;
  -- A cancelling entry points to the payment it cancels, so it goes first.
  DELETE FROM fee_payments WHERE firm_id = target AND cancels_id IS NOT NULL;
  DELETE FROM fee_payments WHERE firm_id = target;
  DELETE FROM fees WHERE firm_id = target;
  DELETE FROM documents WHERE firm_id = target;
  DELETE FROM appointments WHERE firm_id = target;
  DELETE FROM tasks WHERE firm_id = target;
  DELETE FROM hearings WHERE firm_id = target;
  DELETE FROM cases WHERE firm_id = target;
  DELETE FROM clients WHERE firm_id = target;
  DELETE FROM activity_logs WHERE firm_id = target;
  DELETE FROM invitations WHERE firm_id = target;
  DELETE FROM sessions WHERE firm_id = target;
  DELETE FROM usage_counters WHERE firm_id = target;
  DELETE FROM firm_feature_overrides WHERE firm_id = target;
  DELETE FROM subscriptions WHERE firm_id = target;
  -- What our own staff did, and the notes of payments we received, stay in our books.
  UPDATE admin_audit_logs SET firm_id = NULL, metadata = metadata || jsonb_build_object('deletedFirmId', target) WHERE firm_id = target;
  DELETE FROM firm_members WHERE firm_id = target;
  DELETE FROM firms WHERE id = target;

  -- People who belong to no other chamber lose their account too.
  SELECT array_agg(p) INTO people FROM unnest(people) p WHERE NOT EXISTS (SELECT 1 FROM firm_members WHERE user_id = p);
  DELETE FROM otp_codes WHERE phone IN (SELECT phone FROM users WHERE id = ANY (people));
  DELETE FROM sessions WHERE user_id = ANY (people);
  DELETE FROM trusted_devices WHERE user_id = ANY (people);
  DELETE FROM users WHERE id = ANY (people);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app_delete_firm(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_delete_firm(uuid) TO lawfirmos_app;
