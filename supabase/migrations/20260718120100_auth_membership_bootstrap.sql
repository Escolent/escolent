-- Escolent auth -> membership bootstrap.
--
-- When Supabase Auth creates a new user (sign-up), we must decide which school
-- they belong to and what role they hold. This is the single most
-- security-sensitive decision in the whole schema, because it is the ONLY
-- place a brand-new, unverified user gets attached to a school.
--
-- CRITICAL RULE: this trigger must NEVER trust a school_id or role supplied by
-- the client (raw_user_meta_data is set by whatever called supabase.auth.signUp
-- — a malicious client could set raw_user_meta_data->>'school_id' to ANY
-- school's id and raw_user_meta_data->>'role' to 'admin', and if we trusted
-- that, anyone could grant themselves admin access to any school in the
-- database with a single sign-up call). We ignore both fields entirely.
--
-- Instead there are exactly two paths:
--
--   1. Invited — the sign-up metadata carries an `invite_token`. We look that
--      token up ourselves, server-side, in the `invites` table (created only
--      by an existing school admin — see the invites RLS policy). If it is
--      valid (not expired, not already accepted) and the invite's email
--      matches the signing-up user's email, the new user joins THAT school
--      with THAT invite's role.
--
--   2. Uninvited — no valid invite. The user becomes the OWNER of a brand
--      NEW school we create for them. They can never land as owner/admin/
--      staff of an EXISTING school without going through an invite.
--
-- The function is SECURITY DEFINER because the signing-up user has no
-- membership yet, so under RLS they could not insert into `memberships` or
-- `schools` themselves. search_path is pinned to '' and every reference is
-- schema-qualified so the function cannot be hijacked by a session that has
-- created same-named objects earlier in its search_path.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_invite        public.invites%rowtype;
    v_invite_token  text;
    v_school_id     uuid;
    v_school_name   text;
begin
    v_invite_token := nullif(new.raw_user_meta_data ->> 'invite_token', '');

    if v_invite_token is not null then
        select *
        into v_invite
        from public.invites
        where token = v_invite_token
          and expires_at > now()
          and accepted_at is null
        limit 1;

        if found then
            if lower(v_invite.email) <> lower(coalesce(new.email, '')) then
                raise exception 'invite email does not match the signing-up user''s email';
            end if;

            insert into public.memberships (school_id, user_id, role, status)
            values (v_invite.school_id, new.id, v_invite.role, 'active');

            update public.invites
            set accepted_at = now()
            where id = v_invite.id;

            return new;
        end if;
        -- Token present but not valid (expired / already used / unknown): we
        -- do NOT error out the sign-up. We fall through to "uninvited" below,
        -- same as if no token had been supplied at all. A bad invite link
        -- should not lock a person out of ever creating an account.
    end if;

    -- Uninvited sign-up: this user is starting a brand-new school as its
    -- owner. The school name is a friendly placeholder the Architect/owner
    -- renames on first login — never derived from anything the client could
    -- use to impersonate an existing school.
    v_school_name := coalesce(
        nullif(new.raw_user_meta_data ->> 'school_name', ''),
        case
            when new.email is not null and position('@' in new.email) > 0
                then 'New School (' || split_part(new.email, '@', 2) || ')'
            else 'New School'
        end
    );

    insert into public.schools (name)
    values (v_school_name)
    returning id into v_school_id;

    insert into public.memberships (school_id, user_id, role, status)
    values (v_school_id, new.id, 'owner', 'active');

    return new;
end;
$$;

-- Hygiene, defense in depth: handle_new_user is meant to fire ONLY as the
-- `on_auth_user_created` trigger below, driven by Supabase Auth itself
-- (which runs the trigger as its own privileged role, not as anon/
-- authenticated) — it is never meant to be callable directly as an RPC. It
-- would already fail if called directly outside a trigger context (it
-- reads `new`, which only exists inside a row-level trigger), but we revoke
-- EXECUTE anyway so that failure mode is "permission denied" rather than a
-- runtime error, and so nobody can even attempt it. This revoke does not
-- affect the trigger firing: Postgres invokes trigger functions itself and
-- does not re-check the DML-issuing role's EXECUTE grant on the trigger
-- function.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
