"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { whatsappHref } from "@/lib/constants";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Height of the bottom strip the floating button sits in (button + margin). */
const BAND_PX = 96;
const SMALL_SCREEN = "(max-width: 639px)";

/**
 * Floating WhatsApp button. On phones it used to sit on top of the forms'
 * Next/Submit buttons and the hero's "Baneshwor" badge (QA RESP-02, HOME-02).
 * Any element marked `data-wa-avoid` now pushes it out of the way while that
 * element is inside the bottom strip of the screen.
 */
export function WhatsAppButton() {
  const t = useT();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(SMALL_SCREEN);
    let io: IntersectionObserver | null = null;
    const visible = new Set<Element>();

    function setup() {
      io?.disconnect();
      visible.clear();
      setHidden(false);
      if (!mq.matches) return;
      const targets = document.querySelectorAll("[data-wa-avoid]");
      if (!targets.length) return;
      // Shrink the observed area to the bottom strip only.
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) visible.add(e.target);
            else visible.delete(e.target);
          }
          setHidden(visible.size > 0);
        },
        { rootMargin: `-${Math.max(0, window.innerHeight - BAND_PX)}px 0px 0px 0px` }
      );
      targets.forEach((el) => io!.observe(el));
    }

    setup();
    mq.addEventListener("change", setup);
    window.addEventListener("resize", setup);
    return () => {
      io?.disconnect();
      mq.removeEventListener("change", setup);
      window.removeEventListener("resize", setup);
    };
  }, [pathname]);

  return (
    <a
      href={whatsappHref()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("wa.aria")}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      className={cn(
        "fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lift transition-all duration-200 hover:scale-105",
        hidden && "pointer-events-none translate-y-24 opacity-0"
      )}
    >
      <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm5.8 14.02c-.24.68-1.42 1.3-1.95 1.35-.5.05-.98.24-3.3-.69-2.78-1.1-4.55-3.95-4.69-4.14-.14-.19-1.13-1.5-1.13-2.86s.71-2.03.96-2.31c.25-.28.55-.35.73-.35.18 0 .37 0 .53.01.17.01.4-.06.62.48.24.57.81 1.98.88 2.12.07.14.12.3.02.49-.09.19-.14.3-.28.46-.14.16-.29.37-.42.49-.14.14-.28.28-.12.56.16.28.71 1.17 1.53 1.9 1.05.93 1.94 1.22 2.22 1.36.28.14.44.12.6-.07.16-.19.69-.8.87-1.08.18-.28.37-.23.62-.14.25.09 1.6.76 1.87.9.28.14.46.21.53.33.07.12.07.68-.17 1.36Z" />
      </svg>
    </a>
  );
}
