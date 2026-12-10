-- Audit history and delete-note protection (doc 12 section 6; owner amendments 2026-12-08 and 2026-12-09).
--
-- Audit rows can no longer be updated by any client. Deletes are allowed only for the
-- Super Administrator's permanent delete while Testing mode is on; the application
-- cleanup service is the only path, and every delete writes an append-only purge_record.
--
-- purge_record protects its content: rows can be inserted and read, never updated. The
-- Super Administrator may remove a delete note while Testing mode is on (owner instruction
-- 2026-12-10); the API is the only path, and that removal is intentionally not audited.
--
-- Apply once per environment after the Data Connect schema is deployed:
--
--   psql "$DATABASE_URL" -f dataconnect/security/audit-append.sql
--
-- The local Data Connect emulator recreates its schema on start, so this file is not applied
-- automatically there; run it by hand to test the trigger. Rehearse in staging before production.

create or replace function afhomes_block_audit_update() returns trigger
language plpgsql as $$
begin
  -- Deleting a user account clears its stored actor link (FK ON DELETE SET NULL). That is the
  -- only permitted update: the event stays and the UI shows "Deleted user". Every other update
  -- is refused (doc 12 section 6).
  if new.actor_id is null and old.actor_id is not null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'audit_event cannot be updated: % is not allowed (doc 12 section 6)', tg_op;
end;
$$;

drop trigger if exists audit_event_append_only on audit_event;
drop trigger if exists audit_event_no_update on audit_event;
create trigger audit_event_no_update
before update on audit_event
for each row execute function afhomes_block_audit_update();

create or replace function afhomes_block_purge_record_mutation() returns trigger
language plpgsql as $$
begin
  -- The owner's 2026-12-10 instruction lets a Super Administrator remove delete notes while
  -- Testing mode is on. The service enforces both checks; the row itself may disappear.
  if tg_op = 'DELETE' then
    return old;
  end if;
  -- Deleting the actor account clears the stored actor link (FK ON DELETE SET NULL).
  -- The note itself stays unchanged; every other update is refused.
  if new.actor_id is null and old.actor_id is not null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'purge_record cannot be updated: % is not allowed (doc 12, 2026-12-10)', tg_op;
end;
$$;

drop trigger if exists purge_record_append_only on purge_record;
create trigger purge_record_append_only
before update or delete on purge_record
for each row execute function afhomes_block_purge_record_mutation();

-- Defense in depth: the application role may insert and select audit rows and purge notes;
-- deletes on audit_event stay reserved to the controlled cleanup path. Replace <app_role>
-- with the role Data Connect connects as in that environment.
--
-- The permanent-delete cleanup service removes audit rows for the records it purges, so the
-- runtime role must be able to DELETE audit rows. Verified in production on 2026-12-09 for
-- firebasewriter_afhomes_public. The trigger above still refuses every UPDATE.
--
-- grant delete on audit_event to <app_role>;
--
-- The Super Administrator's note removal is the only app path that deletes a purge note. The
-- trigger still refuses every UPDATE; grant DELETE on purge_record if the role does not have it.
-- grant delete on purge_record to <app_role>;
