import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { localStatus } from "./local-stack.mjs";

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = localStatus();
const appUrl = "http://127.0.0.1:" + Number(process.env.PATHFINDER_PORT || 5173);
const config = { auth: { persistSession: false, autoRefreshToken: false, flowType: "pkce" } };
const admin = createClient(API_URL, SERVICE_ROLE_KEY, config);
const users = [];
function unwrap({ data, error }) {
  if (error) throw new Error([error.code, error.message].filter(Boolean).join(" — "));
  return data;
}
async function register(role) {
  const client = createClient(API_URL, ANON_KEY, config);
  const email = "pathfinder-" + role + "-" + randomUUID() + "@example.test";
  const password = randomUUID() + "A1!";
  const { user, session } = unwrap(await client.auth.signUp({ email, password }));
  assert.ok(user?.id);
  users.push(user.id);
  assert.ok(session?.access_token);
  const profile = unwrap(await client.from("profiles").select("*").eq("id", user.id).single());
  assert.equal(profile.email, email);
  assert.equal(profile.role, "user");
  assert.equal(profile.app_role, null);
  assert.equal(profile.xp_balance, 0);
  unwrap(await client.auth.signOut({ scope: "local" }));
  assert.equal(unwrap(await client.auth.getSession()).session, null);
  const login = unwrap(await client.auth.signInWithPassword({ email, password }));
  assert.equal(login.user.id, user.id);
  return { client, user, token: login.session.access_token };
}

async function ai(token, body) {
  const response = await fetch(appUrl + "/functions/v1/ai", {
    method: "POST", headers: { apikey: ANON_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(265000),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(body.action + " " + response.status + " " + payload.error);
  return payload;
}

async function checkClasswork(teacher, learner, other, room) {
  const id = randomUUID();
  const source = ["A triangle has three sides.", "A square has four sides.", "A pentagon has five sides."];
  const questions = ["triangle", "square", "pentagon"].map((shape, answer) => ({
    prompt: "How many sides does a " + shape + " have?", choices: ["3", "4", "5"], answer,
    explanation: source[answer], paragraph: answer + 1, quote: source[answer],
  }));
  const assignment = { p_id: id, p_title: "Shapes", p_due_at: new Date(Date.now() + 3600000).toISOString(),
    p_questions: questions, p_paragraphs: source };
  const publish = (client, changes = {}) => client.rpc("publish_class_assignment", { ...assignment, ...changes });
  const open = (client, target = id) => client.rpc("get_class_assignment", { p_id: target });
  const submit = (client, answers, target = id) => client.rpc("submit_class_assignment", { p_id: target, p_answers: answers });
  const list = async (client) => unwrap(await client.rpc("list_class_assignments"));
  assert.equal((await publish(learner)).error?.code, "PT403");
  assert.equal((await publish(teacher, { p_due_at: "2000-01-01T00:00:00Z" })).error?.code, "PT400");
  for (const change of [{ answer: 3 }, { choices: ["3", "4", "4"] }, { quote: "no such quote" }, { paragraph: 8 }]) {
    assert.equal((await publish(teacher, { p_questions: [{ ...questions[0], ...change }, ...questions.slice(1)] })).error?.code, "PT400");
  }
  assert.equal(unwrap(await publish(teacher)), id);
  assert.equal(unwrap(await publish(teacher)), id);
  assert.equal((await publish(teacher, { p_title: "Replaced" })).error?.code, "PT409");
  assert.equal((await list(learner)).length, 1);
  assert.equal((await list(teacher)).length, 1);
  assert.deepEqual(await list(other), []);
  assert.equal((await open(other)).error?.code, "PT404");
  assert.equal((await submit(other, [0,1,2])).error?.code, "PT404");
  assert.equal((await submit(teacher, [0,1,2])).error?.code, "PT404");
  for (const table of ["class_assignments", "class_assignment_submissions"]) {
    assert.ok((await learner.from(table).select("*")).error);
  }
  const before = unwrap(await open(learner));
  assert.deepEqual(before.questions, questions.map(({ prompt, choices }) => ({ prompt, choices })));
  assert.ok(!before.members && !before.paragraphs && !before.answers);
  assert.deepEqual(unwrap(await open(teacher)).mistakes.map((m) => m.count), [0,0,0]);
  for (const invalid of [[], [0,1], [null,1,1], [0,1,3], [0,1,2,1]]) {
    assert.equal((await submit(learner, invalid)).error?.code, "PT400");
  }
  const result = unwrap(await submit(learner, [0,0,2]));
  assert.equal(result.correct_count, 2);
  assert.deepEqual(result.questions, questions);
  assert.deepEqual(result.paragraphs, source);
  assert.deepEqual(unwrap(await submit(learner, [0,1,2])), result);
  const report = unwrap(await open(teacher));
  assert.equal(report.members[0].correct_count, 2);
  assert.deepEqual(report.mistakes[0], { number: 2, count: 1 });
  const closed = unwrap(await admin.from("class_assignments").insert({
    id: randomUUID(), classroom_id: room.id, title: "Closed", questions, paragraphs: source,
    created_at: "2000-01-01T00:00:00Z", due_at: "2000-01-02T00:00:00Z",
  }).select().single());
  assert.equal(unwrap(await open(learner, closed.id)).closed, true);
  assert.equal((await submit(learner, [0,1,2], closed.id)).error?.code, "PT409");
  console.info("PASS • Private answer keys, source verification, deadlines, single submission and teacher statistics");
  return async () => {
    assert.deepEqual(await list(learner), []);
    assert.equal((await open(learner)).error?.code, "PT404");
    assert.equal((await submit(learner, [0,0,2])).error?.code, "PT404");
    const report = unwrap(await open(teacher));
    assert.deepEqual(report.members, []);
    assert.deepEqual(report.mistakes.map((m) => m.count), [0,0,0]);
  };
}

async function checkRetests(learner, teacher, other, plan) {
  const save = (client, changes = {}) => client.rpc("record_skill_retest", {
    p_id: attempt, p_plan_id: plan.id, p_skill: "carry", p_form: 0, p_answers: [1, 2], ...changes,
  });
  const attempt = randomUUID();
  assert.equal((await save(learner)).error?.code, "PT404");
  for (const invalid of [[], [1, 2], [1, 2, 0, 1, 2, 3], [1, 2, 0, 1, 2, null]]) {
    assert.ok((await learner.from("learning_plans").update({ placement_answers: invalid }).eq("id", plan.id)).error);
  }
  unwrap(await learner.from("learning_plans").update({
    status: "active", program_name: "Addition within 100", placement_answers: [1, 2, 0, 1, 0, 0],
  }).eq("id", plan.id));
  for (const client of [teacher, other]) assert.equal((await save(client)).error?.code, "PT404");
  assert.ok((await save(learner, { p_answers: [0,3] })).error);
  assert.ok((await save(learner, { p_form: 2 })).error);
  const row = unwrap(await save(learner));
  assert.deepEqual(unwrap(await save(learner)), row);
  assert.equal((await save(learner, { p_answers: [0,0] })).error?.code, "PT409");
  for (const client of [learner, teacher, other]) {
    const saved = unwrap(await client.from("skill_retests").select("*").eq("plan_id", plan.id));
    assert.deepEqual(saved, client === learner ? [row] : []);
  }
  console.info("PASS • Placement constraints, retest ownership, idempotent retry and private history");
}

async function run() {
  const { client: learner, user, token } = await register("student");
  unwrap(await learner.rpc("join_classroom", { p_code: null }));
  const plan = unwrap(await learner.from("learning_plans").insert({
    program_name: "Introduction to addition", current_foundation: "Count to 20",
    minimum_goal: "Add two positive integers", sprint_goal: "Add three small numbers",
    total_duration: "3 days", daily_available_minutes: 20,
    full_plan_content: "Day 1: Addition up to 10. Day 2: Adding up to 20. Day 3: Review.",
    status: "provisioning",
  }).select().single());
  assert.equal(plan.owner_id, user.id);
  console.info("PASS • Registration, profile trigger, local sign-out, sign-in, student setup and plan persistence");

  if (process.argv.includes("--model")) {
    const { result } = await ai(token, { action: "invoke", prompt: "Give one short equation showing how to add 2 and 3. Only the equation." });
    assert.ok(result.length && result.includes("5"));
    console.info("PASS • Model response through the authenticated Edge Function");
    const { record } = await ai(token, { action: "create_check_in", plan_id: plan.id });
    assert.equal(record.status, "pending_answers");
    assert.equal(record.generated_by_server, true);
    assert.match(record.content, /Advanced Sprint Questions/);
    console.info("PASS • Model generated and validated a complete lesson");
    const active = unwrap(await learner.rpc("activate_learning_plan", { p_plan_id: plan.id }));
    assert.equal(active.status, "active");
    const answers = { action: "grade_check_in", record_id: record.id,
      basic_answers: Array(10).fill("0"), advanced_answers: Array(5).fill("0") };
    const { record: graded } = await ai(token, answers);
    assert.equal(graded.status, "completed");
    assert.ok(Number.isInteger(graded.overall_accuracy));
    const entries = unwrap(await learner.from("error_book_entries").select("*").eq("check_in_id", record.id));
    assert.ok(entries.length > 0);
    assert.equal(entries.length, 15 - graded.basic_accuracy / 10 - graded.advanced_accuracy / 20);
    assert.equal((await ai(token, answers)).already_completed, true);
    console.info("PASS • Real model grading, error book and idempotent resubmission");
    return;
  }

  const { client: teacher } = await register("teacher");
  const { client: other, user: peer } = await register("peer");
  const room = unwrap(await teacher.rpc("create_classroom", { p_class_name: "Geometry", p_requested_code: null }));
  assert.match(room.class_code, /^[A-Z2-9]{6}$/);
  const visiblePlans = async (client) => unwrap(await client.from("learning_plans").select("id").eq("owner_id", user.id));
  assert.equal((await visiblePlans(teacher)).length, 0);
  assert.ok((await learner.rpc("join_classroom", { p_code: "INVALID" })).error);
  unwrap(await learner.rpc("join_classroom", { p_code: room.class_code.toLowerCase() }));
  assert.equal((await visiblePlans(teacher)).length, 1);
  assert.equal((await visiblePlans(other)).length, 0);
  assert.equal(unwrap(await teacher.from("classroom_memberships").select("*").eq("classroom_id", room.id)).length, 1);
  await checkRetests(learner, teacher, other, plan);
  const checkRevocation = await checkClasswork(teacher, learner, other, room);
  unwrap(await learner.rpc("join_classroom", { p_code: null }));
  await checkRevocation();
  assert.equal((await visiblePlans(teacher)).length, 0);
  console.info("PASS • Class code, teacher access, unrelated student isolation and leaving a class");

  const thread = unwrap(await learner.rpc("get_or_create_direct_thread", { target_user_id: peer.id }));
  const sent = unwrap(await learner.rpc("send_direct_message", { target_thread_id: thread, message_content: "Study together?" }));
  assert.equal(sent.sender_id, user.id);
  const messages = async (client) => unwrap(await client.from("direct_messages").select("id").eq("thread_id", thread));
  assert.equal((await messages(other)).length, 1);
  assert.equal((await messages(teacher)).length, 0);
  unwrap(await other.rpc("mark_direct_thread_read", { target_thread_id: thread }));
  const threadList = unwrap(await other.rpc("list_direct_message_threads"));
  assert.equal(Number(threadList[0].unread_count), 0);
  console.info("PASS • Private message delivery, read state and participant isolation");
  const name = unwrap(await learner.from("profiles").update({ full_name: "Lin" }).eq("id", user.id).select().single());
  assert.equal(name.full_name, "Lin");
  assert.ok(unwrap(await learner.rpc("complete_onboarding")));
  assert.ok(unwrap(await learner.from("avatar_frames").select("id")).length);
  console.info("PASS • Profile update, tutorial persistence and rewards catalog");
}

try {
  await run();
} finally {
  const results = await Promise.allSettled(users.reverse().map(async (id) => unwrap(await admin.auth.admin.deleteUser(id))));
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length) throw new Error("Failed to clean up " + failed.length + " temporary local users.");
  console.info("Removed this run's local test accounts.");
}
