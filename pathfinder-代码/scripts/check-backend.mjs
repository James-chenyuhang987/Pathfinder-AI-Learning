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
  unwrap(await learner.rpc("join_classroom", { p_code: null }));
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
