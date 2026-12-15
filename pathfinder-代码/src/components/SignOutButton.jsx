import React from "react";
import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

export default function SignOutButton({ className = "" }) {
  const { t } = useLanguage();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    await logout();
    navigate("/", { replace: true });
    setBusy(false);
  }
  return (
    <button type="button" onClick={signOut} disabled={busy}
      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-red-50 hover:text-red-800 ${className}`}>
      <LogOut size={17} aria-hidden />{t("auth.signOut")}
    </button>
  );
}
