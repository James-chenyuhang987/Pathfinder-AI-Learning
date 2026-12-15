import React, { useState } from "react";
import { useLearningGuide } from "@/hooks/use-learning-guide";
import { Button } from "@/components/ui/button";
import { MessageCircle, X, Maximize2, Send, Loader2, Sparkles, RotateCcw } from "lucide-react";
import MarkdownContent from "@/components/ui/markdown-content";
import { navigateToPage } from "@/utils";
import { useLanguage } from "@/lib/LanguageContext";

function MessageBubble({ message }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex gap-2 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-violet-100 flex items-center justify-center flex-shrink-0 mt-1">
          <Sparkles className="w-3 h-3 text-emerald-800" />
        </div>
      )}
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
        isUser
          ? "bg-slate-800 text-white rounded-br-sm"
          : "bg-white border border-slate-100 text-slate-700 rounded-bl-sm shadow-sm"
      }`}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <MarkdownContent
            className="prose prose-sm max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 prose-p:my-1 prose-ul:my-1 prose-li:my-0"
            components={{
              p: ({ children }) => <p className="my-1">{children}</p>,
              ul: ({ children }) => <ul className="my-1 ml-3 list-disc">{children}</ul>,
              ol: ({ children }) => <ol className="my-1 ml-3 list-decimal">{children}</ol>,
              li: ({ children }) => <li className="my-0.5">{children}</li>,
              strong: ({ children }) => <strong className="font-semibold text-slate-800">{children}</strong>,
              blockquote: ({ children }) => (
                <blockquote className="border-l-2 border-violet-300 pl-2 my-1 text-slate-500 italic">{children}</blockquote>
              ),
            }}
          >
            {message.content}
          </MarkdownContent>
        )}
      </div>
    </div>
  );
}

export default function SocraticChatPanel({ activePlan }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const {
    conversation, messages, input, setInput, sending, initializing, error,
    messagesEndRef, inputRef, handleKey, sendMessage, resetChat,
  } = useLearningGuide(activePlan, open);
  const closeChat = () => setOpen(false);
  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          aria-label={t("chat.shortGuide")} onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-30 w-14 h-14 bg-emerald-800 hover:bg-emerald-900 text-white rounded-full shadow-lg flex items-center justify-center transition-all hover:scale-105"
        >
          <MessageCircle className="w-6 h-6" />
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div role="dialog" aria-label={t("chat.shortGuide")} className="fixed bottom-3 right-3 z-50 w-[min(420px,calc(100vw-24px))] h-[min(580px,calc(100dvh-24px))] bg-white rounded-2xl shadow-2xl border border-slate-100 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-800 to-emerald-900 px-4 py-3 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 bg-white/20 rounded-full flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <p className="text-white font-semibold text-sm">{t("chat.shortGuide")}</p>
                <p className="text-violet-200 text-xs">{t("chat.subtitle")}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={initializing || sending} onClick={resetChat}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                title={t("chat.newConversation")}
              >
                <RotateCcw className="w-3.5 h-3.5 text-white" />
              </button>
              <button
                onClick={() => navigateToPage("SocraticChat")}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                title={t("chat.openFullScreen")}
              >
                <Maximize2 className="w-3.5 h-3.5 text-white" />
              </button>
              <button
                aria-label={t("common.dismiss")} onClick={closeChat}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
              >
                <X className="w-3.5 h-3.5 text-white" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                {error}
              </div>
            )}
            {(initializing || messages.length === 0) && !initializing ? (
              <div className="text-center text-slate-400 text-xs pt-8">{t("chat.starting")}</div>
            ) : initializing ? (
              <div className="flex justify-center pt-8">
                <div className="flex items-center gap-2 text-violet-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t("chat.preparing")}
                </div>
              </div>
            ) : (
              messages.map((msg, i) => (
                msg.content && <MessageBubble key={i} message={msg} />
              ))
            )}
            {sending && (
              <div className="flex gap-2 justify-start">
                <div className="w-6 h-6 rounded-full bg-violet-100 flex items-center justify-center flex-shrink-0 mt-1">
                  <Sparkles className="w-3 h-3 text-emerald-800" />
                </div>
                <div className="bg-white border border-slate-100 rounded-2xl rounded-bl-sm px-3 py-2 shadow-sm">
                  <div className="flex gap-1 items-center h-4">
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'0ms'}}/>
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'150ms'}}/>
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce" style={{animationDelay:'300ms'}}/>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-3 border-t border-slate-100 bg-white flex-shrink-0">
            <div className="flex gap-2 items-end">
              <textarea
                aria-label={t("chat.placeholder")} ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder={t("chat.placeholder")}
                rows={1}
                className="min-w-0 flex-1 resize-none text-sm border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-violet-300 max-h-24 overflow-y-auto"
                style={{ minHeight: '38px' }}
                disabled={!conversation || initializing || sending}
              />
              <Button
                onClick={sendMessage}
                aria-label={t("messages.startChat")}
                disabled={!conversation || !input.trim() || sending || initializing}
                className="bg-emerald-800 hover:bg-emerald-900 text-white h-9 w-9 p-0 rounded-xl flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 text-center">{t("chat.sendHint")}</p>
          </div>
        </div>
      )}
    </>
  );
}
