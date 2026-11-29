import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/header";
import { LoginFormClient } from "@/components/login-form-client";
import { getDict } from "@/server/lang";
import { currentUser } from "@/server/session";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const { lang, t } = await getDict();
  return (
    <div className="login">
      <div className="login-card">
        <div className="row">
          <strong className="login-brand">{t.appName}</strong>
          <LanguageSwitch lang={lang} label={t.otherLanguage} />
        </div>
        <LoginFormClient t={t.login} />
      </div>
    </div>
  );
}
