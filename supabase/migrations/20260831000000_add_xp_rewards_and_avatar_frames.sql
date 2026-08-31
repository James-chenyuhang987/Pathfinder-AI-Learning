alter table public.profiles
  add column if not exists xp_balance integer not null default 0
    check (xp_balance >= 0),
  add column if not exists xp_lifetime integer not null default 0
    check (xp_lifetime >= 0),
  add column if not exists onboarding_completed_at timestamptz;

alter table public.check_in_records
  add column if not exists grading_submission_id uuid,
  add column if not exists xp_awarded integer not null default 0
    check (xp_awarded >= 0),
  add column if not exists generated_by_server boolean not null default false
    check (generated_by_server in (true, false));

alter table public.forum_posts
  add column if not exists xp_awarded integer not null default 0
    check (xp_awarded between 0 and 200);

create table if not exists public.avatar_frames (
  id text primary key,
  price integer not null check (price > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.avatar_frames (id, price, sort_order)
values
  ('ember', 300, 10),
  ('aurora', 700, 20),
  ('scholar', 1400, 30),
  ('constellation', 2800, 40)
on conflict (id) do update
set
  price = excluded.price,
  sort_order = excluded.sort_order;

alter table public.profiles
  add column if not exists active_avatar_frame_id text
    references public.avatar_frames(id) on delete set null;

create table if not exists public.user_avatar_frames (
  user_id uuid not null references public.profiles(id) on delete cascade,
  frame_id text not null references public.avatar_frames(id) on delete restrict,
  acquired_at timestamptz not null default now(),
  primary key (user_id, frame_id)
);

create table if not exists public.xp_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null check (amount <> 0),
  source_type text not null
    check (source_type in ('check_in', 'forum_post', 'avatar_frame')),
  source_id text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, source_type, source_id)
);

create index if not exists xp_transactions_user_created_idx
  on public.xp_transactions(user_id, created_at desc);

alter table public.avatar_frames enable row level security;
alter table public.user_avatar_frames enable row level security;
alter table public.xp_transactions enable row level security;

create policy "avatar_frames_select_available"
on public.avatar_frames for select to authenticated
using (
  is_active
  or exists (
    select 1
    from public.user_avatar_frames owned
    where owned.user_id = auth.uid()
      and owned.frame_id = avatar_frames.id
  )
);

create policy "user_avatar_frames_select_own"
on public.user_avatar_frames for select to authenticated
using (user_id = auth.uid());

create policy "xp_transactions_select_own"
on public.xp_transactions for select to authenticated
using (user_id = auth.uid());

create or replace function public.credit_xp(
  p_user_id uuid,
  p_amount integer,
  p_source_type text,
  p_source_id text,
  p_description text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_amount <= 0 then
    return false;
  end if;

  insert into public.xp_transactions (
    user_id,
    amount,
    source_type,
    source_id,
    description
  )
  values (
    p_user_id,
    p_amount,
    p_source_type,
    p_source_id,
    p_description
  )
  on conflict (user_id, source_type, source_id) do nothing;

  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then
    return false;
  end if;

  update public.profiles
  set
    xp_balance = xp_balance + p_amount,
    xp_lifetime = xp_lifetime + p_amount,
    updated_at = now()
  where id = p_user_id;

  return true;
end;
$$;

create or replace function public.award_completed_check_in_xp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reward integer;
  credited boolean;
begin
  if new.status <> 'completed' or new.basic_accuracy is null then
    new.xp_awarded := 0;
    return new;
  end if;

  if not new.generated_by_server then
    new.xp_awarded := 0;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'completed' and old.xp_awarded > 0 then
      new.xp_awarded := old.xp_awarded;
      return new;
    end if;
  end if;

  reward := round(
    coalesce(new.basic_accuracy, 0)
    + coalesce(new.advanced_accuracy, 0) * 1.5
  );

  credited := public.credit_xp(
    new.owner_id,
    reward,
    'check_in',
    new.date::text,
    'Completed learning mission'
  );
  new.xp_awarded := case when credited then reward else 0 end;
  return new;
end;
$$;

drop trigger if exists award_completed_check_in_xp
on public.check_in_records;
create trigger award_completed_check_in_xp
before insert or update of status, basic_accuracy, advanced_accuracy
on public.check_in_records
for each row execute function public.award_completed_check_in_xp();

drop policy if exists "check_ins_insert_own_plan" on public.check_in_records;
revoke insert, update, delete on public.check_in_records from authenticated;

create or replace function public.claim_check_in_grading(
  p_user_id uuid,
  p_check_in_id uuid,
  p_submission_id uuid,
  p_basic_answers jsonb,
  p_advanced_answers jsonb
)
returns public.check_in_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  check_in_row public.check_in_records%rowtype;
begin
  if p_submission_id is null then
    raise exception 'Grading submission ID is required';
  end if;

  if jsonb_typeof(p_basic_answers) <> 'array'
    or jsonb_typeof(p_advanced_answers) <> 'array'
  then
    raise exception 'Answers must be JSON arrays';
  end if;

  select *
  into check_in_row
  from public.check_in_records
  where id = p_check_in_id
    and owner_id = p_user_id
  for update;

  if not found then
    raise exception 'Check-in record not found';
  end if;

  if check_in_row.status = 'completed' then
    return check_in_row;
  end if;

  if check_in_row.status not in ('pending_answers', 'pending_grading') then
    raise exception 'Check-in record is not ready for grading';
  end if;

  update public.check_in_records
  set
    user_answers_basic = p_basic_answers,
    user_answers_advanced = p_advanced_answers,
    grading_submission_id = p_submission_id,
    status = 'pending_grading',
    updated_at = now()
  where id = check_in_row.id
  returning * into check_in_row;

  return check_in_row;
end;
$$;

create or replace function public.complete_check_in_grading(
  p_user_id uuid,
  p_check_in_id uuid,
  p_submission_id uuid,
  p_grading_result text,
  p_basic_accuracy integer,
  p_advanced_accuracy integer,
  p_overall_accuracy integer,
  p_adaptive_message text,
  p_new_errors jsonb
)
returns public.check_in_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  check_in_row public.check_in_records%rowtype;
begin
  if p_grading_result is null or btrim(p_grading_result) = '' then
    raise exception 'Grading result is required';
  end if;

  if p_basic_accuracy not between 0 and 100
    or p_overall_accuracy not between 0 and 100
    or (
      p_advanced_accuracy is not null
      and p_advanced_accuracy not between 0 and 100
    )
  then
    raise exception 'Invalid grading accuracy';
  end if;

  if p_new_errors is null or jsonb_typeof(p_new_errors) <> 'array' then
    raise exception 'New errors must be a JSON array';
  end if;

  select *
  into check_in_row
  from public.check_in_records
  where id = p_check_in_id
    and owner_id = p_user_id
  for update;

  if not found then
    raise exception 'Check-in record not found';
  end if;

  if check_in_row.status = 'completed' then
    return check_in_row;
  end if;

  if check_in_row.status <> 'pending_grading' then
    raise exception 'Check-in record is not ready for grading';
  end if;

  if check_in_row.grading_submission_id is distinct from p_submission_id then
    raise exception 'Grading submission was superseded';
  end if;

  insert into public.error_book_entries (
    owner_id,
    created_by,
    plan_id,
    check_in_id,
    error_date,
    day_number,
    original_question,
    question_condensed,
    user_answer,
    correct_answer,
    error_reason,
    core_test_point,
    question_type,
    review_completed,
    error_count
  )
  select
    check_in_row.owner_id,
    check_in_row.created_by,
    check_in_row.plan_id,
    check_in_row.id,
    check_in_row.date,
    check_in_row.day_number,
    error_row.original_question,
    error_row.question_condensed,
    error_row.user_answer,
    error_row.correct_answer,
    error_row.error_reason,
    error_row.core_test_point,
    error_row.question_type,
    false,
    1
  from jsonb_to_recordset(p_new_errors) as error_row(
    original_question text,
    question_condensed text,
    user_answer text,
    correct_answer text,
    error_reason text,
    core_test_point text,
    question_type text
  )
  where not exists (
    select 1
    from public.error_book_entries existing
    where existing.check_in_id = check_in_row.id
      and existing.question_type = error_row.question_type
      and existing.original_question = error_row.original_question
      and existing.user_answer is not distinct from error_row.user_answer
  );

  update public.check_in_records
  set
    grading_result = p_grading_result,
    basic_accuracy = p_basic_accuracy,
    advanced_accuracy = p_advanced_accuracy,
    overall_accuracy = p_overall_accuracy,
    adaptive_message = coalesce(p_adaptive_message, ''),
    grading_submission_id = null,
    status = 'completed',
    updated_at = now()
  where id = check_in_row.id
  returning * into check_in_row;

  return check_in_row;
end;
$$;

create or replace function public.award_approved_forum_post_xp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reward integer;
  credited boolean;
begin
  if new.status <> 'approved' or coalesce(new.xp_reward, 0) <= 0 then
    new.xp_awarded := 0;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'approved' and old.xp_awarded > 0 then
      new.xp_awarded := old.xp_awarded;
      return new;
    end if;
  end if;

  reward := least(new.xp_reward, 200);
  credited := public.credit_xp(
    new.owner_id,
    reward,
    'forum_post',
    current_date::text,
    'Published an approved forum post'
  );
  new.xp_awarded := case when credited then reward else 0 end;
  return new;
end;
$$;

drop trigger if exists award_approved_forum_post_xp
on public.forum_posts;
drop trigger if exists zz_award_approved_forum_post_xp
on public.forum_posts;
create trigger zz_award_approved_forum_post_xp
before insert or update of status, xp_reward, content
on public.forum_posts
for each row execute function public.award_approved_forum_post_xp();

insert into public.xp_transactions (
  user_id,
  amount,
  source_type,
  source_id,
  description,
  created_at
)
select distinct on (post.owner_id, post.created_at::date)
  post.owner_id,
  least(post.xp_reward, 200),
  'forum_post',
  post.created_at::date::text,
  'Published an approved forum post',
  post.created_at
from public.forum_posts post
where post.status = 'approved'
  and post.xp_reward > 0
order by
  post.owner_id,
  post.created_at::date,
  post.created_at,
  post.id
on conflict (user_id, source_type, source_id) do nothing;

with first_rewards as (
  select distinct on (post.owner_id, post.created_at::date)
    post.id,
    least(post.xp_reward, 200) as amount
  from public.forum_posts post
  where post.status = 'approved'
    and post.xp_reward > 0
  order by
    post.owner_id,
    post.created_at::date,
    post.created_at,
    post.id
)
update public.forum_posts post
set xp_awarded = first_rewards.amount
from first_rewards
where post.id = first_rewards.id;

update public.profiles profile
set
  xp_balance = totals.earned,
  xp_lifetime = totals.earned
from (
  select user_id, sum(amount)::integer as earned
  from public.xp_transactions
  where amount > 0
  group by user_id
) totals
where profile.id = totals.user_id;

create or replace function public.purchase_avatar_frame(p_frame_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_row public.profiles%rowtype;
  frame_row public.avatar_frames%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into profile_row
  from public.profiles
  where id = auth.uid()
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  select *
  into frame_row
  from public.avatar_frames
  where id = p_frame_id
    and is_active = true;

  if not found then
    raise exception 'Avatar frame is not available';
  end if;

  if exists (
    select 1
    from public.user_avatar_frames
    where user_id = auth.uid()
      and frame_id = p_frame_id
  ) then
    update public.profiles
    set active_avatar_frame_id = p_frame_id, updated_at = now()
    where id = auth.uid();

    return jsonb_build_object(
      'already_owned', true,
      'frame_id', p_frame_id,
      'xp_balance', profile_row.xp_balance
    );
  end if;

  if profile_row.xp_balance < frame_row.price then
    raise exception 'Not enough EXP';
  end if;

  insert into public.user_avatar_frames (user_id, frame_id)
  values (auth.uid(), p_frame_id);

  insert into public.xp_transactions (
    user_id,
    amount,
    source_type,
    source_id,
    description
  )
  values (
    auth.uid(),
    -frame_row.price,
    'avatar_frame',
    p_frame_id,
    'Redeemed an avatar frame'
  );

  update public.profiles
  set
    xp_balance = xp_balance - frame_row.price,
    active_avatar_frame_id = p_frame_id,
    updated_at = now()
  where id = auth.uid();

  return jsonb_build_object(
    'already_owned', false,
    'frame_id', p_frame_id,
    'xp_balance', profile_row.xp_balance - frame_row.price
  );
end;
$$;

create or replace function public.equip_avatar_frame(p_frame_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  balance integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_frame_id is not null and not exists (
    select 1
    from public.user_avatar_frames
    where user_id = auth.uid()
      and frame_id = p_frame_id
  ) then
    raise exception 'Avatar frame is not owned';
  end if;

  update public.profiles
  set active_avatar_frame_id = p_frame_id, updated_at = now()
  where id = auth.uid()
  returning xp_balance into balance;

  if not found then
    raise exception 'Profile not found';
  end if;

  return jsonb_build_object(
    'frame_id', p_frame_id,
    'xp_balance', balance
  );
end;
$$;

create or replace function public.complete_onboarding()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  completed_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.profiles
  set
    onboarding_completed_at = coalesce(onboarding_completed_at, now()),
    updated_at = now()
  where id = auth.uid()
  returning onboarding_completed_at into completed_at;

  if not found then
    raise exception 'Profile not found';
  end if;

  return completed_at;
end;
$$;

revoke all on public.avatar_frames from anon;
revoke all on public.user_avatar_frames from anon;
revoke all on public.xp_transactions from anon;
revoke all on public.avatar_frames from authenticated;
revoke all on public.user_avatar_frames from authenticated;
revoke all on public.xp_transactions from authenticated;
grant select on public.avatar_frames to authenticated;
grant select on public.user_avatar_frames to authenticated;
grant select on public.xp_transactions to authenticated;

revoke all on function public.credit_xp(uuid, integer, text, text, text) from public;
revoke all on function public.award_completed_check_in_xp() from public;
revoke all on function public.award_approved_forum_post_xp() from public;
revoke all on function public.purchase_avatar_frame(text) from public;
revoke all on function public.equip_avatar_frame(text) from public;
revoke all on function public.complete_onboarding() from public;
revoke all on function public.claim_check_in_grading(
  uuid, uuid, uuid, jsonb, jsonb
) from public;
revoke all on function public.complete_check_in_grading(
  uuid, uuid, uuid, text, integer, integer, integer, text, jsonb
) from public;
grant execute on function public.purchase_avatar_frame(text) to authenticated;
grant execute on function public.equip_avatar_frame(text) to authenticated;
grant execute on function public.complete_onboarding() to authenticated;
grant execute on function public.claim_check_in_grading(
  uuid, uuid, uuid, jsonb, jsonb
) to service_role;
grant execute on function public.complete_check_in_grading(
  uuid, uuid, uuid, text, integer, integer, integer, text, jsonb
) to service_role;
