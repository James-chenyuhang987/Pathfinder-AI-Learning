-- The answer key stays in the database until a student has submitted.
-- Access to both tables is through the role- and membership-checked RPCs.
create table public.class_assignments (
  id uuid primary key,
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 140),
  due_at timestamptz not null,
  created_at timestamptz not null default statement_timestamp(),
  questions jsonb not null,
  paragraphs jsonb not null,
  check (isfinite(due_at) and due_at > created_at)
);
create index class_assignments_due_idx on public.class_assignments(classroom_id, due_at, id);

create table public.class_assignment_submissions (
  assignment_id uuid not null references public.class_assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  answers integer[] not null,
  correct_count integer not null check (correct_count between 0 and 3),
  submitted_at timestamptz not null default statement_timestamp(),
  primary key (assignment_id, student_id)
);
alter table public.class_assignments enable row level security;
alter table public.class_assignment_submissions enable row level security;
revoke all on public.class_assignments, public.class_assignment_submissions from public, anon, authenticated;

create function public.publish_class_assignment(
  p_id uuid, p_title text, p_due_at timestamptz, p_questions jsonb, p_paragraphs jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  room uuid;
  item jsonb;
  section integer;
begin
  select c.id into room from public.classrooms c join public.profiles p on p.id = c.teacher_id
  where c.teacher_id = auth.uid() and p.app_role = 'teacher';
  if room is null then
    raise sqlstate 'PT403' using message = 'A teacher with a classroom is required.';
  end if;
  if p_id is null or coalesce(length(btrim(p_title)), 0) not between 1 and 140
      or p_due_at is null or not isfinite(p_due_at)
      or jsonb_typeof(p_questions) is distinct from 'array'
      or jsonb_typeof(p_paragraphs) is distinct from 'array' then
    raise sqlstate 'PT400' using message = 'Invalid assignment.';
  end if;
  if jsonb_array_length(p_questions) <> 3 or jsonb_array_length(p_paragraphs) > 200
      or length(p_paragraphs::text) > 26000 or length(p_questions::text) > 22000
      or exists (select 1 from jsonb_array_elements(p_paragraphs) src
        where jsonb_typeof(src) <> 'string' or btrim(src #>> '{}') = '')
      or (select count(distinct lower(btrim(q->>'prompt'))) from jsonb_array_elements(p_questions) q) <> 3 then
    raise sqlstate 'PT400' using message = 'Invalid questions or notes.';
  end if;
  for item in select value from jsonb_array_elements(p_questions) loop
    if jsonb_typeof(item->'prompt') is distinct from 'string'
        or length(btrim(item->>'prompt')) not between 1 and 600
        or jsonb_typeof(item->'explanation') is distinct from 'string'
        or length(btrim(item->>'explanation')) not between 1 and 1000
        or jsonb_typeof(item->'choices') is distinct from 'array'
        or jsonb_typeof(item->'answer') is distinct from 'number'
        or item->>'answer' not in ('0','1','2')
        or item - array['prompt','choices','answer','explanation','paragraph','quote'] <> '{}'::jsonb then
      raise sqlstate 'PT400' using message = 'Invalid question.';
    end if;
    if jsonb_array_length(item->'choices') <> 3 or
        (select count(distinct lower(btrim(choice #>> '{}')))
         from jsonb_array_elements(item->'choices') choice
         where jsonb_typeof(choice) = 'string' and length(btrim(choice #>> '{}')) between 1 and 300) <> 3 then
      raise sqlstate 'PT400' using message = 'Three distinct options are required.';
    end if;
    if jsonb_array_length(p_paragraphs) > 0 then
      if jsonb_typeof(item->'paragraph') is distinct from 'number' or item->>'paragraph' !~ '^[1-9][0-9]{0,2}$'
          or jsonb_typeof(item->'quote') is distinct from 'string' or length(btrim(item->>'quote')) not between 4 and 600 then
        raise sqlstate 'PT400' using message = 'Missing citation.';
      end if;
      section := (item->>'paragraph')::integer;
      if section > jsonb_array_length(p_paragraphs) or strpos(p_paragraphs->>(section - 1), item->>'quote') = 0 then
        raise sqlstate 'PT400' using message = 'Invalid citation.';
      end if;
    elsif item ?| array['paragraph','quote'] then
      raise sqlstate 'PT400' using message = 'Unexpected citation.';
    end if;
  end loop;

  -- Retrying after a lost response only succeeds for the same immutable quiz.
  if p_due_at > statement_timestamp() then
    insert into public.class_assignments(id, classroom_id, title, due_at, questions, paragraphs)
    values (p_id, room, btrim(p_title), p_due_at, p_questions, p_paragraphs)
    on conflict (id) do nothing;
    if found then return p_id; end if;
  end if;
  if exists (select 1 from public.class_assignments a where a.id = p_id and a.classroom_id = room
      and a.title = btrim(p_title) and a.due_at = p_due_at and a.questions = p_questions and a.paragraphs = p_paragraphs)
    then return p_id;
  end if;
  if p_due_at <= statement_timestamp() then
    raise sqlstate 'PT400' using message = 'Choose a future deadline.';
  end if;
  raise sqlstate 'PT409' using message = 'This assignment has already been published.';
end;
$$;

create function public.list_class_assignments()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'title', a.title, 'due_at', a.due_at,
    'submitted_at', s.submitted_at, 'correct_count', s.correct_count,
    'closed', a.due_at <= statement_timestamp()
  ) order by (a.due_at <= statement_timestamp() or s.submitted_at is not null),
    case when a.due_at > statement_timestamp() then a.due_at end,
    a.due_at desc, a.id), '[]'::jsonb)
  from public.profiles p
  join public.classrooms c on
    (p.app_role = 'teacher' and c.teacher_id = p.id) or
    (p.app_role = 'student' and exists (select 1 from public.classroom_memberships m
      where m.classroom_id = c.id and m.student_id = p.id))
  join public.class_assignments a on a.classroom_id = c.id
  left join public.class_assignment_submissions s on s.assignment_id = a.id and s.student_id = p.id
  where p.id = auth.uid();
$$;

create function public.get_class_assignment(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  teacher boolean;
  quiz public.class_assignments%rowtype;
  submission public.class_assignment_submissions%rowtype;
  result jsonb;
begin
  select a.* into quiz from public.class_assignments a where a.id = p_id;
  select p.app_role = 'teacher' into teacher from public.profiles p where p.id = auth.uid();
  if quiz.id is null or teacher is null or
      (teacher and not public.is_classroom_teacher(quiz.classroom_id)) or
      (not teacher and not public.is_classroom_member(quiz.classroom_id)) then
    raise sqlstate 'PT404' using message = 'Assignment unavailable.';
  end if;
  result := jsonb_build_object('id', quiz.id, 'title', quiz.title, 'due_at', quiz.due_at,
    'closed', quiz.due_at <= statement_timestamp());
  if teacher then
    return result || jsonb_build_object(
      'questions', quiz.questions, 'paragraphs', quiz.paragraphs,
      'members', (select coalesce(jsonb_agg(jsonb_build_object(
        'email', m.student_email, 'submitted_at', s.submitted_at, 'correct_count', s.correct_count
      ) order by m.student_email), '[]'::jsonb)
      from public.classroom_memberships m
      left join public.class_assignment_submissions s on s.assignment_id = p_id and s.student_id = m.student_id
      where m.classroom_id = quiz.classroom_id),
      'mistakes', (select jsonb_agg(jsonb_build_object('number', number, 'count', wrong)
          order by wrong desc, number) from (
        select q.number, count(s.student_id) filter (
          where s.answers[q.number] <> (q.item->>'answer')::integer
        ) as wrong
        from jsonb_array_elements(quiz.questions) with ordinality as q(item, number)
        left join (public.class_assignment_submissions s
          join public.classroom_memberships m on m.student_id = s.student_id and m.classroom_id = quiz.classroom_id)
        on s.assignment_id = p_id
        group by q.number
      ) counts)
    );
  end if;

  select * into submission from public.class_assignment_submissions
  where assignment_id = p_id and student_id = auth.uid();
  if found then
    return result || jsonb_build_object(
      'questions', quiz.questions, 'paragraphs', quiz.paragraphs,
      'answers', submission.answers, 'correct_count', submission.correct_count, 'submitted_at', submission.submitted_at
    );
  end if;
  return result || jsonb_build_object('questions', (
    select jsonb_agg(jsonb_build_object('prompt', q.item->'prompt', 'choices', q.item->'choices') order by q.number)
    from jsonb_array_elements(quiz.questions) with ordinality as q(item, number)
  ));
end;
$$;

create function public.submit_class_assignment(p_id uuid, p_answers integer[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  quiz public.class_assignments%rowtype;
  score integer;
begin
  select a.* into quiz from public.class_assignments a
  join public.classroom_memberships m on m.classroom_id = a.classroom_id
  join public.profiles p on p.id = m.student_id
  where a.id = p_id and m.student_id = auth.uid() and p.app_role = 'student'
  for share of m;
  if not found then
    raise sqlstate 'PT404' using message = 'Assignment unavailable.';
  end if;
  if array_dims(p_answers) is distinct from '[1:3]' or exists (
      select 1 from unnest(p_answers) choice where choice is null or choice not between 0 and 2) then
    raise sqlstate 'PT400' using message = 'Choose one option for each question.';
  end if;
  if quiz.due_at > statement_timestamp() then
    select count(*) into score from jsonb_array_elements(quiz.questions) with ordinality as q(item, number)
    where p_answers[q.number] = (q.item->>'answer')::integer;
    insert into public.class_assignment_submissions(assignment_id, student_id, answers, correct_count)
    values (p_id, auth.uid(), p_answers, score) on conflict do nothing;
  end if;
  if exists (select 1 from public.class_assignment_submissions s
      where s.assignment_id = p_id and s.student_id = auth.uid()) then
    return public.get_class_assignment(p_id);
  end if;
  raise sqlstate 'PT409' using message = 'Deadline passed.';
end;
$$;

revoke all on function public.publish_class_assignment(uuid, text, timestamptz, jsonb, jsonb),
  public.list_class_assignments(), public.get_class_assignment(uuid),
  public.submit_class_assignment(uuid, integer[]) from public, anon;
grant execute on function public.publish_class_assignment(uuid, text, timestamptz, jsonb, jsonb),
  public.list_class_assignments(), public.get_class_assignment(uuid),
  public.submit_class_assignment(uuid, integer[]) to authenticated;
