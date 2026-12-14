import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "@/lib/LanguageContext";

export default function PageNotFound() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-6xl font-light text-emerald-700">404</p>
        <h1 className="text-2xl font-bold">{t("notFound.title")}</h1>
        <p className="break-all text-slate-600">{t("notFound.description", { page: pathname.slice(1) })}</p>
        <Link className="inline-block rounded-xl bg-emerald-900 px-5 py-3 text-white" to="/" replace>{t("common.goHome")}</Link>
      </div>
    </main>
  );
}
