import { requireAdmin } from "@/lib/auth";

// Verifica o perfil antes de qualquer página de administração (e antes dos esqueletos de carregamento),
// para o redirecionamento de quem não é administrador ser imediato.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return children;
}
