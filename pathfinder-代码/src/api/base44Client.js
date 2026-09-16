import { supabase, supabaseConfigurationError } from "@/api/supabaseClient";

const ENTITY_DEFINITIONS = {
  LearningPlan: {
    table: "learning_plans",
    createColumns: ["id"],
    columns: [
      "program_name",
      "current_foundation",
      "total_duration",
      "start_date",
      "minimum_goal",
      "sprint_goal",
      "daily_available_minutes",
      "conflict_avoidance_start",
      "conflict_avoidance_end",
      "conflict_reason",
      "full_plan_content",
      "current_day",
      "current_phase",
      "status",
    ],
  },
  CheckInRecord: {
    table: "check_in_records",
    columns: [
      "plan_id",
      "day_number",
      "date",
      "scenario_type",
      "content",
      "status",
      "user_answers_basic",
      "user_answers_advanced",
      "grading_result",
      "basic_accuracy",
      "advanced_accuracy",
      "overall_accuracy",
      "adaptive_message",
    ],
  },
  ErrorBookEntry: {
    table: "error_book_entries",
    columns: [
      "plan_id",
      "check_in_id",
      "error_date",
      "day_number",
      "original_question",
      "question_condensed",
      "user_answer",
      "correct_answer",
      "error_reason",
      "core_test_point",
      "question_type",
      "review_completed",
      "error_count",
    ],
  },
  Classroom: {
    table: "classrooms",
    columns: ["teacher_email", "teacher_name", "class_code", "class_name"],
    virtualColumns: ["student_emails"],
  },
  ForumPost: {
    table: "forum_posts",
    readColumns: [
      "id",
      "owner_id",
      "title",
      "content",
      "author_name",
      "source",
      "ai_approved",
      "ai_review_note",
      "status",
      "tags",
      "xp_reward",
      "xp_awarded",
      "upvotes",
      "created_at",
      "updated_at",
    ],
    columns: [
      "title",
      "content",
      "author_email",
      "author_name",
      "source",
      "ai_approved",
      "ai_review_note",
      "status",
      "tags",
      "xp_reward",
    ],
    virtualColumns: ["upvotes", "upvoted_by"],
  },
  ForumComment: {
    table: "forum_comments",
    readColumns: [
      "id",
      "owner_id",
      "post_id",
      "content",
      "author_name",
      "is_ai",
      "upvotes",
      "created_at",
      "updated_at",
    ],
    columns: ["post_id", "content", "author_email", "author_name", "is_ai"],
    virtualColumns: ["upvotes", "upvoted_by"],
  },
};

const DATE_COLUMNS = new Set([
  "start_date",
  "conflict_avoidance_start",
  "conflict_avoidance_end",
  "date",
  "error_date",
]);

function assertConfigured() {
  if (supabaseConfigurationError) {
    throw new Error(supabaseConfigurationError);
  }
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

function normalizeRow(row) {
  if (!row) return row;
  return {
    ...row,
    created_date: row.created_at,
    updated_date: row.updated_at,
  };
}

function sanitizePayload(entityName, payload, additionalColumns = []) {
  const definition = ENTITY_DEFINITIONS[entityName];
  const allowed = new Set([...definition.columns, ...additionalColumns]);
  const virtual = new Set(definition.virtualColumns || []);
  const result = {};

  Object.entries(payload).forEach(([key, value]) => {
    if (virtual.has(key) || key === "created_by") return;
    if (!allowed.has(key)) {
      throw new Error(`${entityName} does not support the field "${key}".`);
    }
    result[key] = DATE_COLUMNS.has(key) && value === "" ? null : value;
  });
  return result;
}

async function currentProfile() {
  assertConfigured();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Authentication required.");

  const profile = unwrap(await supabase
    .from("profiles")
    .select("*")
    .eq("id", authData.user.id)
    .single());

  return {
    ...normalizeRow(profile),
    email: profile.email || authData.user.email,
  };
}

async function hydrateRows(entityName, rows) {
  const normalized = rows.map(normalizeRow);
  if (!normalized.length) return normalized;

  if (entityName === "Classroom") {
    const memberships = unwrap(await supabase
      .from("classroom_memberships")
      .select("classroom_id, student_email")
      .in("classroom_id", normalized.map((row) => row.id)));
    const emailsByClassroom = memberships.reduce((groups, membership) => {
      (groups[membership.classroom_id] ||= []).push(membership.student_email);
      return groups;
    }, {});
    return normalized.map((row) => ({
      ...row,
      student_emails: emailsByClassroom[row.id] || [],
    }));
  }

  const voteTable = entityName === "ForumPost"
    ? "forum_post_votes"
    : entityName === "ForumComment"
      ? "forum_comment_votes"
      : null;
  if (!voteTable) return normalized;

  const foreignKey = entityName === "ForumPost" ? "post_id" : "comment_id";
  const votes = unwrap(await supabase
    .from(voteTable)
    .select(foreignKey)
    .in(foreignKey, normalized.map((row) => row.id)));
  const votedIds = new Set(votes.map((vote) => vote[foreignKey]));
  const { data: authData } = await supabase.auth.getUser();
  const email = authData.user?.email;

  return normalized.map((row) => ({
    ...row,
    upvoted_by: votedIds.has(row.id) && email ? [email] : [],
  }));
}

function applyFilters(query, filters) {
  return Object.entries(filters || {}).reduce((nextQuery, [key, value]) => {
    const column = key === "created_date" ? "created_at" : key;
    if (value === null) return nextQuery.is(column, null);
    if (Array.isArray(value)) return nextQuery.in(column, value);
    return nextQuery.eq(column, value);
  }, query);
}

function applySort(query, sort) {
  if (!sort) return query;
  const descending = sort.startsWith("-");
  const requestedColumn = descending ? sort.slice(1) : sort;
  const column = requestedColumn === "created_date" ? "created_at" : requestedColumn;
  return query.order(column, { ascending: !descending });
}

function createEntityAdapter(entityName) {
  const definition = ENTITY_DEFINITIONS[entityName];

  const read = async (filters = {}, sort, limit) => {
    assertConfigured();
    let query = supabase
      .from(definition.table)
      .select(definition.readColumns?.join(",") || "*");
    query = applyFilters(query, filters);
    query = applySort(query, sort);
    if (limit) query = query.limit(limit);
    return hydrateRows(entityName, unwrap(await query));
  };

  return {
    filter: read,
    list: (sort, limit) => read({}, sort, limit),
    async create(payload) {
      assertConfigured();
      const row = unwrap(await supabase
        .from(definition.table)
        .insert(sanitizePayload(entityName, payload, definition.createColumns))
        .select(definition.readColumns?.join(",") || "*")
        .single());
      return (await hydrateRows(entityName, [row]))[0];
    },
    async update(id, payload) {
      assertConfigured();
      if (
        entityName === "ForumPost" &&
        Object.keys(payload).every((key) => ["upvotes", "upvoted_by"].includes(key))
      ) {
        return operations.upvoteForumPost(id);
      }
      if (
        entityName === "ForumComment" &&
        Object.keys(payload).every((key) => ["upvotes", "upvoted_by"].includes(key))
      ) {
        return operations.upvoteForumComment(id);
      }
      const row = unwrap(await supabase
        .from(definition.table)
        .update(sanitizePayload(entityName, payload))
        .eq("id", id)
        .select(definition.readColumns?.join(",") || "*")
        .single());
      return (await hydrateRows(entityName, [row]))[0];
    },
    async bulkCreate(items) {
      if (!items.length) return [];
      assertConfigured();
      const rows = unwrap(await supabase
        .from(definition.table)
        .insert(items.map((item) => sanitizePayload(entityName, item, definition.createColumns)))
        .select(definition.readColumns?.join(",") || "*"));
      return hydrateRows(entityName, rows);
    },
  };
}

async function invokeFunction(body) {
  assertConfigured();
  const { data, error } = await supabase.functions.invoke("ai", { body });
  if (error) {
    let message = error.message;
    try {
      const details = await error.context?.json();
      message = details?.error || message;
    } catch {
      // The SDK error remains the most useful message when no JSON body is available.
    }
    throw new Error(message);
  }
  return data;
}

async function loadConversation(conversationId) {
  const conversation = unwrap(await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .single());
  const messages = unwrap(await supabase
    .from("conversation_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true }));
  return {
    ...normalizeRow(conversation),
    messages: messages.map(normalizeRow),
  };
}

export const operations = {
  async getPublicProfile(userId) {
    const rows = unwrap(await supabase.rpc("get_public_profile", {
      target_user_id: userId,
    }));
    return rows[0] ? normalizeRow(rows[0]) : null;
  },
  async listDirectMessageThreads() {
    const rows = unwrap(await supabase.rpc("list_direct_message_threads"));
    return rows.map(normalizeRow);
  },
  async getOrCreateDirectThread(userId) {
    return unwrap(await supabase.rpc("get_or_create_direct_thread", {
      target_user_id: userId,
    }));
  },
  async listDirectMessages(threadId) {
    const rows = unwrap(await supabase
      .from("direct_messages")
      .select("*")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: true }));
    return rows.map(normalizeRow);
  },
  async sendDirectMessage(threadId, content) {
    const row = unwrap(await supabase.rpc("send_direct_message", {
      target_thread_id: threadId,
      message_content: content,
    }));
    return normalizeRow(row);
  },
  async markDirectThreadRead(threadId) {
    return unwrap(await supabase.rpc("mark_direct_thread_read", {
      target_thread_id: threadId,
    }));
  },
  subscribeToDirectMessages(threadId, callback) {
    const channel = supabase
      .channel(`direct-messages:${threadId}:${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `thread_id=eq.${threadId}`,
        },
        (payload) => callback(normalizeRow(payload.new)),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  },
  async activateLearningPlan(planId) {
    const row = unwrap(await supabase.rpc("activate_learning_plan", { p_plan_id: planId }));
    return normalizeRow(row);
  },
  async createClassroom(className, requestedCode) {
    const row = unwrap(await supabase.rpc("create_classroom", {
      p_class_name: className,
      p_requested_code: requestedCode,
    }));
    return (await hydrateRows("Classroom", [row]))[0];
  },
  async joinClassroom(code = null) {
    return unwrap(await supabase.rpc("join_classroom", {
      p_code: code || null,
    }));
  },
  async upvoteForumPost(postId) {
    const row = unwrap(await supabase.rpc("upvote_forum_post", { p_post_id: postId }));
    return (await hydrateRows("ForumPost", [row]))[0];
  },
  async upvoteForumComment(commentId) {
    const row = unwrap(await supabase.rpc("upvote_forum_comment", { p_comment_id: commentId }));
    return (await hydrateRows("ForumComment", [row]))[0];
  },
  async moderateForumPost(title, content) {
    return invokeFunction({ action: "moderate_forum_post", title, content });
  },
  async createForumReply(postId) {
    return invokeFunction({ action: "forum_reply", post_id: postId });
  },
  async gradeCheckIn(recordId, answers) {
    return invokeFunction({
      action: "grade_check_in",
      record_id: recordId,
      basic_answers: answers.basic,
      advanced_answers: answers.advanced,
    });
  },
  async createCheckIn(planId) {
    return invokeFunction({
      action: "create_check_in",
      plan_id: planId,
    });
  },
  async getAvatarShopData() {
    assertConfigured();
    const [frames, ownedFrames, transactions] = await Promise.all([
      supabase
        .from("avatar_frames")
        .select("*")
        .order("sort_order", { ascending: true }),
      supabase
        .from("user_avatar_frames")
        .select("*")
        .order("acquired_at", { ascending: false }),
      supabase
        .from("xp_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    return {
      frames: unwrap(frames).map(normalizeRow),
      ownedFrames: unwrap(ownedFrames).map(normalizeRow),
      transactions: unwrap(transactions).map(normalizeRow),
    };
  },
  async purchaseAvatarFrame(frameId) {
    return unwrap(await supabase.rpc("purchase_avatar_frame", {
      p_frame_id: frameId,
    }));
  },
  async equipAvatarFrame(frameId) {
    return unwrap(await supabase.rpc("equip_avatar_frame", {
      p_frame_id: frameId || null,
    }));
  },
  async completeOnboarding() {
    return unwrap(await supabase.rpc("complete_onboarding"));
  },
};

const entities = Object.fromEntries(
  Object.keys(ENTITY_DEFINITIONS).map((name) => [name, createEntityAdapter(name)]),
);

export const base44 = {
  entities,
  operations,
  auth: {
    me: currentProfile,
    async updateMe(payload) {
      const allowed = new Set(["full_name"]);
      const invalidKey = Object.keys(payload).find((key) => !allowed.has(key));
      if (invalidKey) throw new Error(`Profile field "${invalidKey}" cannot be updated.`);
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Authentication required.");
      unwrap(await supabase.from("profiles").update(payload).eq("id", authData.user.id));
      return currentProfile();
    },
    async signInWithPassword(email, password) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      if (!data.user || !data.session) {
        const sessionError = Object.assign(
          new Error("Password sign-in did not create a session."),
          { code: "signin_session_missing" },
        );
        throw sessionError;
      }
      return data;
    },
    async signUpWithPassword(email, password) {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: normalizedEmail.split("@")[0],
          },
        },
      });
      if (error) throw error;
      if (!data.user || !data.session) {
        const sessionError = Object.assign(
          new Error("Email confirmation is required before signing in."),
          { code: "signup_confirmation_required" },
        );
        throw sessionError;
      }
      return data;
    },
    async resendSignupConfirmation(email) {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
      });
      if (error) throw error;
      return data;
    },
    async signInWithGitHub() {
      const redirectTo = `${window.location.origin}${window.location.pathname}#/Dashboard`;
      unwrap(await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo,
          scopes: "read:user user:email",
        },
      }));
    },
    async logout() {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
  },
  integrations: {
    Core: {
      async InvokeLLM(payload) {
        const response = await invokeFunction({ action: "invoke", ...payload });
        return response.result;
      },
    },
  },
  agents: {
    async createConversation(payload) {
      const row = unwrap(await supabase
        .from("conversations")
        .insert(payload)
        .select()
        .single());
      return { ...normalizeRow(row), messages: [] };
    },
    subscribeToConversation(conversationId, callback) {
      let active = true;
      let requestVersion = 0;
      const refresh = async () => {
        const version = ++requestVersion;
        try {
          const conversation = await loadConversation(conversationId);
          if (active && version === requestVersion) callback(conversation);
        } catch (error) {
          if (active) console.error("Failed to refresh conversation:", error);
        }
      };
      const channel = supabase
        .channel(`conversation:${conversationId}:${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "conversation_messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          refresh,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") refresh();
        });

      return () => {
        active = false;
        requestVersion += 1;
        void supabase.removeChannel(channel);
      };
    },
    async addMessage(conversation, message) {
      const conversationId = typeof conversation === "string" ? conversation : conversation.id;
      const response = await invokeFunction({
        action: "chat_message",
        conversation_id: conversationId,
        message,
      });
      return response.message;
    },
    async listConversations(options = {}) {
      const { q = {}, sort, limit } =
        /** @type {{ q?: Record<string, unknown>, sort?: string, limit?: number }} */ (options);
      let query = supabase.from("conversations").select("*");
      query = applyFilters(query, q);
      query = applySort(query, sort);
      if (limit) query = query.limit(limit);
      const conversations = unwrap(await query);
      if (!conversations.length) return [];
      const messages = unwrap(await supabase
        .from("conversation_messages")
        .select("*")
        .in("conversation_id", conversations.map((conversation) => conversation.id))
        .order("created_at", { ascending: true }));
      const groupedMessages = messages.reduce((groups, message) => {
        (groups[message.conversation_id] ||= []).push(normalizeRow(message));
        return groups;
      }, {});
      return conversations.map((conversation) => ({
        ...normalizeRow(conversation),
        created_by_id: conversation.created_by,
        messages: groupedMessages[conversation.id] || [],
      }));
    },
  },
};
