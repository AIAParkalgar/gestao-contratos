// Tarefa agendada da Netlify: uma vez por dia chama /api/saude, que faz uma consulta mínima
// à base de dados. No plano gratuito, a Supabase põe em pausa as bases de dados sem atividade
// durante 7 dias; esta consulta diária evita isso. Só corre na publicação de produção.
const manterBaseDados = async () => {
  const base = process.env.URL || "https://gestao-contratos-aia.netlify.app";
  const started = Date.now();
  try {
    const res = await fetch(`${base}/api/saude`, { headers: { "user-agent": "manter-base-dados" } });
    console.log(`manter-base-dados: ${res.status} ${await res.text()} em ${Date.now() - started} ms`);
  } catch (e) {
    console.log(`manter-base-dados: falhou (${e instanceof Error ? e.message : e})`);
  }
  return new Response("ok");
};

export default manterBaseDados;

// Todos os dias às 06:17 UTC.
export const config = { schedule: "17 6 * * *" };
