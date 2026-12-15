import { useLanguage } from "@/lib/LanguageContext";
import PracticeBuilder from "@/components/learning/PracticeBuilder";

export default function Practice() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 text-slate-800 sm:p-7 lg:p-10">
      <header>
        <h1 className="text-2xl font-extrabold text-[#183f34]">{t("nav.practice")}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{t("practice.intro")}</p>
      </header>
      <PracticeBuilder />
    </div>
  );
}
