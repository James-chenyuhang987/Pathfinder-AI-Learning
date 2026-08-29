create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  app_role text check (app_role in ('student', 'teacher')),
  class_code text,
  joined_class_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.current_user_email()
returns text
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(
    auth.jwt() ->> 'email',
    (select email from auth.users where id = auth.uid())
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select role = 'admin' from public.profiles where id = auth.uid()),
    false
  );
$$;

create table public.learning_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  program_name text not null,
  current_foundation text not null default '',
  total_duration text not null default '',
  start_date date,
  minimum_goal text not null default '',
  sprint_goal text not null default '',
  daily_available_minutes integer not null default 60 check (daily_available_minutes between 10 and 480),
  conflict_avoidance_start date,
  conflict_avoidance_end date,
  conflict_reason text,
  full_plan_content text,
  current_day integer not null default 1 check (current_day >= 1),
  current_phase text not null default 'intensive',
  status text not null default 'provisioning'
    check (status in ('provisioning', 'active', 'archived', 'generation_failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index one_active_learning_plan_per_user
on public.learning_plans(owner_id)
where status = 'active';

create index learning_plans_owner_status_idx
on public.learning_plans(owner_id, status, created_at desc);

create table public.check_in_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  plan_id uuid not null references public.learning_plans(id) on delete cascade,
  day_number integer not null check (day_number >= 1),
  date date not null default current_date,
  scenario_type text not null default 'daily_checkin',
  content text not null,
  status text not null default 'pending_answers'
    check (status in ('pending_answers', 'pending_grading', 'completed')),
  user_answers_basic jsonb,
  user_answers_advanced jsonb,
  grading_result text,
  basic_accuracy integer check (basic_accuracy between 0 and 100),
  advanced_accuracy integer check (advanced_accuracy between 0 and 100),
  overall_accuracy integer check (overall_accuracy between 0 and 100),
  adaptive_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, day_number)
);

create index check_in_records_owner_plan_idx
on public.check_in_records(owner_id, plan_id, day_number desc);

create table public.error_book_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  plan_id uuid not null references public.learning_plans(id) on delete cascade,
  check_in_id uuid references public.check_in_records(id) on delete set null,
  error_date date not null default current_date,
  day_number integer not null check (day_number >= 1),
  original_question text not null,
  question_condensed text,
  user_answer text,
  correct_answer text,
  error_reason text,
  core_test_point text not null,
  question_type text not null check (question_type in ('basic', 'advanced')),
  review_completed boolean not null default false,
  error_count integer not null default 1 check (error_count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index error_book_entries_owner_plan_idx
on public.error_book_entries(owner_id, plan_id, created_at desc);

create table public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  teacher_email text not null default public.current_user_email(),
  teacher_name text not null,
  class_code text not null unique check (class_code ~ '^[A-Z2-9]{6}$'),
  class_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id)
);

create table public.classroom_memberships (
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_email text not null,
  joined_at timestamptz not null default now(),
  primary key (classroom_id, student_id),
  unique (student_id)
);

create index classroom_memberships_classroom_idx
on public.classroom_memberships(classroom_id);

create or replace function public.teacher_can_access_user(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.classrooms c
    join public.classroom_memberships m on m.classroom_id = c.id
    where c.teacher_id = auth.uid()
      and m.student_id = target_user_id
  );
$$;

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  title text not null check (char_length(title) between 1 and 300),
  content text not null check (char_length(content) between 1 and 20000),
  author_email text not null default public.current_user_email(),
  author_name text not null,
  source text not null default 'user_direct',
  ai_approved boolean not null default false,
  ai_review_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  tags text[] not null default '{}',
  xp_reward integer not null default 0 check (xp_reward between 0 and 1000),
  upvotes integer not null default 0 check (upvotes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index forum_posts_status_created_idx
on public.forum_posts(status, created_at desc);

create table public.forum_comments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  post_id uuid not null references public.forum_posts(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 10000),
  author_email text not null default public.current_user_email(),
  author_name text not null,
  is_ai boolean not null default false,
  upvotes integer not null default 0 check (upvotes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index forum_comments_post_created_idx
on public.forum_comments(post_id, created_at);

create table public.forum_post_votes (
  post_id uuid not null references public.forum_posts(id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, voter_id)
);

create table public.forum_comment_votes (
  comment_id uuid not null references public.forum_comments(id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, voter_id)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_by text not null default public.current_user_email(),
  agent_name text not null default 'learning_guide',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index conversations_owner_created_idx
on public.conversations(owner_id, created_at desc);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null check (char_length(content) between 1 and 60000),
  created_at timestamptz not null default now()
);

create index conversation_messages_conversation_created_idx
on public.conversation_messages(conversation_id, created_at);

create table public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);

create index ai_requests_user_action_created_idx
on public.ai_requests(user_id, action, created_at desc);

create or replace function public.stamp_owner_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null then
    new.owner_id = auth.uid();
    new.created_by = public.current_user_email();
  end if;
  return new;
end;
$$;

create or replace function public.stamp_forum_author()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  profile_record public.profiles;
begin
  if auth.uid() is not null then
    select * into profile_record from public.profiles where id = auth.uid();
    new.owner_id = auth.uid();
    new.created_by = profile_record.email;
    new.author_email = profile_record.email;
    new.author_name = coalesce(profile_record.full_name, split_part(profile_record.email, '@', 1));
    if tg_table_name = 'forum_posts' then
      new.ai_approved = false;
      new.status = 'pending';
      new.ai_review_note = null;
      new.xp_reward = 0;
    else
      new.is_ai = false;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.stamp_classroom_teacher()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  profile_record public.profiles;
begin
  if auth.uid() is not null then
    select * into profile_record from public.profiles where id = auth.uid();
    new.teacher_id = auth.uid();
    new.teacher_email = profile_record.email;
    new.teacher_name = coalesce(profile_record.full_name, split_part(profile_record.email, '@', 1));
  end if;
  return new;
end;
$$;

create trigger learning_plans_stamp_owner before insert on public.learning_plans
for each row execute function public.stamp_owner_fields();
create trigger check_in_records_stamp_owner before insert on public.check_in_records
for each row execute function public.stamp_owner_fields();
create trigger error_book_entries_stamp_owner before insert on public.error_book_entries
for each row execute function public.stamp_owner_fields();
create trigger conversations_stamp_owner before insert on public.conversations
for each row execute function public.stamp_owner_fields();
create trigger forum_posts_stamp_author before insert on public.forum_posts
for each row execute function public.stamp_forum_author();
create trigger forum_comments_stamp_author before insert on public.forum_comments
for each row execute function public.stamp_forum_author();
create trigger classrooms_stamp_teacher before insert on public.classrooms
for each row execute function public.stamp_classroom_teacher();

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger learning_plans_set_updated_at before update on public.learning_plans
for each row execute function public.set_updated_at();
create trigger check_in_records_set_updated_at before update on public.check_in_records
for each row execute function public.set_updated_at();
create trigger error_book_entries_set_updated_at before update on public.error_book_entries
for each row execute function public.set_updated_at();
create trigger classrooms_set_updated_at before update on public.classrooms
for each row execute function public.set_updated_at();
create trigger forum_posts_set_updated_at before update on public.forum_posts
for each row execute function public.set_updated_at();
create trigger forum_comments_set_updated_at before update on public.forum_comments
for each row execute function public.set_updated_at();
create trigger conversations_set_updated_at before update on public.conversations
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.learning_plans enable row level security;
alter table public.check_in_records enable row level security;
alter table public.error_book_entries enable row level security;
alter table public.classrooms enable row level security;
alter table public.classroom_memberships enable row level security;
alter table public.forum_posts enable row level security;
alter table public.forum_comments enable row level security;
alter table public.forum_post_votes enable row level security;
alter table public.forum_comment_votes enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.ai_requests enable row level security;

create or replace function public.is_classroom_member(target_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.classroom_memberships
    where classroom_id = target_classroom_id and student_id = auth.uid()
  );
$$;

create or replace function public.is_classroom_teacher(target_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.classrooms
    where id = target_classroom_id and teacher_id = auth.uid()
  );
$$;

create policy "profiles_select_authorized"
on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or public.teacher_can_access_user(id)
);

create policy "profiles_update_own"
on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "learning_plans_select_authorized"
on public.learning_plans for select to authenticated
using (
  owner_id = auth.uid()
  or public.is_admin()
  or public.teacher_can_access_user(owner_id)
);

create policy "learning_plans_insert_own"
on public.learning_plans for insert to authenticated
with check (owner_id = auth.uid());

create policy "learning_plans_update_own"
on public.learning_plans for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy "learning_plans_delete_own"
on public.learning_plans for delete to authenticated
using (owner_id = auth.uid());

create policy "check_ins_select_authorized"
on public.check_in_records for select to authenticated
using (
  owner_id = auth.uid()
  or public.is_admin()
  or public.teacher_can_access_user(owner_id)
);

create policy "check_ins_insert_own_plan"
on public.check_in_records for insert to authenticated
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.learning_plans p
    where p.id = plan_id and p.owner_id = auth.uid()
  )
);

create policy "check_ins_update_own"
on public.check_in_records for update to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.learning_plans p
    where p.id = plan_id and p.owner_id = auth.uid()
  )
);

create policy "check_ins_delete_own"
on public.check_in_records for delete to authenticated
using (owner_id = auth.uid());

create policy "errors_select_authorized"
on public.error_book_entries for select to authenticated
using (
  owner_id = auth.uid()
  or public.is_admin()
  or public.teacher_can_access_user(owner_id)
);

create policy "errors_insert_own_plan"
on public.error_book_entries for insert to authenticated
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.learning_plans p
    where p.id = plan_id and p.owner_id = auth.uid()
  )
  and (
    check_in_id is null
    or exists (
      select 1 from public.check_in_records c
      where c.id = check_in_id
        and c.plan_id = error_book_entries.plan_id
        and c.owner_id = auth.uid()
    )
  )
);

create policy "errors_update_own"
on public.error_book_entries for update to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.learning_plans p
    where p.id = plan_id and p.owner_id = auth.uid()
  )
  and (
    check_in_id is null
    or exists (
      select 1 from public.check_in_records c
      where c.id = check_in_id
        and c.plan_id = error_book_entries.plan_id
        and c.owner_id = auth.uid()
    )
  )
);

create policy "errors_delete_own"
on public.error_book_entries for delete to authenticated
using (owner_id = auth.uid());

create policy "classrooms_select_authorized"
on public.classrooms for select to authenticated
using (
  teacher_id = auth.uid()
  or public.is_admin()
  or public.is_classroom_member(id)
);

create policy "classrooms_insert_teacher"
on public.classrooms for insert to authenticated
with check (teacher_id = auth.uid());

create policy "classrooms_update_teacher"
on public.classrooms for update to authenticated
using (teacher_id = auth.uid())
with check (teacher_id = auth.uid());

create policy "classrooms_delete_teacher"
on public.classrooms for delete to authenticated
using (teacher_id = auth.uid());

create policy "memberships_select_authorized"
on public.classroom_memberships for select to authenticated
using (
  student_id = auth.uid()
  or public.is_admin()
  or public.is_classroom_teacher(classroom_id)
);

create policy "forum_posts_select_visible"
on public.forum_posts for select to authenticated
using (status = 'approved' or owner_id = auth.uid() or public.is_admin());

create policy "forum_posts_insert_pending"
on public.forum_posts for insert to authenticated
with check (
  owner_id = auth.uid()
  and status = 'pending'
  and ai_approved = false
);

create policy "forum_posts_update_own"
on public.forum_posts for update to authenticated
using (owner_id = auth.uid() or public.is_admin())
with check (owner_id = auth.uid() or public.is_admin());

create policy "forum_posts_delete_own"
on public.forum_posts for delete to authenticated
using (owner_id = auth.uid() or public.is_admin());

create policy "forum_comments_select_visible"
on public.forum_comments for select to authenticated
using (
  owner_id = auth.uid()
  or public.is_admin()
  or exists (
    select 1 from public.forum_posts p
    where p.id = post_id and p.status = 'approved'
  )
);

create policy "forum_comments_insert_user"
on public.forum_comments for insert to authenticated
with check (
  owner_id = auth.uid()
  and is_ai = false
  and exists (
    select 1 from public.forum_posts p
    where p.id = post_id and p.status = 'approved'
  )
);

create policy "forum_comments_update_own"
on public.forum_comments for update to authenticated
using (owner_id = auth.uid() or public.is_admin())
with check (
  (owner_id = auth.uid() and is_ai = false)
  or public.is_admin()
);

create policy "forum_comments_delete_own"
on public.forum_comments for delete to authenticated
using ((owner_id = auth.uid() and is_ai = false) or public.is_admin());

create policy "post_votes_select_own"
on public.forum_post_votes for select to authenticated
using (voter_id = auth.uid());

create policy "comment_votes_select_own"
on public.forum_comment_votes for select to authenticated
using (voter_id = auth.uid());

create policy "conversations_select_own_or_admin"
on public.conversations for select to authenticated
using (owner_id = auth.uid() or public.is_admin());

create policy "conversations_insert_own"
on public.conversations for insert to authenticated
with check (owner_id = auth.uid());

create policy "conversations_update_own"
on public.conversations for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy "conversations_delete_own"
on public.conversations for delete to authenticated
using (owner_id = auth.uid());

create policy "messages_select_own_or_admin"
on public.conversation_messages for select to authenticated
using (owner_id = auth.uid() or public.is_admin());

create or replace function public.activate_learning_plan(p_plan_id uuid)
returns public.learning_plans
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  activated public.learning_plans;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  perform 1
  from public.learning_plans
  where id = p_plan_id and owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Learning plan not found';
  end if;

  update public.learning_plans
  set status = 'archived'
  where owner_id = auth.uid()
    and status = 'active'
    and id <> p_plan_id;

  update public.learning_plans
  set status = 'active'
  where id = p_plan_id
  returning * into activated;

  return activated;
end;
$$;

create or replace function public.generate_class_code()
returns text
language sql
volatile
set search_path = public
as $$
  select string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::integer, 1),
    ''
  )
  from generate_series(1, 6);
$$;

create or replace function public.create_classroom(
  p_class_name text,
  p_requested_code text default null
)
returns public.classrooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_classroom public.classrooms;
  created_classroom public.classrooms;
  candidate text;
  profile_record public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(p_class_name), '') is null then
    raise exception 'Class name is required';
  end if;

  select * into profile_record
  from public.profiles
  where id = auth.uid()
  for update;

  select * into existing_classroom
  from public.classrooms
  where teacher_id = auth.uid();

  if found then
    delete from public.classroom_memberships where student_id = auth.uid();
    update public.profiles
    set app_role = 'teacher',
        class_code = existing_classroom.class_code,
        joined_class_code = null
    where id = auth.uid();
    return existing_classroom;
  end if;

  delete from public.classroom_memberships where student_id = auth.uid();

  candidate := upper(trim(coalesce(p_requested_code, '')));
  if candidate !~ '^[A-Z2-9]{6}$' then
    candidate := public.generate_class_code();
  end if;

  for attempt in 1..10 loop
    begin
      insert into public.classrooms (
        teacher_id,
        teacher_email,
        teacher_name,
        class_code,
        class_name
      )
      values (
        auth.uid(),
        profile_record.email,
        coalesce(profile_record.full_name, split_part(profile_record.email, '@', 1)),
        candidate,
        trim(p_class_name)
      )
      returning * into created_classroom;
      exit;
    exception when unique_violation then
      candidate := public.generate_class_code();
    end;
  end loop;

  if created_classroom.id is null then
    raise exception 'Unable to allocate a unique class code';
  end if;

  update public.profiles
  set app_role = 'teacher', class_code = created_classroom.class_code, joined_class_code = null
  where id = auth.uid();

  return created_classroom;
end;
$$;

create or replace function public.join_classroom(p_code text default null)
returns public.classrooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  classroom_record public.classrooms;
  profile_record public.profiles;
  normalized_code text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into profile_record
  from public.profiles
  where id = auth.uid()
  for update;

  normalized_code := nullif(upper(trim(coalesce(p_code, ''))), '');
  if exists (
    select 1 from public.classrooms where teacher_id = auth.uid()
  ) then
    raise exception 'Teacher accounts cannot join a classroom';
  end if;

  if normalized_code is null then
    delete from public.classroom_memberships where student_id = auth.uid();
    update public.profiles
    set app_role = 'student', joined_class_code = null, class_code = null
    where id = auth.uid();
    return null;
  end if;

  select * into classroom_record
  from public.classrooms
  where class_code = normalized_code
  for update;
  if not found then
    raise exception 'Class code not found';
  end if;

  delete from public.classroom_memberships
  where student_id = auth.uid()
    and classroom_id <> classroom_record.id;

  insert into public.classroom_memberships (classroom_id, student_id, student_email)
  values (classroom_record.id, auth.uid(), profile_record.email)
  on conflict (classroom_id, student_id) do nothing;

  update public.profiles
  set app_role = 'student', joined_class_code = classroom_record.class_code, class_code = null
  where id = auth.uid();

  return classroom_record;
end;
$$;

create or replace function public.upvote_forum_post(p_post_id uuid)
returns public.forum_posts
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  post_record public.forum_posts;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into post_record
  from public.forum_posts
  where id = p_post_id and status = 'approved'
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

  return post_record;
end;
$$;

create or replace function public.upvote_forum_comment(p_comment_id uuid)
returns public.forum_comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  comment_record public.forum_comments;
  inserted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select c.* into comment_record
  from public.forum_comments c
  join public.forum_posts p on p.id = c.post_id
  where c.id = p_comment_id and p.status = 'approved'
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

  return comment_record;
end;
$$;

create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_count integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid quota configuration';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user_id::text || ':' || p_action));
  delete from public.ai_requests
  where created_at < now() - interval '1 day';

  select count(*) into request_count
  from public.ai_requests
  where user_id = p_user_id
    and action = p_action
    and created_at >= now() - make_interval(secs => p_window_seconds);

  if request_count >= p_limit then
    return false;
  end if;

  insert into public.ai_requests (user_id, action)
  values (p_user_id, p_action);
  return true;
end;
$$;

create or replace function public.append_conversation_exchange(
  p_conversation_id uuid,
  p_user_id uuid,
  p_user_content text,
  p_assistant_content text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  user_message public.conversation_messages;
  assistant_message public.conversation_messages;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if nullif(trim(p_user_content), '') is null
     or char_length(p_user_content) > 60000
     or nullif(trim(p_assistant_content), '') is null
     or char_length(p_assistant_content) > 60000 then
    raise exception 'Invalid conversation message';
  end if;
  if not exists (
    select 1
    from public.conversations
    where id = p_conversation_id and owner_id = p_user_id
  ) then
    raise exception 'Conversation not found';
  end if;

  insert into public.conversation_messages (
    conversation_id, owner_id, role, content
  )
  values (p_conversation_id, p_user_id, 'user', p_user_content)
  returning * into user_message;

  insert into public.conversation_messages (
    conversation_id, owner_id, role, content
  )
  values (p_conversation_id, p_user_id, 'assistant', p_assistant_content)
  returning * into assistant_message;

  return jsonb_build_object(
    'message', to_jsonb(user_message),
    'assistant_message', to_jsonb(assistant_message)
  );
end;
$$;

revoke all on function public.activate_learning_plan(uuid) from public;
revoke all on function public.create_classroom(text, text) from public;
revoke all on function public.join_classroom(text) from public;
revoke all on function public.upvote_forum_post(uuid) from public;
revoke all on function public.upvote_forum_comment(uuid) from public;
revoke all on function public.consume_ai_quota(uuid, text, integer, integer) from public;
revoke all on function public.append_conversation_exchange(uuid, uuid, text, text) from public;
grant execute on function public.activate_learning_plan(uuid) to authenticated;
grant execute on function public.create_classroom(text, text) to authenticated;
grant execute on function public.join_classroom(text) to authenticated;
grant execute on function public.upvote_forum_post(uuid) to authenticated;
grant execute on function public.upvote_forum_comment(uuid) to authenticated;
grant execute on function public.consume_ai_quota(uuid, text, integer, integer) to service_role;
grant execute on function public.append_conversation_exchange(uuid, uuid, text, text)
to service_role;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
revoke update on public.forum_posts from authenticated;
revoke update on public.forum_comments from authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversation_messages'
  ) then
    alter publication supabase_realtime add table public.conversation_messages;
  end if;
end;
$$;
