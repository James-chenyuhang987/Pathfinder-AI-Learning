import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Loader2, MessageCircle, Send } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { FramedAvatar } from "@/components/rewards/FramedAvatar";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

function appendMessage(current, message) {
  const messages = Array.isArray(current) ? current : [];
  return messages.some((item) => item.id === message.id) ? messages : [...messages, message];
}

function initialsFor(name) {
  return (name || "P")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function Messages() {
  const { user } = useAuth();
  const { formatRelativeTime, t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedThreadId = searchParams.get("thread");
  const [drafts, setDrafts] = useState({});
  const { input = "", sending = false, error = "" } = drafts[selectedThreadId] || {};
  // Keep asynchronous sends and errors bound to their original recipient.
  const updateDraft = (changes) => setDrafts((previous) => ({
    ...previous,
    [selectedThreadId]: { ...previous[selectedThreadId], ...changes },
  }));
  const threadsKey = ["direct-message-threads", user.id];
  const messageKey = ["direct-messages", user.id, selectedThreadId];
  const endRef = useRef(null);
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const fallbackInterval = connected ? 15000 : 4000;

  const { data: threads = [], isLoading: threadsLoading, isError: threadError, refetch: reloadThreads } = useQuery({
    queryKey: threadsKey,
    queryFn: ({ signal }) => base44.operations.listDirectMessageThreads(signal),
    refetchOnWindowFocus: true,
    refetchInterval: fallbackInterval,
  });

  const selectedThread = threads.find((thread) => thread.thread_id === selectedThreadId);
  const { data: messages = [], isLoading: messagesLoading, isError: messagesError, refetch: reloadMessages } = useQuery({
    queryKey: messageKey,
    queryFn: ({ signal }) => base44.operations.listDirectMessages(selectedThreadId, signal),
    enabled: Boolean(selectedThread),
    refetchOnWindowFocus: true,
    refetchInterval: fallbackInterval,
  });

  const threadReady = Boolean(selectedThread);
  const lastReceived = messages.findLast((message) => message.sender_id !== user.id);
  useEffect(() => {
    if (!threadReady || !lastReceived || lastReceived.read_at) return;
    let active = true;
    void base44.operations.markDirectThreadRead(selectedThreadId)
      .then(() => {
        if (active) void queryClient.invalidateQueries({ queryKey: threadsKey });
      })
      .catch(() => { if (active) updateDraft({ error: "messages.readFailed" }); });
    return () => { active = false; };
  }, [queryClient, selectedThreadId, threadReady, lastReceived?.id, lastReceived?.read_at, user.id]);

  useEffect(() => {
    let active = true;
    const off = base44.operations.subscribeToDirectMessages(user.id, (threadId) => {
      if (!active) return;
      // An in-flight initial read may still contain an empty snapshot. Discard
      // it before refetching, including when the inbox has no cached data yet.
      const refresh = (queryKey) => {
        void queryClient.cancelQueries({ queryKey });
        void queryClient.invalidateQueries({ queryKey });
      };
      refresh(["direct-message-threads", user.id]);
      refresh(threadId ? ["direct-messages", user.id, threadId] : ["direct-messages", user.id]);
    }, (ready) => { if (active) setConnected(ready); });
    return () => { active = false; off(); };
  }, [queryClient, user.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedThreadId, messages.length]);

  const selectThread = (threadId) => setSearchParams({ thread: threadId });

  const sendMessage = async () => {
    const content = input.trim();
    if (!content || !threadReady || sending) return;
    updateDraft({ sending: true, error: "" });
    try {
      const message = await base44.operations.sendDirectMessage(selectedThreadId, content);
      queryClient.setQueryData(messageKey, (current) => appendMessage(current, message));
      updateDraft({ sending: false, input: "", error: "" });
      void queryClient.invalidateQueries({ queryKey: threadsKey });
    } catch {
      updateDraft({ sending: false, error: "messages.sendFailed" });
    }
  };

  if (threadError || messagesError) return (
    <div className="space-y-4 p-8 text-center">
      <p role="alert">{t("messages.loadFailed")}</p>
      <button className="rounded-lg border px-4 py-2" onClick={() => threadError ? reloadThreads() : reloadMessages()}>{t("auth.retry")}</button>
    </div>
  );

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-slate-50 md:min-h-screen">
      <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-6xl overflow-hidden bg-white shadow-sm md:h-screen">
        <aside className={`${selectedThreadId ? "hidden md:flex" : "flex"} w-full flex-col border-r border-slate-200 md:w-80`}>
          <div className="border-b border-slate-200 p-5">
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-800">
              <MessageCircle className="h-5 w-5 text-violet-600" />
              {t("messages.title")}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{t("messages.subtitle")}</p>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {threadsLoading ? (
              <Loader2 className="mx-auto mt-10 h-5 w-5 animate-spin text-slate-400" />
            ) : threads.length ? (
              threads.map((thread) => (
                <button
                  key={thread.thread_id}
                  type="button"
                  onClick={() => selectThread(thread.thread_id)}
                  className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition ${
                    selectedThreadId === thread.thread_id ? "bg-violet-50" : "hover:bg-slate-50"
                  }`}
                >
                  <FramedAvatar
                    frameId={thread.other_avatar_frame_id}
                    initials={initialsFor(thread.other_full_name)}
                    size="sm"
                    className=""
                    innerClassName=""
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-800">
                        {thread.other_full_name}
                      </span>
                      {(thread.unread_count || 0) > 0 && (
                        <span className="rounded-full bg-violet-600 px-2 py-0.5 text-xs font-bold text-white">
                          {thread.unread_count}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {thread.last_message || t("messages.newConversation")}
                    </p>
                  </div>
                </button>
              ))
            ) : (
              <div className="px-5 py-12 text-center">
                <Inbox className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-600">{t("messages.empty")}</p>
                <p className="mt-1 text-xs text-slate-400">{t("messages.emptyDescription")}</p>
              </div>
            )}
          </div>
        </aside>

        <section className={`${selectedThreadId ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
          {selectedThread ? (
            <>
              <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
                <button
                  type="button"
                  className="text-sm text-violet-600 md:hidden"
                  onClick={() => setSearchParams({})}
                >
                  {t("common.back")}
                </button>
                <FramedAvatar
                  frameId={selectedThread.other_avatar_frame_id}
                  initials={initialsFor(selectedThread.other_full_name)}
                  size="sm"
                  className=""
                  innerClassName=""
                />
                <div>
                  <h2 className="font-semibold text-slate-800 [overflow-wrap:anywhere]">{selectedThread.other_full_name}</h2>
                  <p className="text-xs text-slate-400">{t("messages.privateHint")}</p>
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4 md:p-6">
                {messagesLoading ? (
                  <Loader2 className="mx-auto mt-10 h-5 w-5 animate-spin text-slate-400" />
                ) : (
                  messages.map((message) => {
                    const mine = message.sender_id === user?.id;
                    return (
                      <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${
                          mine
                            ? "rounded-br-sm bg-violet-600 text-white"
                            : "rounded-bl-sm border border-slate-200 bg-white text-slate-700"
                        }`}>
                          <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                          <p className={`mt-1 text-[10px] ${mine ? "text-violet-200" : "text-slate-400"}`}>
                            {formatRelativeTime(message.created_date)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>
              <div className="border-t border-slate-200 bg-white p-4">
                {error && <p role="alert" className="mb-2 text-sm text-red-600">{t(error)}</p>}
                <div className="flex items-end gap-3">
                  <textarea
                    aria-label={t("messages.placeholder")}
                    value={input}
                    disabled={sending}
                    onChange={(event) => updateDraft({ input: event.target.value, error: "" })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void sendMessage();
                      }
                    }}
                    maxLength={4000}
                    rows={2}
                    placeholder={t("messages.placeholder")}
                    className="max-h-32 min-w-0 flex-1 resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-violet-300"
                  />
                  <button
                    type="button"
                    aria-label={t("messages.startChat")}
                    onClick={sendMessage}
                    disabled={!input.trim() || sending}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <MessageCircle className="h-12 w-12 text-slate-200" />
              {threadsLoading ? <Loader2 className="mt-4 h-5 w-5 animate-spin" /> : (
                <p className="mt-4 font-medium text-slate-600">{t(selectedThreadId ? "messages.missing" : "messages.selectConversation")}</p>
              )}
              {selectedThreadId && !threadsLoading && (
                <button className="mt-4 rounded-lg border px-4 py-2" onClick={() => setSearchParams({})}>{t("common.back")}</button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
