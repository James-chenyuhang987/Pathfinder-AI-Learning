-- Security hardening for client-exposed RPCs and future function defaults.
-- Keep internal reward/grading functions unavailable to browser roles even if
-- Supabase/PostgREST grants are changed elsewhere.

alter default privileges in schema public
  revoke execute on functions from anon, authenticated;

revoke all on function public.credit_xp(uuid, integer, text, text, text)
  from anon, authenticated;
revoke all on function public.award_completed_check_in_xp()
  from anon, authenticated;
revoke all on function public.award_approved_forum_post_xp()
  from anon, authenticated;
revoke all on function public.claim_check_in_grading(
  uuid, uuid, uuid, jsonb, jsonb
) from anon, authenticated;
revoke all on function public.complete_check_in_grading(
  uuid, uuid, uuid, text, integer, integer, integer, text, jsonb
) from anon, authenticated;

-- Grading is an internal service workflow. Keep the check inside the function
-- as defense in depth in case an execution grant is accidentally reintroduced.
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
  if auth.role() <> 'service_role' then
    raise exception 'Service role required';
  end if;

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
  if auth.role() <> 'service_role' then
    raise exception 'Service role required';
  end if;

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

revoke all on function public.claim_check_in_grading(
  uuid, uuid, uuid, jsonb, jsonb
) from anon, authenticated;
revoke all on function public.complete_check_in_grading(
  uuid, uuid, uuid, text, integer, integer, integer, text, jsonb
) from anon, authenticated;
grant execute on function public.claim_check_in_grading(
  uuid, uuid, uuid, jsonb, jsonb
) to service_role;
grant execute on function public.complete_check_in_grading(
  uuid, uuid, uuid, text, integer, integer, integer, text, jsonb
) to service_role;
