import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

function storedThread(key, value = undefined) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else if (value) sessionStorage.setItem(key, value);
    else return sessionStorage.getItem(key);
  } catch { /* Conversation can continue in memory when storage is disabled. */ }
  return null;
}

function visibleMessages(messages) {
  return messages.filter((message, index) =>
    !(index === 0 && message.role === "user" && message.content.startsWith("Context:")));
}

export function useLearningGuide(plan, enabled) {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [errorKey, setErrorKey] = useState("");
  const [revision, setRevision] = useState(0);
  const key = "pathfinder:guide:v1:" + user.id + ":" + (plan?.id ?? "general");
  const epoch = useRef(0);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!enabled) return;
    const version = ++epoch.current;
    let unsubscribe;
    const current = () => epoch.current === version;
    setInitializing(true);
    setSending(false);
    setErrorKey("");
    setConversation(null);
    setMessages([]);
    setInput("");

    async function start() {
      let thread;
      const saved = storedThread(key);
      if (saved) {
        try {
          thread = await base44.agents.getConversation(saved);
        } catch (error) {
          if (error.code !== "PGRST116") throw error;
          storedThread(key, null);
        }
      }
      if (!current()) return;
      if (!thread) {
        thread = await base44.agents.createConversation({
          agent_name: "learning_guide",
          metadata: { name: "Socratic Session", plan_id: plan?.id },
        });
      }
      if (!current()) return;
      storedThread(key, thread.id);
      let history = thread.messages;
      if (!history.length) {
        const subject = plan
          ? JSON.stringify({ subject: plan.program_name, level: plan.current_foundation, goal: plan.minimum_goal, day: plan.current_day })
          : "No plan selected yet.";
        const locale = language === "zh-CN" ? "Simplified Chinese" : "English";
        history = await base44.agents.addMessage(thread, {
          role: "user",
          content: `Context: ${subject} Welcome the learner in ${locale} with one short question about what they want to explore. Use ${locale} unless asked otherwise.`,
        });
      }
      if (!current()) return;
      setConversation(thread);
      setMessages(visibleMessages(history));
      unsubscribe = base44.agents.subscribeToConversation(thread.id, (data) => {
        if (!current()) return;
        const updated = visibleMessages(data.messages);
        setMessages((previous) => updated.length >= previous.length ? updated : previous);
      });
    }

    void start().catch(() => {
      if (current()) setErrorKey("chat.startFailed");
    }).finally(() => {
      if (current()) setInitializing(false);
    });
    return () => {
      epoch.current += 1;
      unsubscribe?.();
    };
  }, [enabled, key, revision, language]);

  useEffect(() => {
    if (messages.length) messagesEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  async function sendMessage() {
    const content = input.trim();
    if (!content || sending || !conversation || initializing) return;
    const version = epoch.current;
    setSending(true);
    setErrorKey("");
    setInput("");
    try {
      // The function returns the stored user/assistant pair. Render that
      // immediately, even when the realtime channel is reconnecting.
      const result = await base44.agents.addMessage(conversation, { role: "user", content });
      if (epoch.current !== version) return;
      setMessages((history) => {
        const known = new Set(history.map((item) => item.id));
        return [...history, ...result.filter((item) => !known.has(item.id))];
      });
    } catch {
      if (epoch.current !== version) return;
      setInput(content);
      setErrorKey("chat.messageFailed");
    } finally {
      if (epoch.current === version) {
        setSending(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
  }

  const resetChat = () => {
    storedThread(key, null);
    setRevision((value) => value + 1);
  };

  function handleKey(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return {
    conversation, messages, input, setInput, sending, initializing, error: errorKey && t(errorKey),
    messagesEndRef, inputRef, handleKey, sendMessage, resetChat,
  };
}
