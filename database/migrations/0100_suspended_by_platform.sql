-- Stage 5 (regression of access, D09): who suspended an account.
--
-- Tropos can suspend an account at once, for example when it may have been taken over. An administrator of the person's organisation could then reactivate it like
-- one that the organisation itself had deactivated, because nothing said which of the two it was. The origin is stored, and only Tropos lifts its own suspension.
ALTER TABLE users ADD COLUMN suspended_by_platform boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN users.suspended_by_platform IS 'Suspended by Tropos: an organisation cannot reactivate the account.';

-- Accounts that are suspended today: the last decision about the account was that of the platform.
UPDATE users u SET suspended_by_platform = true
 WHERE u.disabled_at IS NOT NULL AND u.erased_at IS NULL
   AND (SELECT a.action FROM audit_events a WHERE a.target_type = 'user' AND a.target_id = u.id
          AND a.action IN ('platform.user.suspended', 'platform.user.reactivated', 'user.deactivated', 'user.reactivated')
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1) = 'platform.user.suspended';

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0100_suspended_by_platform.sql', '0080_edge_gateways.sql', 'additive', 'one column with a default; an earlier build ignores it and lets an organisation reactivate as before');
