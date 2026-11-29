import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import LoginForm from "./LoginForm";
import logo from "../../../public/brand/logo-aia-on-light.png";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/painel");
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image src={logo} alt="Autódromo Internacional do Algarve" priority className="h-20 w-auto" />
          <span className="mt-6 h-[3px] w-12 bg-aia-red" aria-hidden />
          <h1 className="mt-4 text-xl text-aia-dark">Gestão de Contratos</h1>
          <p className="mt-1 text-sm text-neutral-500">Entre com a sua conta</p>
        </div>
        <div className="card p-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
