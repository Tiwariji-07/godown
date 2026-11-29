import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/header";
import { LoginForm } from "@/components/login-form";
import { getDict } from "@/server/lang";
import { currentUser } from "@/server/session";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const { lang, t } = await getDict();
  return (
    <div className="login">
      <div className="card">
        <div className="row" style={{ marginBottom: 18 }}>
          <strong style={{ fontSize: 20 }}>{t.appName}</strong>
          <LanguageSwitch lang={lang} label={t.otherLanguage} />
        </div>
        <h1>{t.login.title}</h1>
        <LoginForm t={t.login} />
      </div>
    </div>
  );
}
