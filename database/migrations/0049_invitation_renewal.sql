-- Phase C.7.2 (defect C7-04): an expired Transition invitation stayed inside the one-pending-invitation unique index,
-- because "pending" was defined as not accepted and not revoked. A new invitation for the same person, jurisdiction
-- and role was then refused for ever. Invitations can now be SUPERSEDED: by a renewal (a new link replaces a pending
-- or expired one) or automatically when a new invitation is created over an expired one. The old row is kept as
-- history (who, when, replaced by which invitation); its token can never be used again.
ALTER TABLE transition_invitations ADD COLUMN superseded_at TIMESTAMPTZ;
-- Deferred: the replacement's id is written on the old row just before the replacement is inserted (same transaction).
ALTER TABLE transition_invitations ADD COLUMN superseded_by TEXT REFERENCES transition_invitations(id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE transition_invitations ADD CONSTRAINT transition_invitations_final_once
  CHECK (num_nonnulls(accepted_at, revoked_at, superseded_at) <= 1);
DROP INDEX transition_invitations_pending;
CREATE UNIQUE INDEX transition_invitations_pending ON transition_invitations (lower(email), jurisdiction, role)
  WHERE accepted_at IS NULL AND revoked_at IS NULL AND superseded_at IS NULL;

-- Accepted, revoked and superseded invitations are final: their outcome never changes and they are never deleted.
CREATE FUNCTION transition_invitation_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'invitations are kept as history' USING ERRCODE = 'check_violation'; END IF;
  IF OLD.accepted_at IS NOT NULL OR OLD.revoked_at IS NOT NULL OR OLD.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'invitation % is final', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.token_hash IS DISTINCT FROM OLD.token_hash OR NEW.email IS DISTINCT FROM OLD.email OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction OR NEW.agency_id IS DISTINCT FROM OLD.agency_id OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'an invitation''s terms never change; renew it instead' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_invitation_final BEFORE UPDATE OR DELETE ON transition_invitations FOR EACH ROW EXECUTE FUNCTION transition_invitation_final();
