"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Barra de progresso no topo: aparece logo ao clicar num link interno (ou ao submeter um filtro)
 * e desaparece quando a nova página chega. Dá resposta imediata em todas as navegações.
 */
export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [active, setActive] = useState(false);

  // Nova página (ou novos parâmetros) chegou: esconde a barra.
  useEffect(() => setActive(false), [pathname, searchParams]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/_next") || url.pathname.endsWith("/exportar")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      setActive(true);
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if ((form.method || "get").toLowerCase() === "get" && !e.defaultPrevented) setActive(true);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden">
      <div className={`h-full bg-aia-red transition-[width,opacity] ease-out ${active ? "w-4/5 opacity-100 duration-[2500ms]" : "w-full opacity-0 duration-300"}`}
        data-testid="nav-progress" data-active={active ? "true" : "false"} />
    </div>
  );
}
