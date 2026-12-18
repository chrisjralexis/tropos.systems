-- Phase C.5.4: explicit support-case assignment and reassignment (C2-QA-01). Before, a case was assigned only as a
-- side effect of the first staff reply and could not be reassigned. Each assignment change is an append-only event.
ALTER TABLE case_events DROP CONSTRAINT case_events_kind_check;
ALTER TABLE case_events ADD CONSTRAINT case_events_kind_check CHECK (kind IN ('created','reply','note','state','decision','assigned'));
