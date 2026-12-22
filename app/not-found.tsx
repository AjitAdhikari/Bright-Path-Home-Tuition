import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/Logo";
import { SITE } from "@/lib/constants";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-5 text-center">
      {/* not-found has no metadata export of its own, so it used to inherit
          the home page title (QA NAV-07). React 19 hoists this into <head>. */}
      <title>{`${t("404.meta")} · ${SITE.name}`}</title>
      <meta name="robots" content="noindex" />
      <div>
        <Logo className="justify-center" />
        <p className="mt-10 text-7xl font-black text-brand-200">404</p>
        <h1 className="mt-2 text-2xl font-bold text-ink-900">{t("404.title")}</h1>
        <p className="mx-auto mt-2 max-w-sm text-ink-500">{t("404.body")}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/">{t("404.home")}</ButtonLink>
          <ButtonLink href="/find-tutor" variant="outline">
            {t("nav.findTutor")}
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
