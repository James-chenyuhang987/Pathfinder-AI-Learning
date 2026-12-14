import React, { useState, useEffect } from "react";
import { useLearningGuide } from "@/hooks/use-learning-guide";
import { Button } from "@/components/ui/button";
import { Send, Loader2, Sparkles, RotateCcw, ArrowLeft, BookOpen, TrendingUp } from "lucide-react";
import MarkdownContent from "@/components/ui/markdown-content";
import { navigateToPage } from "@/utils";
import { useActivePlan } from "@/hooks/use-active-plan";
import { useLanguage } from "@/lib/LanguageContext";

function MessageBubble({ message }) {
  const { t } = useLanguage();
  const isUser = message.role === "user";
  if (!message.content) return null;
  return (
    <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0 mt-1">
          <Sparkles className="w-4 h-4 text-emerald-800" />
        </div>
      )}
      <div className={`min-w-0 max-w-[78%] [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
        isUser
          ? "bg-slate-800 text-white rounded-br-sm"
          : "bg-white border border-slate-100 text-slate-700 rounded-bl-sm shadow-sm"
      }`}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <MarkdownContent
            className="prose prose-sm max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
            components={{
              p: ({ children }) => <p className="my-1.5">{children}</p>,
              ul: ({ children }) => <ul className="my-1.5 ml-4 list-disc">{children}</ul>,
              ol: ({ children }) => <ol className="my-1.5 ml-4 list-decimal">{children}</ol>,
              li: ({ children }) => <li className="my-0.5">{children}</li>,
              strong: ({ children }) => <strong className="font-semibold text-slate-800">{children}</strong>,
              h3: ({ children }) => <h3 className="font-semibold text-slate-800 mt-3 mb-1">{children}</h3>,
              blockquote: ({ children }) => (
                <blockquote className="border-l-3 border-violet-300 pl-3 my-2 text-slate-500 italic bg-emerald-50 rounded-r py-1">{children}</blockquote>
              ),
              code: ({ children }) => (
                <code className="bg-slate-100 text-slate-700 px-1 py-0.5 rounded text-xs">{children}</code>
              ),
            }}
          >
            {message.content}
          </MarkdownContent>
        )}
      </div>
      {isUser && (
        <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center flex-shrink-0 mt-1 text-xs font-semibold text-slate-500">
          {t("chat.you")}
        </div>
      )}
    </div>
  );
}

const PHILOSOPHY_TIP_KEYS = [
  "chat.tipDiscover",
  "chat.tipDialogue",
  "chat.tipProgress",
  "chat.tipChallenge",
  "chat.tipMap",
];

export default function SocraticChat() {
  const { t } = useLanguage();
  const [tipIndex, setTipIndex] = useState(0);
  const { data: activePlan, isLoading: plansLoading, isError: plansError, refetch } = useActivePlan();
  const {
    conversation, messages, input, setInput, sending, initializing, error,
    messagesEndRef, inputRef, handleKey, sendMessage, resetChat,
  } = useLearningGuide(activePlan, !plansLoading && !plansError);

  useEffect(() => {
    const interval = setInterval(() => setTipIndex(i => (i + 1) % PHILOSOPHY_TIP_KEYS.length), 4000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex h-[calc(100dvh-4rem)] flex-col bg-slate-50 md:h-dvh">
      {/* Top bar */}
      <div className="bg-white border-b border-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            aria-label={t("nav.dashboard")} onClick={() => navigateToPage("Dashboard")}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald-100 rounded-full flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-emerald-800" />
            </div>
            <div>
              <p className="font-semibold text-slate-800 text-sm">{t("chat.guide")}</p>
              <p className="text-xs text-slate-400">
                {activePlan ? activePlan.program_name : t("chat.coEvolution")}
              </p>
            </div>
          </div>
        </div>
        <button
          disabled={initializing || sending} onClick={resetChat}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 px-3 py-1.5 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t("chat.newSession")}
        </button>
      </div>

      {/* Philosophy tip banner */}
      <div className="bg-emerald-50 border-b border-emerald-100 px-4 py-2 text-center">
        <p className="text-xs text-emerald-800 transition-all">{t(PHILOSOPHY_TIP_KEYS[tipIndex])}</p>
      </div>

      {/* Main layout */}
      <div className="flex-1 flex w-full overflow-hidden">
        {/* Chat area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
           {((error && !conversation) || plansError) && (
             <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
               {plansError ? t("chat.planFailed") : error}
               {plansError && <button className="ml-2 underline" onClick={() => refetch()}>{t("auth.retry")}</button>}
             </div>
           )}
           {initializing || plansLoading ? (
              <div className="flex flex-col items-center justify-center h-64 gap-4">
                <div className="w-14 h-14 bg-emerald-100 rounded-2xl flex items-center justify-center">
                  <Sparkles className="w-7 h-7 text-emerald-800" />
                </div>
                <div className="text-center">
                  <p className="font-semibold text-slate-700">{t("chat.preparingFull")}</p>
                  <p className="text-sm text-slate-400 mt-1">{t("chat.calibrating")}</p>
                </div>
                <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
              </div>
            ) : (
              messages.map((msg, i) => <MessageBubble key={msg.id || i} message={msg} />)
            )}
            {sending && (
              <div className="flex gap-3 justify-start">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0 mt-1">
                  <Sparkles className="w-4 h-4 text-emerald-800" />
                </div>
                <div className="bg-white border border-slate-100 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
                  <div className="flex gap-1.5 items-center h-4">
                    <span className="w-2 h-2 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'0ms'}}/>
                    <span className="w-2 h-2 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'150ms'}}/>
                    <span className="w-2 h-2 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'300ms'}}/>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-4 border-t border-slate-100 bg-white flex-shrink-0">
            {error && conversation && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
            <div className="flex gap-3 items-end">
              <textarea
                aria-label={t("chat.placeholder")} ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder={t("chat.placeholder")}
                rows={2}
                className="min-w-0 flex-1 resize-none text-sm border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-violet-300 max-h-32"
                disabled={!conversation || initializing || sending}
              />
              <Button
                onClick={sendMessage}
                aria-label={t("messages.startChat")}
                disabled={!conversation || !input.trim() || sending || initializing}
                className="bg-emerald-800 hover:bg-emerald-900 text-white h-11 w-11 p-0 rounded-xl flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-slate-500 mt-2 text-center">{t("chat.sendHint")}</p>
          </div>
        </div>

        {/* Sidebar — 4 steps guide */}
        <div className="hidden lg:block w-72 border-l border-slate-100 bg-white p-5 overflow-y-auto flex-shrink-0">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-emerald-800" />
            <h3 className="font-semibold text-slate-700 text-sm">{t("chat.steps")}</h3>
          </div>
          <div className="space-y-4">
            {[
              {
                step: "1",
                title: t("chat.stepProblem"),
                desc: t("chat.stepProblemDescription"),
                color: "bg-blue-50 border-blue-200 text-blue-700"
              },
              {
                step: "2",
                title: t("chat.stepFactors"),
                desc: t("chat.stepFactorsDescription"),
                color: "bg-emerald-50 border-emerald-200 text-emerald-700"
              },
              {
                step: "3",
                title: t("chat.stepAssumptions"),
                desc: t("chat.stepAssumptionsDescription"),
                color: "bg-amber-50 border-amber-200 text-amber-700"
              },
              {
                step: "4",
                title: t("chat.stepModel"),
                desc: t("chat.stepModelDescription"),
                color: "bg-emerald-50 border-violet-200 text-violet-700"
              }
            ].map(s => (
              <div key={s.step} className={`border rounded-xl p-3 ${s.color}`}>
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-5 h-5 rounded-full bg-white/60 flex items-center justify-center text-xs font-bold">{s.step}</span>
                  <span className="font-semibold text-sm">{s.title}</span>
                </div>
                <p className="text-xs opacity-80">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 p-3 bg-slate-50 rounded-xl border border-slate-100">
            <div className="flex items-center gap-1.5 mb-2">
              <BookOpen className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-xs font-semibold text-slate-600">{t("chat.philosophy")}</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t("chat.philosophyDescription")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
