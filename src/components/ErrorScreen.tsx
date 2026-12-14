"use client";

import Image from "next/image";
import logo from "../../public/brand/logo-aia-on-light.png";

/** Ecrã de erro com a marca AIA (usado quando o servidor ou a base de dados falham). */
export default function ErrorScreen({ digest }: { digest?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-md text-center">
        <Image src={logo} alt="Autódromo Internacional do Algarve" priority className="mx-auto h-16 w-auto" />
        <span className="mx-auto mt-6 block h-[3px] w-12 bg-aia-red" aria-hidden />
        <h1 className="mt-4 text-xl text-aia-dark">Plataforma temporariamente indisponível</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Não foi possível carregar esta página. Tente novamente dentro de alguns minutos.
          Se o problema continuar, contacte o administrador da plataforma.
        </p>
        <button type="button" className="btn btn-primary mt-6" onClick={() => window.location.reload()}>
          Tentar novamente
        </button>
        {digest && <p className="mt-6 text-xs text-neutral-400">Referência do erro: {digest}</p>}
      </div>
    </main>
  );
}
