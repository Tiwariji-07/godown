import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/header";
import { LoginForm } from "@/components/login-form";
import { getDict } from "@/server/lang";
import { readRemembered, REMEMBER_COOKIE } from "@/server/remember";
import { currentUser } from "@/server/session";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const { lang, t } = await getDict();
  const remembered = readRemembered((await cookies()).get(REMEMBER_COOKIE)?.value);
  return (
    <div className="login">
      <div className="login-card">
        <div className="row">
          <strong className="login-brand">{t.appName}</strong>
          <LanguageSwitch lang={lang} label={t.otherLanguage} />
        </div>
        <LoginForm t={t.login} remembered={remembered} />
      </div>
    </div>
  );
}
