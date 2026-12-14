import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Verificação de saúde: faz uma consulta mínima à base de dados.
 * É chamada uma vez por dia pela tarefa agendada "manter-base-dados", para que a Supabase
 * (plano gratuito) não ponha a base de dados em pausa por inatividade.
 */
export async function GET() {
  try {
    await prisma.team.count();
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
