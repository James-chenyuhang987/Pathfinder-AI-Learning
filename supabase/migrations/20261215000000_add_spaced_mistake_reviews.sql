create table public.mistake_reviews (
  error_id uuid not null references public.error_book_entries(id) on delete cascade,
  due_on date not null,
  reviewed_on date not null,
  recalled boolean not null,
  interval_days integer not null check (interval_days in (1, 3, 7, 14, 30)),
  next_due_on date generated always as (reviewed_on + interval_days) stored,
  primary key (error_id, due_on),
  check (due_on <= reviewed_on)
);

alter table public.mistake_reviews enable row level security;
revoke all on public.mistake_reviews from public, anon, authenticated;
grant select on public.mistake_reviews to authenticated;

create policy "mistake_reviews_select_own"
on public.mistake_reviews for select to authenticated
using (exists (
  select 1 from public.error_book_entries as error
  where error.id = error_id and error.owner_id = (select auth.uid())
));

create function public.get_mistake_review_queue(question_limit integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with review_day as (
    select (statement_timestamp() at time zone 'UTC')::date as today
  ),
  schedule as materialized (
    select error.id, coalesce(last_review.next_due_on,
      (error.created_at at time zone 'UTC')::date + 1) as due_on
    from public.error_book_entries as error
    left join lateral (
      select review.next_due_on
      from public.mistake_reviews as review
      where review.error_id = error.id
      order by review.due_on desc
      limit 1
    ) as last_review on true
    where error.owner_id = (select auth.uid())
      and nullif(btrim(error.original_question), '') is not null
      and nullif(btrim(error.correct_answer), '') is not null
  ),
  batch as (
    select schedule.id, schedule.due_on
    from schedule, review_day
    where schedule.due_on <= review_day.today
    order by schedule.due_on, schedule.id
    limit greatest(0, least(5, coalesce(question_limit, 0)))
  )
  select jsonb_build_object(
    'due_count', (select count(*) from schedule where due_on <= review_day.today),
    'next_due_on', (select min(due_on) from schedule where due_on > review_day.today),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', batch.id,
        'due_on', batch.due_on,
        'question', error.original_question,
        'correct_answer', error.correct_answer,
        'explanation', error.error_reason,
        'topic', error.core_test_point
      ) order by batch.due_on, batch.id)
      from batch join public.error_book_entries as error on error.id = batch.id
    ), '[]'::jsonb)
  )
  from review_day;
$$;

create function public.record_mistake_review(
  target_error_id uuid, expected_due_on date, recalled_answer boolean
)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_due_on date;
  today date := (statement_timestamp() at time zone 'UTC')::date;
  previous public.mistake_reviews%rowtype;
  current_due_on date;
  interval_days integer;
begin
  if expected_due_on is null or recalled_answer is null then
    raise sqlstate 'PT400' using message = 'The review date and result are required.';
  end if;

  -- Serialize results for the same question, including its first review.
  select (error.created_at at time zone 'UTC')::date + 1
  into first_due_on
  from public.error_book_entries as error
  where error.id = target_error_id
    and error.owner_id = (select auth.uid())
    and nullif(btrim(error.original_question), '') is not null
    and nullif(btrim(error.correct_answer), '') is not null
  for no key update;

  if not found then
    raise sqlstate 'PT404' using message = 'This review question is unavailable.';
  end if;

  select * into previous
  from public.mistake_reviews as review
  where review.error_id = target_error_id
  order by review.due_on desc
  limit 1;

  if previous.due_on = expected_due_on and previous.recalled = recalled_answer then
    return previous.next_due_on;
  end if;

  current_due_on := coalesce(previous.next_due_on, first_due_on);
  if current_due_on <> expected_due_on or current_due_on > today then
    raise sqlstate 'PT409' using message = 'This review is no longer due.';
  end if;

  interval_days := case
    when not recalled_answer then 1
    when previous.interval_days = 3 then 7
    when previous.interval_days = 7 then 14
    when previous.interval_days in (14, 30) then 30
    else 3
  end;

  insert into public.mistake_reviews (error_id, due_on, reviewed_on, recalled, interval_days)
  values (target_error_id, current_due_on, today, recalled_answer, interval_days);
  return today + interval_days;
end;
$$;

revoke execute on function public.get_mistake_review_queue(integer) from public, anon;
revoke execute on function public.record_mistake_review(uuid, date, boolean) from public, anon;
grant execute on function public.get_mistake_review_queue(integer) to authenticated;
grant execute on function public.record_mistake_review(uuid, date, boolean) to authenticated;
