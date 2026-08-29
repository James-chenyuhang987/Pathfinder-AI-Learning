import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";
import {
  assertAllowedOrigin,
  corsHeaders,
  HttpError,
  jsonResponse,
} from "../_shared/http.ts";

type JsonSchema = Record<string, unknown>;
type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const MODERATION_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["approved", "reason", "improved_title", "tags", "xp_reward"],
  properties: {
    approved: { type: "boolean" },
    reason: { type: "string" },
    improved_title: { type: "string" },
    tags: { type: "array", items: { type: "string" }, maxItems: 8 },
    xp_reward: { type: "integer", minimum: 0, maximum: 200 },
  },
};

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, `${name} is not configured.`);
  return value;
}

function requiredString(value: unknown, field: string, maximumLength: number) {
  if (typeof value !== "string" || !value.trim()) {
    throw new HttpError(400, `${field} is required.`);
  }
  const normalized = value.trim();
  if (normalized.length > maximumLength) {
    throw new HttpError(400, `${field} exceeds ${maximumLength} characters.`);
  }
  return normalized;
}

function extractJson(text: string) {
  const unfenced = text.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = Math.min(
    ...["{", "["]
      .map((character) => unfenced.indexOf(character))
      .filter((index) => index >= 0),
  );
  const candidate = Number.isFinite(start) ? unfenced.slice(start) : unfenced;
  try {
    return JSON.parse(candidate);
  } catch {
    throw new HttpError(502, "The AI returned invalid structured data.");
  }
}

async function callModel(
  messages: ChatMessage[],
  responseSchema?: JsonSchema,
) {
  const apiKey = requiredEnvironment("AI_API_KEY");
  const baseUrl = (Deno.env.get("AI_BASE_URL") || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = Deno.env.get("AI_MODEL") || "gpt-4o-mini";
  const schemaInstruction = responseSchema
    ? `\nReturn only valid JSON matching this JSON Schema exactly:\n${JSON.stringify(responseSchema)}`
    : "";
  const requestMessages = [...messages];
  if (schemaInstruction) {
    if (requestMessages[0]?.role === "system") {
      requestMessages[0] = {
        ...requestMessages[0],
        content: requestMessages[0].content + schemaInstruction,
      };
    } else {
      requestMessages.unshift({ role: "system", content: schemaInstruction.trim() });
    }
  }

  const requestBody: Record<string, unknown> = {
    model,
    messages: requestMessages,
    temperature: responseSchema ? 0.1 : 0.5,
    max_tokens: 8192,
  };
  if (responseSchema) {
    requestBody.response_format = Deno.env.get("AI_JSON_SCHEMA_MODE") === "enabled"
      ? {
        type: "json_schema",
        json_schema: {
          name: "pathfinder_response",
          strict: true,
          schema: responseSchema,
        },
      }
      : { type: "json_object" };
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    console.error("AI provider request failed:", error);
    throw new HttpError(502, "The AI provider could not be reached.");
  }

  if (!response.ok) {
    console.error("AI provider rejected the request:", response.status, await response.text());
    throw new HttpError(502, `The AI provider rejected the request (${response.status}).`);
  }

  const payload = await response.json();
  const choice = payload?.choices?.[0];
  if (choice?.finish_reason === "length") {
    throw new HttpError(502, "The AI response exceeded the output limit.");
  }
  const content = choice?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new HttpError(502, "The AI provider returned an empty response.");
  }
  return content.trim();
}

async function consumeQuota(
  serviceClient: SupabaseClient,
  user: User,
  action: string,
  limit: number,
  windowSeconds: number,
) {
  const { data, error } = await serviceClient.rpc("consume_ai_quota", {
    p_user_id: user.id,
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  if (!data) throw new HttpError(429, "AI request limit reached. Please try again later.");
}

async function invokePrompt(
  body: Record<string, unknown>,
  serviceClient: SupabaseClient,
  user: User,
) {
  await consumeQuota(serviceClient, user, "invoke", 30, 600);
  const prompt = requiredString(body.prompt, "prompt", 60_000);
  const schema = body.response_json_schema;
  if (schema !== undefined && (typeof schema !== "object" || schema === null || Array.isArray(schema))) {
    throw new HttpError(400, "response_json_schema must be an object.");
  }
  if (schema && JSON.stringify(schema).length > 30_000) {
    throw new HttpError(400, "response_json_schema is too large.");
  }
  const result = await callModel(
    [
      {
        role: "system",
        content: "You are Pathfinder's learning workflow engine. Follow the user's educational task carefully. Never claim an operation succeeded when it did not.",
      },
      { role: "user", content: prompt },
    ],
    schema as JsonSchema | undefined,
  );
  return { result };
}

async function moderateForumPost(
  body: Record<string, unknown>,
  serviceClient: SupabaseClient,
  user: User,
) {
  await consumeQuota(serviceClient, user, "moderate_forum_post", 10, 600);
  const title = requiredString(body.title, "title", 300);
  const content = requiredString(body.content, "content", 20_000);
  const moderationText = await callModel(
    [
      {
        role: "system",
        content: "You moderate a Socratic learning forum. Approve thoughtful, safe, academically relevant questions that encourage reasoning. Reject spam, harassment, unsafe content, answer-dumping requests, and unrelated posts. Keep the reason concise.",
      },
      {
        role: "user",
        content: `Review this proposed post.\n\nTitle: ${title}\n\nContent:\n${content}`,
      },
    ],
    MODERATION_SCHEMA,
  );
  const moderation = extractJson(moderationText) as Record<string, unknown>;
  if (
    typeof moderation.approved !== "boolean" ||
    typeof moderation.reason !== "string" ||
    typeof moderation.improved_title !== "string" ||
    !Array.isArray(moderation.tags) ||
    typeof moderation.xp_reward !== "number"
  ) {
    throw new HttpError(502, "The AI moderation result was incomplete.");
  }

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("email, full_name")
    .eq("id", user.id)
    .single();
  if (profileError) throw profileError;

  const approved = moderation.approved;
  const improvedTitle = approved && moderation.improved_title.trim()
    ? moderation.improved_title.trim().slice(0, 300)
    : title;
  const tags = moderation.tags
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.trim().slice(0, 50))
    .filter(Boolean)
    .slice(0, 8);
  const xpReward = approved
    ? Math.max(0, Math.min(200, Math.round(moderation.xp_reward)))
    : 0;
  const normalizedModeration = {
    approved,
    reason: moderation.reason.trim(),
    improved_title: improvedTitle,
    tags,
    xp_reward: xpReward,
  };

  const { data: post, error: postError } = await serviceClient
    .from("forum_posts")
    .insert({
      owner_id: user.id,
      created_by: profile.email,
      title: improvedTitle,
      content,
      author_email: profile.email,
      author_name: profile.full_name || profile.email.split("@")[0],
      source: "user_direct",
      ai_approved: approved,
      ai_review_note: normalizedModeration.reason,
      status: approved ? "approved" : "rejected",
      tags,
      xp_reward: xpReward,
    })
    .select()
    .single();
  if (postError) throw postError;
  return { moderation: normalizedModeration, post };
}

async function createForumReply(
  body: Record<string, unknown>,
  serviceClient: SupabaseClient,
  user: User,
) {
  await consumeQuota(serviceClient, user, "forum_reply", 10, 600);
  const postId = requiredString(body.post_id, "post_id", 100);
  const { data: post, error: postError } = await serviceClient
    .from("forum_posts")
    .select("id, title, content, status")
    .eq("id", postId)
    .single();
  if (postError || post?.status !== "approved") {
    throw new HttpError(404, "Forum post not found.");
  }

  const { data: comments, error: commentsError } = await serviceClient
    .from("forum_comments")
    .select("author_name, content, is_ai")
    .eq("post_id", postId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (commentsError) throw commentsError;
  const context = [...comments].reverse()
    .map((comment) => `${comment.is_ai ? "AI" : comment.author_name}: ${comment.content}`)
    .join("\n");
  const reply = await callModel([
    {
      role: "system",
      content: "You are the Socratic AI in a learning forum. Add one concise, constructive response that advances the discussion with a probing question or a useful distinction. Do not provide a final answer or mention moderation.",
    },
    {
      role: "user",
      content: `Post: ${post.title}\n${post.content}\n\nRecent discussion:\n${context || "(none yet)"}`,
    },
  ]);

  const { data: comment, error: commentError } = await serviceClient
    .from("forum_comments")
    .insert({
      owner_id: user.id,
      created_by: user.email,
      post_id: postId,
      content: reply,
      author_email: "ai@system",
      author_name: "Socratic AI",
      is_ai: true,
    })
    .select()
    .single();
  if (commentError) throw commentError;
  return { comment };
}

async function addChatMessage(
  body: Record<string, unknown>,
  userClient: SupabaseClient,
  serviceClient: SupabaseClient,
  user: User,
) {
  await consumeQuota(serviceClient, user, "chat_message", 60, 600);
  const conversationId = requiredString(body.conversation_id, "conversation_id", 100);
  const message = body.message;
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new HttpError(400, "message is required.");
  }
  const role = (message as Record<string, unknown>).role;
  if (role !== "user") throw new HttpError(400, "Only user messages can be submitted.");
  const content = requiredString(
    (message as Record<string, unknown>).content,
    "message.content",
    60_000,
  );

  const { data: conversation, error: conversationError } = await userClient
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .single();
  if (conversationError || !conversation) throw new HttpError(404, "Conversation not found.");

  const { data: history, error: historyError } = await serviceClient
    .from("conversation_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (historyError) throw historyError;
  const messages = [
    ...([...history].reverse() as ChatMessage[]),
    { role: "user" as const, content },
  ];
  const reply = await callModel([
    {
      role: "system",
      content: "You are Pathfinder's Socratic learning guide. Help the learner reason step by step. Ask focused questions, surface assumptions, adapt to their level, and avoid simply giving final answers. Be encouraging and concise.",
    },
    ...messages,
  ]);

  const { data: exchange, error: exchangeError } = await serviceClient.rpc(
    "append_conversation_exchange",
    {
      p_conversation_id: conversationId,
      p_user_id: user.id,
      p_user_content: content,
      p_assistant_content: reply,
    },
  );
  if (exchangeError) throw exchangeError;
  return exchange;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(request) });
  }
  if (request.method !== "POST") {
    return jsonResponse(request, { error: "Method not allowed." }, 405);
  }

  try {
    assertAllowedOrigin(request);
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new HttpError(401, "Authentication required.");
    const supabaseUrl = requiredEnvironment("SUPABASE_URL");
    const anonKey = requiredEnvironment("SUPABASE_ANON_KEY");
    const serviceRoleKey = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) throw new HttpError(401, "Authentication required.");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, "A valid JSON request body is required.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "A JSON request body is required.");
    }
    const payload = body as Record<string, unknown>;
    let result;
    switch (payload.action) {
      case "invoke":
        result = await invokePrompt(payload, serviceClient, authData.user);
        break;
      case "moderate_forum_post":
        result = await moderateForumPost(payload, serviceClient, authData.user);
        break;
      case "forum_reply":
        result = await createForumReply(payload, serviceClient, authData.user);
        break;
      case "chat_message":
        result = await addChatMessage(payload, userClient, serviceClient, authData.user);
        break;
      default:
        throw new HttpError(400, "Unsupported AI action.");
    }
    return jsonResponse(request, result);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("AI function failed:", error);
    const message = error instanceof HttpError ? error.message : "Unexpected server error.";
    return jsonResponse(request, { error: message }, status);
  }
});
