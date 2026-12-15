-- Option indices in the fixed addition bank. Null preserves the skip path
-- and all plans that existed before placement was introduced.
alter table public.learning_plans add column placement_answers integer[] check (
  placement_answers is null or (
    array_dims(placement_answers) is not distinct from '[1:6]' and
    array_position(placement_answers, null) is null and
    placement_answers <@ array[0,1,2]
  )
);

create table public.skill_retests (
  id uuid primary key,
  plan_id uuid not null references public.learning_plans(id) on delete cascade,
  skill text not null check (skill in ('place','simple','carry')),
  form integer not null check (form in (0,1)),
  answers integer[] not null check (
    array_dims(answers) is not distinct from '[1:2]' and
    array_position(answers, null) is null and
    answers <@ array[0,1,2]
  ),
  created_at timestamptz not null default statement_timestamp()
);

create index skill_retests_plan_time_idx on public.skill_retests(plan_id, created_at desc, id desc);
alter table public.skill_retests enable row level security;
revoke all on public.skill_retests from public, anon, authenticated;
grant select on public.skill_retests to authenticated;
create policy "skill_retests_select_own" on public.skill_retests for select to authenticated
using (exists (select 1 from public.learning_plans p
  where p.id = plan_id and p.owner_id = (select auth.uid())));

create function public.record_skill_retest(p_id uuid, p_plan_id uuid, p_skill text, p_form integer, p_answers integer[])
returns public.skill_retests
language plpgsql security definer set search_path = ''
as $$
declare
  saved public.skill_retests%rowtype;
begin
  perform 1 from public.learning_plans p where p.id = p_plan_id and p.owner_id = auth.uid()
    and p.status = 'active' and p.placement_answers is not null for share;
  if not found then
    raise sqlstate 'PT404' using message = 'Placement plan not available.';
  end if;

  insert into public.skill_retests(id, plan_id, skill, form, answers)
  values (p_id, p_plan_id, p_skill, p_form, p_answers)
  on conflict (id) do nothing returning * into saved;
  if not found then
    select * into saved from public.skill_retests r
    where r.id = p_id and r.plan_id = p_plan_id and r.skill = p_skill and r.form = p_form and r.answers = p_answers;
    if not found then
      raise sqlstate 'PT409' using message = 'Retest already recorded.';
    end if;
  end if;
  return saved;
end;
$$;

revoke all on function public.record_skill_retest(uuid, uuid, text, integer, integer[]) from public, anon;
grant execute on function public.record_skill_retest(uuid, uuid, text, integer, integer[]) to authenticated;
