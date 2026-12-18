-- 0042 — A person can read their own wallet, ledger and payments (Phase C.2.2A, defect C2-FIN-01).
--
-- Defect. Personal wallets, their ledger entries and top-up payments belong to the consumer tenant 'ten_public'
-- (a driver's personal money is not the fleet's). Their only row-level policy was tenant visibility (0005), so a
-- driver who is a member of a fleet organisation but not of ten_public — every newly invited fleet_driver — could
-- not read their own wallet: a captured 2000-cent top-up was stored once, correctly, but GET /v1/wallet showed 0
-- and the ledger had no receipt.
--
-- Fix. Add SELECT-only policies "the row's user_id is the signed-in user". Postgres combines permissive policies
-- with OR, so tenant members keep their existing access and a person additionally sees exactly their own rows.
-- Nothing is granted for INSERT/UPDATE/DELETE: credits are still written only by the payment and charging services
-- on the reviewed system path (ledger entries remain append-only for the application role, 0005), so this cannot
-- create or change money. No other user's rows, and no other ten_public row, become visible.

CREATE POLICY wallets_own_read ON wallets FOR SELECT USING (user_id = tropos_user());
CREATE POLICY ledger_entries_own_read ON ledger_entries FOR SELECT USING (user_id = tropos_user());
CREATE POLICY payments_own_read ON payments FOR SELECT USING (user_id IS NOT NULL AND user_id = tropos_user());
