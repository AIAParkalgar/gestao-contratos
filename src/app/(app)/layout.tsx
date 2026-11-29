import Image from "next/image";
import Link from "next/link";
import logo from "../../../public/brand/logo-aia-on-light.png";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/constants";
import { logout } from "../login/actions";
import NavLinks from "@/components/NavLinks";
import NavigationProgress from "@/components/NavigationProgress";
import { Suspense } from "react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const links = [
    { href: "/painel", label: "Início" },
    { href: "/contratos", label: "Contratos" },
    { href: "/calendario", label: "Calendário" },
    { href: "/relatorio", label: "Relatório" },
    { href: "/contratos/novo", label: "Novo contrato" },
    ...(user.role === "ADMIN"
      ? [
          { href: "/admin/utilizadores", label: "Utilizadores" },
          { href: "/admin/equipas", label: "Equipas" },
          { href: "/admin/tipos", label: "Tipos" },
          { href: "/admin/historico", label: "Histórico" },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen">
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <header className="border-b-2 border-aia-red bg-white">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <Link href="/painel" className="flex items-center gap-4" aria-label="Gestão de Contratos — início">
              <Image src={logo} alt="Autódromo Internacional do Algarve" priority className="h-10 w-auto" />
              <span className="hidden h-8 w-px bg-aia-light sm:block" aria-hidden />
              <span className="hidden text-sm font-bold tracking-[0.04em] text-aia-dark uppercase sm:block">Gestão de Contratos</span>
            </Link>
            <div className="flex items-center gap-3 text-sm">
              <Link href="/conta" className="text-right leading-tight hover:underline">
                <span className="block font-bold text-aia-dark">{user.name}</span>
                <span className="block text-xs text-neutral-500">
                  {ROLE_LABELS[user.role]}
                  {user.teams.length > 0 && ` · ${user.teams.map((t) => t.name).join(", ")}`}
                </span>
              </Link>
              <form action={logout}>
                <button type="submit" className="btn btn-secondary px-3 py-1.5">Sair</button>
              </form>
            </div>
          </div>
          <NavLinks links={links} />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
