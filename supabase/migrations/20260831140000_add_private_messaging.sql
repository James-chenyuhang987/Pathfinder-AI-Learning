create table public.direct_message_threads (
  id uuid primary key default gen_random_uuid(),
  participant_a uuid not null references public.profiles(id) on delete cascade,
  participant_b uuid not null references public.profiles(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint direct_message_threads_distinct_participants
    check (participant_a <> participant_b),
  constraint direct_message_threads_canonical_participants
    check (participant_a::text < participant_b::text),
  unique (participant_a, participant_b)
);

create index direct_message_threads_participant_a_idx
  on public.direct_message_threads(participant_a, last_message_at desc);
create index direct_message_threads_participant_b_idx
  on public.direct_message_threads(participant_b, last_message_at desc);

create table public.direct_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.direct_message_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

revoke select on public.forum_posts from authenticated;
revoke select on public.forum_comments from authenticated;
grant select (
  id,
  owner_id,
  title,
  content,
  author_name,
  source,
  ai_approved,
  ai_review_note,
  status,
  tags,
  xp_reward,
  xp_awarded,
  upvotes,
  created_at,
  updated_at
) on public.forum_posts to authenticated;
grant select (
  id,
  owner_id,
  post_id,
  content,
  author_name,
  is_ai,
  upvotes,
  created_at,
  updated_at
) on public.forum_comments to authenticated;

drop function public.upvote_forum_post(uuid);
create function public.upvote_forum_post(p_post_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_record public.forum_posts;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into post_record
  from public.forum_posts
  where id = p_post_id
    and status = 'approved'
  for update;
  if not found then
    raise exception 'Forum post not found';
  end if;

  insert into public.forum_post_votes (post_id, voter_id)
  values (p_post_id, auth.uid())
  on conflict do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 1 then
    update public.forum_posts
    set upvotes = upvotes + 1
    where id = p_post_id
    returning * into post_record;
  end if;

  return jsonb_build_object(
    'id', post_record.id,
    'owner_id', post_record.owner_id,
    'title', post_record.title,
    'content', post_record.content,
    'author_name', post_record.author_name,
    'source', post_record.source,
    'ai_approved', post_record.ai_approved,
    'ai_review_note', post_record.ai_review_note,
    'status', post_record.status,
    'tags', post_record.tags,
    'xp_reward', post_record.xp_reward,
    'xp_awarded', post_record.xp_awarded,
    'upvotes', post_record.upvotes,
    'created_at', post_record.created_at,
    'updated_at', post_record.updated_at
  );
end;
$$;

drop function public.upvote_forum_comment(uuid);
create function public.upvote_forum_comment(p_comment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  comment_record public.forum_comments;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select c.*
  into comment_record
  from public.forum_comments c
  join public.forum_posts p on p.id = c.post_id
  where c.id = p_comment_id
    and p.status = 'approved'
  for update of c;
  if not found then
    raise exception 'Forum comment not found';
  end if;

  insert into public.forum_comment_votes (comment_id, voter_id)
  values (p_comment_id, auth.uid())
  on conflict do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 1 then
    update public.forum_comments
    set upvotes = upvotes + 1
    where id = p_comment_id
    returning * into comment_record;
  end if;

  return jsonb_build_object(
    'id', comment_record.id,
    'owner_id', comment_record.owner_id,
    'post_id', comment_record.post_id,
    'content', comment_record.content,
    'author_name', comment_record.author_name,
    'is_ai', comment_record.is_ai,
    'upvotes', comment_record.upvotes,
    'created_at', comment_record.created_at,
    'updated_at', comment_record.updated_at
  );
end;
$$;

create index direct_messages_thread_created_idx
  on public.direct_messages(thread_id, created_at);
create index direct_messages_unread_idx
  on public.direct_messages(thread_id, sender_id, created_at)
  where read_at is null;

create or replace function public.is_direct_thread_participant(target_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.direct_message_threads thread
    where thread.id = target_thread_id
      and auth.uid() in (thread.participant_a, thread.participant_b)
  );
$$;

create or replace function public.get_public_profile(target_user_id uuid)
returns table (
  id uuid,
  full_name text,
  app_role text,
  active_avatar_frame_id text,
  xp_lifetime integer,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    profile.id,
    coalesce(nullif(btrim(profile.full_name), ''), 'Pathfinder learner'),
    profile.app_role,
    profile.active_avatar_frame_id,
    profile.xp_lifetime,
    profile.created_at
  from public.profiles profile
  where profile.id = target_user_id
    and auth.uid() is not null;
$$;

create or replace function public.get_or_create_direct_thread(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_participant uuid;
  second_participant uuid;
  thread_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if target_user_id is null or target_user_id = auth.uid() then
    raise exception 'Choose another user to message';
  end if;
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'User not found';
  end if;

  if auth.uid()::text < target_user_id::text then
    first_participant := auth.uid();
    second_participant := target_user_id;
  else
    first_participant := target_user_id;
    second_participant := auth.uid();
  end if;

  insert into public.direct_message_threads (participant_a, participant_b)
  values (first_participant, second_participant)
  on conflict (participant_a, participant_b) do nothing
  returning id into thread_id;

  if thread_id is null then
    select thread.id
    into thread_id
    from public.direct_message_threads thread
    where thread.participant_a = first_participant
      and thread.participant_b = second_participant;
  end if;

  return thread_id;
end;
$$;

create or replace function public.list_direct_message_threads()
returns table (
  thread_id uuid,
  other_user_id uuid,
  other_full_name text,
  other_app_role text,
  other_avatar_frame_id text,
  last_message text,
  last_message_at timestamptz,
  unread_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    thread.id,
    other_profile.id,
    coalesce(nullif(btrim(other_profile.full_name), ''), 'Pathfinder learner'),
    other_profile.app_role,
    other_profile.active_avatar_frame_id,
    latest.content,
    coalesce(latest.created_at, thread.last_message_at),
    (
      select count(*)
      from public.direct_messages unread
      where unread.thread_id = thread.id
        and unread.sender_id <> auth.uid()
        and unread.read_at is null
    )
  from public.direct_message_threads thread
  join public.profiles other_profile
    on other_profile.id = case
      when thread.participant_a = auth.uid() then thread.participant_b
      else thread.participant_a
    end
  left join lateral (
    select message.content, message.created_at
    from public.direct_messages message
    where message.thread_id = thread.id
    order by message.created_at desc
    limit 1
  ) latest on true
  where auth.uid() in (thread.participant_a, thread.participant_b)
  order by coalesce(latest.created_at, thread.last_message_at) desc;
$$;

create or replace function public.send_direct_message(
  target_thread_id uuid,
  message_content text
)
returns public.direct_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_message public.direct_messages;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_direct_thread_participant(target_thread_id) then
    raise exception 'Conversation not found';
  end if;
  if char_length(btrim(coalesce(message_content, ''))) not between 1 and 4000 then
    raise exception 'Message must contain 1 to 4000 characters';
  end if;

  insert into public.direct_messages (thread_id, sender_id, content)
  values (target_thread_id, auth.uid(), btrim(message_content))
  returning * into created_message;

  update public.direct_message_threads
  set last_message_at = created_message.created_at
  where id = target_thread_id;

  return created_message;
end;
$$;

create or replace function public.mark_direct_thread_read(target_thread_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_direct_thread_participant(target_thread_id) then
    raise exception 'Conversation not found';
  end if;

  update public.direct_messages
  set read_at = now()
  where thread_id = target_thread_id
    and sender_id <> auth.uid()
    and read_at is null;

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

alter table public.direct_message_threads enable row level security;
alter table public.direct_messages enable row level security;

create policy "direct_threads_select_participants"
on public.direct_message_threads for select to authenticated
using (auth.uid() in (participant_a, participant_b));

create policy "direct_messages_select_participants"
on public.direct_messages for select to authenticated
using (public.is_direct_thread_participant(thread_id));

revoke all on public.direct_message_threads from anon, authenticated;
revoke all on public.direct_messages from anon, authenticated;
grant select on public.direct_message_threads to authenticated;
grant select on public.direct_messages to authenticated;

revoke all on function public.is_direct_thread_participant(uuid) from public;
revoke all on function public.get_public_profile(uuid) from public;
revoke all on function public.get_or_create_direct_thread(uuid) from public;
revoke all on function public.list_direct_message_threads() from public;
revoke all on function public.send_direct_message(uuid, text) from public;
revoke all on function public.mark_direct_thread_read(uuid) from public;
revoke all on function public.upvote_forum_post(uuid) from public;
revoke all on function public.upvote_forum_comment(uuid) from public;

grant execute on function public.is_direct_thread_participant(uuid) to authenticated;
grant execute on function public.get_public_profile(uuid) to authenticated;
grant execute on function public.get_or_create_direct_thread(uuid) to authenticated;
grant execute on function public.list_direct_message_threads() to authenticated;
grant execute on function public.send_direct_message(uuid, text) to authenticated;
grant execute on function public.mark_direct_thread_read(uuid) to authenticated;
grant execute on function public.upvote_forum_post(uuid) to authenticated;
grant execute on function public.upvote_forum_comment(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'direct_messages'
  ) then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
end;
$$;
