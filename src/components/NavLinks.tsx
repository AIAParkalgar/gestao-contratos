"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="-mx-4 -mb-[2px] flex gap-x-6 overflow-x-auto px-4 whitespace-nowrap [scrollbar-width:none]" aria-label="Menu principal">
      {links.map((l) => {
        const active = l.href === "/contratos"
          ? pathname === "/contratos" || (pathname.startsWith("/contratos/") && pathname !== "/contratos/novo")
          : pathname.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={`shrink-0 border-b-[3px] pt-1 pb-2.5 text-xs font-bold tracking-[0.06em] uppercase transition-colors ${active ? "border-aia-red text-aia-dark" : "border-transparent text-neutral-500 hover:border-aia-light hover:text-aia-dark"}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
