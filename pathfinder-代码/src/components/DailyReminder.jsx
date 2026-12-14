import React, { useState, useEffect } from "react";
import { Bell, Flame, Zap, X } from "lucide-react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { format } from "date-fns";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

export default function DailyReminder({ records }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [show, setShow] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(false);

  useEffect(() => {
    const today = format(new Date(), "yyyy-MM-dd");
    const key = `daily_reminder_dismissed_${user.id}_${today}`;
    const done = records.some((record) => record.status === "completed" && record.date === today);
    let dismissed = false;
    try { dismissed = Boolean(localStorage.getItem(key)); } catch { /* optional browser preference */ }
    setShow(!done && !dismissed);

    if ("Notification" in window) {
      setNotifEnabled(Notification.permission === "granted");
    }
  }, [user.id, records]);

  const dismiss = () => {
    const today = format(new Date(), "yyyy-MM-dd");
    try {
      localStorage.setItem(`daily_reminder_dismissed_${user.id}_${today}`, "1");
    } catch { /* still dismiss the notice in the current view */ }
    setShow(false);
  };

  const enableNotifications = async () => {
    if (!("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setNotifEnabled(true);
      new Notification("Pathfinder", {
        body: `${t("reminder.title")} ${t("reminder.description")}`,
      });
    }
  };

  if (!show) return null;

  return (
    <div className="relative bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/5 border border-amber-500/30 rounded-2xl p-4 mb-6 overflow-hidden">
      {/* Animated glow line */}
      <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-amber-400/60 to-transparent" />

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 bg-gradient-to-br from-amber-400 to-orange-500 rounded-xl flex items-center justify-center flex-shrink-0 shadow-md shadow-amber-500/30">
          <Flame className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1">
          <p className="font-bold text-slate-800 text-sm">{t("reminder.title")}</p>
          <p className="text-slate-500 text-xs mt-0.5">{t("reminder.description")}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {!notifEnabled && "Notification" in window && (
            <button
              onClick={enableNotifications}
              className="hidden sm:flex items-center gap-1.5 text-xs text-amber-600 hover:text-amber-700 border border-amber-200 rounded-full px-2.5 py-1"
            >
              <Bell className="w-3 h-3" />{t("reminder.enable")}
            </button>
          )}
          <Link to={createPageUrl("DailyCheckIn")} className="inline-flex items-center rounded-md px-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white h-8 text-xs font-bold shadow-md shadow-amber-500/30 border-0">
              <Zap className="w-3.5 h-3.5 mr-1" />{t("reminder.goNow")}
          </Link>
          <button aria-label={t("common.dismiss")} onClick={dismiss} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
