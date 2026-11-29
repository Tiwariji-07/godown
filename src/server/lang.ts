import { cookies } from "next/headers";
import { dictionaries, isLang, type Lang } from "@/lib/i18n";

export const LANG_COOKIE = "godown_lang";

export async function getLang(): Promise<Lang> {
  const value = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(value) ? value : "en";
}

export async function getDict() {
  const lang = await getLang();
  return { lang, t: dictionaries[lang] };
}
