// Tarefa agendada da Netlify: visita a página de login a cada 5 minutos para o servidor
// não adormecer (evita os "arranques a frio" de ~2,5 s). Não toca na base de dados
// (isso é feito uma vez por dia por manter-base-dados.mjs).
// As tarefas agendadas só correm na publicação de produção.
const manterAcordado = async () => {
  const base = process.env.URL || "https://gestao-contratos-aia.netlify.app";
  const started = Date.now();
  try {
    const res = await fetch(`${base}/login`, { headers: { "user-agent": "manter-acordado" } });
    console.log(`manter-acordado: ${res.status} em ${Date.now() - started} ms`);
  } catch (e) {
    console.log(`manter-acordado: falhou (${e instanceof Error ? e.message : e})`);
  }
  return new Response("ok");
};

export default manterAcordado;

export const config = { schedule: "*/5 * * * *" };
