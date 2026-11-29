/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) corrido diretamente com node */
/**
 * Testes de ponta a ponta (browser real, via Playwright) da Gestão de Contratos.
 *
 * Pré-requisitos (ver tests/README.md):
 *   - base de dados PostgreSQL limpa, com as migrações aplicadas e os dados de demonstração
 *     (npx prisma migrate deploy && npm run db:seed:demo);
 *   - a app a correr com APP_TODAY=2026-11-29 (os testes contam com essa data).
 *
 * Variáveis: BASE_URL (por omissão http://localhost:3000), DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD,
 * SCREENSHOTS_DIR (opcional: guarda capturas de ecrã).
 */
const { chromium } = require('playwright');
const { PrismaClient } = require('@prisma/client');
const ExcelJS = require('exceljs');
const { execSync } = require('child_process');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@empresa.pt';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'mude-esta-password';
const SP = process.env.SCREENSHOTS_DIR || '';
const prisma = new PrismaClient();
const shot = async (page, name, opts = {}) => { if (SP) await page.screenshot({ path: `${SP}/${name}.png`, ...opts }); };
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); if (!cond) fails++; };

async function loginAs(browser, email, pw) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.fill('#email', email); await page.fill('#password', pw);
  await page.click('button[type=submit]');
  await page.waitForURL('**/painel');
  await page.goto(BASE + '/contratos');
  return { ctx, page };
}
/** Normaliza espaços (os valores em € usam espaços inquebráveis como separador de milhares). */
const norm = (t) => (t ?? '').replace(/\s/g, ' ');
const listEntities = async (page) => page.$$eval('tbody tr td:first-child a', as => as.map(a => a.textContent));

(async () => {
  const browser = await chromium.launch();
  // Páginas com esqueleto de carregamento: depois de abrir uma página, espera que o conteúdo
  // substitua o esqueleto e que o JavaScript arranque (como uma pessoa, que espera ver os dados).
  const settle = async (page) => {
    await page.waitForSelector('[aria-busy="true"]', { state: 'detached', timeout: 30000 }).catch(() => {});
    await page.waitForLoadState('networkidle').catch(() => {});
    // o router do Next.js já arrancou (cliques em links passam a navegar dentro da página)
    await page.waitForFunction(() => !!(window.next && window.next.router), null, { timeout: 10000 }).catch(() => {});
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const ctx = await newContext(...args);
    const newPage = ctx.newPage.bind(ctx);
    ctx.newPage = async () => {
      const page = await newPage();
      const goto = page.goto.bind(page);
      page.goto = async (...a) => { const r = await goto(...a); await settle(page); return r; };
      const waitForURL = page.waitForURL.bind(page);
      page.waitForURL = async (...a) => { const r = await waitForURL(...a); await settle(page); return r; };
      return page;
    };
    return ctx;
  };
  const ids = Object.fromEntries((await prisma.contract.findMany()).map(c => [c.entity, c.id]));

  // Não autenticado
  { const ctx = await browser.newContext(); const p = await ctx.newPage();
    await p.goto(BASE + '/contratos'); check(p.url().endsWith('/login'), 'sem sessão → redireciona para /login');
    await p.fill('#email', 'ana@empresa.pt'); await p.fill('#password', 'errada'); await p.click('button[type=submit]');
    await p.waitForSelector('div.bg-red-50[role=alert]'); check((await p.textContent('div.bg-red-50[role=alert]')).includes('incorretos'), 'password errada mostra erro');
    await shot(p, '01-login');
    // bloqueio por força bruta: 5 falhas (1 já feita acima) → a 6.ª tentativa, mesmo correta, é bloqueada
    for (let i = 0; i < 4; i++) { await p.fill('#password', 'errada' + i); await p.click('button[type=submit]'); await p.waitForTimeout(400); }
    await p.fill('#password', 'demo12345'); await p.click('button[type=submit]'); await p.waitForTimeout(800);
    check((await p.textContent('div.bg-red-50[role=alert]')).includes('Demasiadas tentativas') && p.url().endsWith('/login'), 'bloqueio após 5 tentativas falhadas');
    await prisma.loginAttempt.deleteMany({}); await ctx.close(); }

  const expect = {
    'ana@empresa.pt':   ['Marca Exemplo, S.A.', 'Parceiro Estratégico'],
    'bruno@empresa.pt': ['Agência Criativa, Lda.', 'Marca Exemplo, S.A.'],
    'carla@empresa.pt': ['Logística Sul, Lda.', 'Marca Exemplo, S.A.'],
  };
  for (const [email, exp] of Object.entries(expect)) {
    const { ctx, page } = await loginAs(browser, email, 'demo12345');
    const got = (await listEntities(page)).sort();
    check(JSON.stringify(got) === JSON.stringify([...exp].sort()), `${email} vê ${JSON.stringify(got)}`);
    check(!(await page.isVisible('text=Utilizadores >> nth=0')) || !(await page.$('a[href="/admin/utilizadores"]')), `${email} não vê menu Utilizadores`);
    await page.goto(BASE + '/admin/utilizadores'); check(page.url().endsWith('/contratos'), `${email} não acede a /admin`);
    await ctx.close();
  }

  // Bruno: acesso direto a confidencial e a restrito de outra equipa → 404; contrato público sem Editar
  { const { ctx, page } = await loginAs(browser, 'bruno@empresa.pt', 'demo12345');
    for (const ent of ['Parceiro Estratégico', 'Logística Sul, Lda.']) {
      const r = await page.goto(`${BASE}/contratos/${ids[ent]}`); check(r.status() === 404, `bruno URL direto "${ent}" → 404`);
      const r2 = await page.goto(`${BASE}/contratos/${ids[ent]}/editar`); check(r2.status() === 404, `bruno editar "${ent}" → 404`);
    }
    await page.goto(`${BASE}/contratos/${ids['Marca Exemplo, S.A.']}`);
    check(!(await page.$('a:has-text("Editar")')), 'bruno não tem botão Editar no contrato público da Ana');
    const r3 = await page.goto(`${BASE}/contratos/${ids['Marca Exemplo, S.A.']}/editar`); check(r3.status() === 404, 'bruno /editar contrato da Ana → 404');
    await ctx.close(); }

  // Ana: criar contrato com validação, link, De/Para, datas relevantes, editar, apagar
  { const { ctx, page } = await loginAs(browser, 'ana@empresa.pt', 'demo12345');
    await page.goto(BASE + '/contratos/novo');
    await page.waitForSelector('button:has-text("Criar contrato"):not([disabled])');
    await page.click('button:has-text("Criar contrato")');
    await page.waitForSelector('div.bg-red-50[role=alert]');
    const empty = await page.textContent('div.bg-red-50[role=alert]');
    check(['Tipo: campo obrigatório', 'Entidade contratante: campo obrigatório', 'Data de início: campo obrigatório',
      'Data de fim: campo obrigatório', 'Obrigações: adicione pelo menos uma obrigação'].every(m => empty.includes(m)),
      'formulário vazio: resumo com cada campo obrigatório em falta');
    check(page.url().endsWith('/contratos/novo'), 'formulário vazio não é enviado');
    for (const id of ['type', 'entity', 'startDate', 'endDate']) {
      const inv = await page.getAttribute(`#${id}`, 'aria-invalid');
      const msg = await page.textContent(`#${id}-erro`).catch(() => '');
      check(inv === 'true' && msg === 'Campo obrigatório', `campo #${id} assinalado com "Campo obrigatório"`);
    }
    check((await page.textContent('main')).includes('Adicione pelo menos uma obrigação'), 'secção Obrigações assinalada');
    await shot(page, '12-erros', { fullPage: true });
    await page.selectOption('#type', 'Licenciamento');
    check(!(await page.$('#type-erro')) && await page.getAttribute('#type', 'aria-invalid') === null, 'erro desaparece ao corrigir o campo'); await page.fill('#entity', 'Teste E2E, Lda.');
    await page.fill('#startDate', '2027-01-01'); await page.fill('#endDate', '2026-01-01');
    await page.fill('#scope', 'Licença de uso da marca para merchandising oficial.');
    await page.fill('#notes', 'Notas de teste.\nSegunda linha.');
    const obl = page.locator('[data-testid=obligation-row]');
    await page.click('text=+ Adicionar obrigação');
    await obl.nth(0).locator('textarea').fill('Entregar plano de merchandising');
    await obl.nth(0).locator('select').nth(1).selectOption('APOS_ASSINATURA');
    await obl.nth(0).locator('input[type=number]').fill('15');
    check((await obl.nth(0).textContent()).includes('preencha a data de assinatura'), 'pré-visualização pede a data de assinatura');
    await page.click('text=+ Adicionar obrigação');
    await obl.nth(1).locator('textarea').fill('Disponibilizar espaço de venda no evento');
    await obl.nth(1).locator('select').nth(0).selectOption('PARKALGAR');
    check(JSON.stringify(await obl.nth(1).locator('select').nth(0).locator('option').allTextContents()) === '["Parkalgar","Teste E2E, Lda.","Ambas as partes"]', 'quem cumpre: Parkalgar, entidade ou ambas');
    check(JSON.stringify(await obl.nth(1).locator('select').nth(1).locator('option').allTextContents()) === '["Numa data","No decorrer do contrato","X dias após a assinatura","X dias após o término"]', 'prazo: 4 opções');
    await page.click('text=+ Adicionar obrigação');
    await obl.nth(2).locator('textarea').fill('Relatório final de vendas');
    await obl.nth(2).locator('select').nth(1).selectOption('APOS_TERMINO');
    await obl.nth(2).locator('input[type=number]').fill('10');
    await page.fill('#entityNif', '509999999'); await page.fill('#contactName', 'João Teste');
    await page.fill('#contactEmail', 'joao@teste-e2e.pt'); await page.fill('#contactPhone', '+351 912 345 678');
    await page.click('text=+ Adicionar documento');
    const docs = page.locator('[data-testid=document-row]');
    check(await docs.nth(0).locator('input').nth(0).inputValue() === 'Contrato', 'primeiro documento chama-se Contrato por omissão');
    await docs.nth(0).locator('input[type=url]').fill('https://parkalgar.sharepoint.com/sites/contratos/teste-e2e.pdf');
    await page.click('text=+ Adicionar documento');
    await docs.nth(1).locator('input').nth(0).fill('Aditamento n.º 1');
    await docs.nth(1).locator('input[type=url]').fill('https://parkalgar.sharepoint.com/sites/contratos/teste-e2e-adit.pdf');
    await page.check('#autoRenew'); await page.fill('#renewalMonths', '12'); await page.fill('#noticeDays', '30');
    await page.$eval('#endDate', el => el.removeAttribute('min'));
    // pagamento 1: entidade → Parkalgar (por omissão)
    await page.click('text=+ Adicionar pagamento');
    const pay = page.locator('[data-testid=payment-row]');
    const opts = await pay.nth(0).locator('select').nth(0).locator('option').allTextContents();
    check(JSON.stringify(opts) === '["Parkalgar","Teste E2E, Lda."]', 'De: opções Parkalgar e entidade contratante');
    await pay.nth(0).locator('input[type=date]').fill('2027-02-01'); await pay.nth(0).locator('input[placeholder="0,00"]').fill('1500.50');
    // pagamento 2: Parkalgar → entidade, em percentagem
    await page.click('text=+ Adicionar pagamento');
    await pay.nth(1).locator('select').nth(0).selectOption('PARKALGAR_PARA_ENTIDADE');
    const toText = await pay.nth(1).locator('select').nth(1).evaluate(el => el.options[el.selectedIndex].text);
    check(toText === 'Teste E2E, Lda.', 'Para preenche-se com a outra parte');
    check((await pay.nth(1).textContent()).includes('A pagar'), 'indicador A pagar');
    await pay.nth(1).locator('input[type=date]').fill('2027-06-30');
    await pay.nth(1).locator('button:has-text("Percentagem")').click();
    await page.fill('input[placeholder="Ex.: 10"]', '7.5'); await page.fill('input[placeholder="Ex.: receita líquida de bilheteira"]', 'vendas de merchandising');
    await page.click('text=+ Adicionar pagamento');
    await pay.nth(2).locator('select').nth(2).selectOption('APOS_TERMINO');
    await pay.nth(2).locator('input[type=number]').first().fill('30');
    await pay.nth(2).locator('input[placeholder="0,00"]').fill('250');
    // datas relevantes: renovação + outra (sem nome → erro do servidor)
    await page.click('text=+ Adicionar data');
    const dates = page.locator('[data-testid=date-row]');
    await dates.nth(0).locator('input[type=date]').fill('2027-12-01'); await dates.nth(0).locator('input[placeholder^="Ex.: renovação"]').fill('Renova por 1 ano');
    await page.click('text=+ Adicionar data');
    await dates.nth(1).locator('select').selectOption('OUTRA');
    await dates.nth(1).locator('input[type=date]').fill('2027-09-15');
    await shot(page, '03-novo-contrato', { fullPage: true });
    await page.click('button:has-text("Criar contrato")');
    await page.waitForSelector('div.bg-red-50[role=alert]');
    const err = await page.textContent('div.bg-red-50[role=alert]');
    check(err.includes('Data de fim: não pode ser anterior') && err.includes('Data relevante 2 — Nome: indique o nome da data'), 'erro de data de fim < início e "Outra" sem nome');
    check(err.includes('Data de assinatura: obrigatória porque há prazos contados a partir da assinatura'), 'data de assinatura obrigatória quando há prazos após assinatura');
    check((await page.textContent('#signedDate-erro')) === 'Obrigatória porque há prazos contados a partir da assinatura', 'mensagem junto da data de assinatura');
    await page.fill('#signedDate', '2026-12-20');
    check((await obl.nth(0).textContent()).includes('= 04/01/2027'), 'pré-visualização da data calculada após assinatura');
    await page.fill('#endDate', '2027-12-31');
    check((await page.textContent('main form')).includes('Data limite de denúncia: 01/12/2027'), 'pré-visualização da data limite de denúncia');
    await dates.nth(1).locator('input[placeholder="Ex.: Revisão de preços"]').fill('Revisão de preços');
    await page.click('button:has-text("Criar contrato")');
    await page.waitForURL(/\/contratos\/(?!novo)[a-z0-9]+$/);
    const body = await page.textContent('main');
    check(body.includes('1500,50') && body.includes('7,5 %') && body.includes('vendas de merchandising'), 'contrato criado com pagamentos valor + percentagem');
    check(body.includes('Total a receber') && body.includes('A pagar') && body.includes('A receber'), 'sentido e total a receber visíveis');
    check(body.includes('Âmbito') && body.includes('Licença de uso da marca para merchandising oficial.'), 'âmbito visível no contrato');
    const oblRows = await page.locator('[data-testid=obligation]').allTextContents();
    check(oblRows.length === 3 && oblRows[0].includes('Entregar plano de merchandising') && oblRows[0].includes('15 dias após a assinatura (04/01/2027)'),
      `obrigação com prazo após assinatura (${oblRows[0]})`);
    check(oblRows[1].includes('10 dias após o término (10/01/2028)') && oblRows[2].includes('No decorrer do contrato') && oblRows[2].includes('Parkalgar'),
      'obrigações ordenadas por prazo, "no decorrer" no fim');
    check(body.includes('Notas / outras condições') && body.includes('Notas de teste.'), 'notas visíveis');
    check(body.includes('30 dias após o término (30/01/2028)') && body.includes('Data de assinatura') && body.includes('20/12/2026'), 'pagamento com prazo após término e data de assinatura');
    const newIdForSearch = page.url().split('/').pop();
    await page.goto(`${BASE}/contratos?q=MERCHANDISING%20OFICIAL`);
    check(JSON.stringify(await listEntities(page)) === '["Teste E2E, Lda."]', 'pesquisa encontra pelo âmbito');
    await page.goto(`${BASE}/contratos/${newIdForSearch}`);
    check(body.includes('Renovação') && body.includes('Renova por 1 ano') && body.includes('Revisão de preços'), 'outras datas relevantes visíveis');
    check(await page.getAttribute('a:has-text("Abrir contrato")', 'href') === 'https://parkalgar.sharepoint.com/sites/contratos/teste-e2e.pdf', 'botão Abrir contrato com o primeiro documento');
    check(await page.getAttribute('a:has-text("Abrir contrato")', 'target') === '_blank', 'documento abre noutro separador');
    check(body.includes('Aditamento n.º 1') && (await page.locator('a:has-text("Abrir ↗")').count()) === 2, 'lista com os 2 documentos');
    check(body.includes('509999999') && body.includes('João Teste') && await page.getAttribute('a[href^="mailto:"]', 'href') === 'mailto:joao@teste-e2e.pt', 'contactos da entidade');
    check(body.includes('Sim, por períodos de 12 meses') && body.includes('Limite para denunciar a renovação') && body.includes('01/12/2027'), 'renovação automática e limite de denúncia');
    check(body.includes('Ana Comercial') && body.includes('Responsável'), 'responsável por omissão é quem cria');
    check((await page.textContent('[data-testid=audit-entry]')).includes('Criou o contrato'), 'histórico regista a criação');
    await shot(page, '04-detalhe', { fullPage: true });
    const newId = page.url().split('/').pop();
    // calendário: eventos do novo contrato em junho de 2027
    await page.goto(`${BASE}/calendario?mes=2027-01`);
    check((await page.textContent('[data-day="2027-01-04"]')).includes('Obrigação: Entregar plano de merchandising'), 'calendário mostra obrigação na data calculada');
    await page.goto(`${BASE}/calendario?mes=2027-06`);
    const jun30 = await page.textContent('[data-day="2027-06-30"]');
    check(jun30.includes('A pagar 7,5 %') && jun30.includes('Teste E2E'), 'calendário mostra pagamento no dia certo');
    await page.goto(`${BASE}/calendario?mes=2027-09&tipos=contratos,pagamentos`);
    check(!(await page.textContent('[data-day="2027-09-15"]')).includes('Revisão'), 'filtro de tipos esconde datas relevantes');
    await page.goto(`${BASE}/calendario?mes=2027-09`);
    check((await page.textContent('[data-day="2027-09-15"]')).includes('Revisão de preços'), 'calendário mostra data relevante');
    await page.click('[data-day="2027-09-15"] a'); await page.waitForURL(`**/contratos/${newId}`);
    check(true, 'clicar no evento abre o contrato');
    // editar
    await page.click('a:has-text("Editar")'); await page.waitForURL('**/editar');
    check(await page.inputValue('input[placeholder="0,00"]') === '1500.50', 'edição carrega valores existentes');
    check(await page.inputValue('#scope') === 'Licença de uso da marca para merchandising oficial.', 'edição carrega o âmbito');
    check(await page.locator('[data-testid=document-row] input[type=url]').nth(1).inputValue() === 'https://parkalgar.sharepoint.com/sites/contratos/teste-e2e-adit.pdf', 'edição carrega os documentos');
    check(await page.isChecked('#autoRenew') && await page.inputValue('#renewalMonths') === '12', 'edição carrega a renovação');
    check(await pay.nth(1).locator('select').nth(0).inputValue() === 'PARKALGAR_PARA_ENTIDADE', 'edição carrega o sentido do pagamento');
    check(await dates.count() === 2, 'edição carrega as datas relevantes');
    await page.fill('#entity', 'Teste E2E Editado, Lda.');
    check((await pay.nth(0).locator('select').nth(0).locator('option').allTextContents()).includes('Teste E2E Editado, Lda.'), 'opções De/Para acompanham o nome da entidade');
    await page.click('button:has-text("Guardar alterações")');
    await page.waitForURL(`**/contratos/${newId}`);
    check((await page.textContent('h1')).includes('Editado'), 'edição guardada');
    const hist = await page.locator('[data-testid=audit-entry]').first().textContent();
    check(hist.includes('Alterou o contrato') && hist.includes('Entidade contratante'), 'histórico regista a alteração e o campo');
    page.once('dialog', d => d.accept()); await page.click('button:has-text("Apagar")');
    await page.waitForURL('**/contratos'); check(!(await listEntities(page)).some(e => e.includes('E2E')), 'contrato apagado');
    check(await prisma.payment.count({ where: { contractId: newId } }) === 0 && await prisma.contractDate.count({ where: { contractId: newId } }) === 0, 'pagamentos e datas apagados em cascata');
    await ctx.close(); }

  // Calendário respeita as regras de acesso
  { const { ctx, page } = await loginAs(browser, 'bruno@empresa.pt', 'demo12345');
    await page.goto(`${BASE}/calendario?vista=lista`);
    const lista = await page.textContent('main');
    check(lista.includes('Agência Criativa') && lista.includes('Marca Exemplo'), 'bruno vê na lista eventos do restrito da equipa e do público');
    check(!lista.includes('Logística Sul') && !lista.includes('Parceiro Estratégico'), 'bruno não vê eventos de contratos sem acesso');
    await page.goto(`${BASE}/calendario?mes=2027-01`);
    check(!(await page.textContent('main')).includes('Logística'), 'grelha mensal também filtra por acesso');
    await shot(page, '06-calendario-lista', { fullPage: true });
    await ctx.close();
    const c = await loginAs(browser, 'carla@empresa.pt', 'demo12345');
    await c.page.goto(`${BASE}/calendario?mes=2027-01`);
    check((await c.page.textContent('[data-day="2027-01-10"]')).includes('Logística Sul'), 'carla vê pagamento do contrato da sua equipa');
    await c.page.goto(`${BASE}/calendario?mes=2027-11`);
    check((await c.page.textContent('[data-day="2027-11-01"]')).includes('Limite para denunciar'), 'limite de denúncia calculado aparece no calendário');
    await c.page.goto(`${BASE}/calendario?mes=2028-12`);
    check((await c.page.textContent('[data-day="2028-12-31"]')).includes('Renovação automática'), 'renovações seguintes aparecem no calendário');
    await shot(c.page, '05-calendario-mes', { fullPage: true });
    await c.ctx.close(); }

  // Admin
  { const { ctx, page } = await loginAs(browser, ADMIN_EMAIL, ADMIN_PASSWORD);
    check((await listEntities(page)).length === 4, 'admin vê os 4 contratos');
    await page.goto(`${BASE}/contratos?q=MARCA`); check(JSON.stringify(await listEntities(page)) === '["Marca Exemplo, S.A."]', 'pesquisa ignora maiúsculas (Postgres)');
    await shot(page, '02-lista-admin', { fullPage: true });
    await page.goto(`${BASE}/contratos?visibilidade=RESTRITO`); check((await listEntities(page)).length === 2, 'filtro visibilidade=Restrito');
    await page.goto(`${BASE}/contratos?estado=terminado`); check(JSON.stringify(await listEntities(page)) === '["Parceiro Estratégico"]', 'filtro estado=terminado');
    await page.goto(`${BASE}/contratos?q=geradores`); check(JSON.stringify(await listEntities(page)) === '["Logística Sul, Lda."]', 'pesquisa nas obrigações');
    await page.goto(`${BASE}/contratos/${ids['Parceiro Estratégico']}`); check(!!(await page.$('a:has-text("Editar")')), 'admin pode editar confidencial da Ana');
    await page.goto(BASE + '/admin/utilizadores/novo');
    await page.fill('#name', 'Diana Teste'); await page.fill('#email', 'DIANA@empresa.pt'); await page.fill('#password', 'diana12345');
    await page.click('label:has-text("Comunicação")'); await page.click('button:has-text("Criar utilizador")');
    await page.waitForURL('**/admin/utilizadores');
    check((await page.textContent('table')).includes('diana@empresa.pt'), 'admin cria utilizador (email normalizado)');
    await shot(page, '05-utilizadores', { fullPage: true });
    await page.goto(BASE + '/admin/utilizadores/novo');
    await page.fill('#name', 'Dup'); await page.fill('#email', 'diana@empresa.pt'); await page.fill('#password', 'xxxxxxxx');
    await page.click('button:has-text("Criar utilizador")'); await page.waitForSelector('div.bg-red-50[role=alert]');
    check((await page.textContent('div.bg-red-50[role=alert]')).includes('já existe'), 'email duplicado rejeitado');
    const diana = await prisma.user.findUnique({ where: { email: 'diana@empresa.pt' } });
    // Diana entra e vê o restrito de Comunicação; depois é desativada e perde a sessão
    const d = await loginAs(browser, 'diana@empresa.pt', 'diana12345');
    check((await listEntities(d.page)).includes('Agência Criativa, Lda.'), 'diana (Comunicação) vê restrito da equipa');
    await page.goto(`${BASE}/admin/utilizadores/${diana.id}`);
    await page.click('label:has-text("Conta ativa")'); await page.click('button:has-text("Guardar alterações")');
    await page.waitForURL('**/admin/utilizadores');
    await d.page.goto(BASE + '/contratos'); check(d.page.url().endsWith('/login'), 'utilizador desativado perde a sessão');
    await d.ctx.close();
    await prisma.user.delete({ where: { id: diana.id } });
    await ctx.close(); }

  // Equipas
  { const a = await loginAs(browser, 'ana@empresa.pt', 'demo12345');
    await a.page.goto(BASE + '/admin/equipas'); check(a.page.url().endsWith('/contratos'), 'utilizador normal não acede a /admin/equipas');
    check(!(await a.page.$('a[href="/admin/equipas"]')), 'utilizador normal não vê o menu Equipas');
    await a.ctx.close();
    const { ctx, page } = await loginAs(browser, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.click('a[href="/admin/equipas"]'); await page.waitForURL('**/admin/equipas');
    check((await page.textContent('table')).includes('Comunicação'), 'lista de equipas');
    // criar equipa com membro
    await page.click('text=+ Nova equipa'); await page.waitForSelector('button:has-text("Criar equipa"):not([disabled])');
    await page.fill('#name', 'Jurídico'); await page.click('label:has-text("Bruno Comunicação")');
    await page.click('button:has-text("Criar equipa")'); await page.waitForURL('**/admin/equipas');
    check((await page.textContent('table')).includes('Jurídico'), 'admin cria equipa');
    // nome repetido (maiúsculas diferentes)
    await page.goto(BASE + '/admin/equipas/nova'); await page.waitForSelector('button:has-text("Criar equipa"):not([disabled])');
    await page.fill('#name', 'JURÍDICO'); await page.click('button:has-text("Criar equipa")');
    await page.waitForSelector('div.bg-red-50[role=alert]');
    check((await page.textContent('div.bg-red-50[role=alert]')).includes('já existe'), 'nome de equipa repetido rejeitado');
    const b = await loginAs(browser, 'bruno@empresa.pt', 'demo12345');
    check((await b.page.textContent('header')).includes('Jurídico'), 'membro adicionado pela página da equipa');
    // ficha do utilizador também mostra a nova equipa
    const bruno = await prisma.user.findUnique({ where: { email: 'bruno@empresa.pt' } });
    await page.goto(`${BASE}/admin/utilizadores/${bruno.id}`);
    check(await page.isChecked('label:has-text("Jurídico") input'), 'ficha do utilizador reflete a equipa');
    // renomear
    const com = await prisma.team.findFirst({ where: { name: 'Comunicação' } });
    await page.goto(`${BASE}/admin/equipas/${com.id}`); await page.waitForSelector('button:has-text("Guardar alterações"):not([disabled])');
    await page.fill('#name', 'Marketing e Comunicação'); await page.click('button:has-text("Guardar alterações")');
    await page.waitForURL('**/admin/equipas');
    await b.page.goto(BASE + '/contratos');
    check((await b.page.textContent('main')).includes('Marketing e Comunicação'), 'nome novo aparece nos contratos');
    await shot(page, '08-equipas', { fullPage: true });
    // apagar movendo contratos para Comercial
    const ana = await loginAs(browser, 'ana@empresa.pt', 'demo12345');
    check(!(await listEntities(ana.page)).includes('Agência Criativa, Lda.'), 'antes: ana não vê restrito de Comunicação');
    await page.goto(`${BASE}/admin/equipas/${com.id}`); await page.waitForSelector('button:has-text("Apagar equipa"):not([disabled])');
    const comercial = await prisma.team.findFirst({ where: { name: 'Comercial' } });
    await page.selectOption('#target', comercial.id);
    await shot(page, '09-equipa-editar', { fullPage: true });
    page.once('dialog', d => d.accept()); await page.click('button:has-text("Apagar equipa")');
    await page.waitForURL('**/admin/equipas');
    check(!(await page.textContent('table')).includes('Marketing'), 'equipa apagada');
    await ana.page.reload();
    check((await listEntities(ana.page)).includes('Agência Criativa, Lda.'), 'contratos passaram para a equipa escolhida');
    await b.page.reload();
    check(!(await b.page.textContent('header')).includes('Marketing') && (await listEntities(b.page)).includes('Agência Criativa, Lda.'), 'membros retirados; criador continua a ver o seu contrato');
    // apagar Operações, restritos passam a confidenciais
    const ops = await prisma.team.findFirst({ where: { name: 'Operações' } });
    await page.goto(`${BASE}/admin/equipas/${ops.id}`); await page.waitForSelector('button:has-text("Apagar equipa"):not([disabled])');
    await page.selectOption('#target', '__CONFIDENCIAL__');
    page.once('dialog', d => d.accept()); await page.click('button:has-text("Apagar equipa")');
    await page.waitForURL('**/admin/equipas');
    const log = await prisma.contract.findFirst({ where: { entity: 'Logística Sul, Lda.' } });
    check(log.visibility === 'CONFIDENCIAL' && log.teamId === null, 'restrito passou a confidencial e sem equipa');
    const carla = await loginAs(browser, 'carla@empresa.pt', 'demo12345');
    check((await listEntities(carla.page)).includes('Logística Sul, Lda.'), 'criadora continua a ver o contrato confidencial');
    // seed não recria equipas apagadas/renomeadas
    execSync('npx tsx prisma/seed.ts', { stdio: 'ignore' });
    const names = (await prisma.team.findMany({ orderBy: { name: 'asc' } })).map(t => t.name);
    check(JSON.stringify(names) === '["Comercial","Jurídico"]', `seed não recria equipas (${names.join(', ')})`);
    for (const c of [ana, b, carla]) await c.ctx.close();
    await ctx.close(); }

  // Duplicar + responsável com acesso
  { const a = await loginAs(browser, 'ana@empresa.pt', 'demo12345');
    const parceiro = await prisma.contract.findFirst({ where: { entity: 'Parceiro Estratégico' } });
    await a.page.goto(`${BASE}/contratos/${parceiro.id}`);
    await a.page.click('a:has-text("Duplicar")'); await a.page.waitForURL('**/contratos/novo?de=*');
    await a.page.waitForSelector('button:has-text("Criar contrato"):not([disabled])');
    check(await a.page.inputValue('#entity') === 'Parceiro Estratégico' && (await a.page.textContent('main')).includes('Cópia de'), 'duplicar preenche o formulário');
    const bruno = await prisma.user.findUnique({ where: { email: 'bruno@empresa.pt' } });
    await a.page.fill('#entity', 'Parceiro Estratégico II');
    await a.page.click('[data-section-toggle="acesso"]'); await a.page.selectOption('#responsibleId', bruno.id);
    await a.page.fill('#startDate', '2026-01-01'); await a.page.fill('#endDate', '2027-06-30');
    await a.page.click('button:has-text("Criar contrato")'); await a.page.waitForURL(/\/contratos\/(?!novo)[a-z0-9]+$/);
    const dupId = a.page.url().split('/').pop();
    check((await a.page.textContent('[data-testid=audit-entry]')).includes('cópia de "Parceiro Estratégico"'), 'histórico indica a cópia');
    const b = await loginAs(browser, 'bruno@empresa.pt', 'demo12345');
    const seen = await listEntities(b.page);
    check(seen.includes('Parceiro Estratégico II') && !seen.includes('Parceiro Estratégico'), 'responsável vê o contrato confidencial de que é responsável (e só esse)');
    await b.page.goto(`${BASE}/contratos?resp=1`);
    check(JSON.stringify(await listEntities(b.page)) === '["Agência Criativa, Lda.","Parceiro Estratégico II"]', 'filtro Sou responsável');
    await b.page.goto(`${BASE}/contratos/${dupId}`);
    check(!!(await b.page.$('a:has-text("Editar")')) && !(await b.page.$('button:has-text("Apagar")')), 'responsável edita mas não apaga');
    await b.page.click('a:has-text("Editar")'); await b.page.waitForURL('**/editar');
    await b.page.waitForSelector('button:has-text("Guardar alterações"):not([disabled])');
    await b.page.fill('#scope', 'Âmbito alterado pelo responsável'); await b.page.click('button:has-text("Guardar alterações")');
    await b.page.waitForURL(`**/contratos/${dupId}`);
    check((await b.page.textContent('main')).includes('Âmbito alterado pelo responsável'), 'responsável guarda a edição');
    await b.page.goto(`${BASE}/painel`);
    check((await b.page.textContent('main')).includes('Parceiro Estratégico II'), 'painel mostra contratos de que sou responsável');
    // exportação: proibida a não-admins
    const r403 = await b.page.request.get(`${BASE}/contratos/exportar`);
    check(r403.status() === 403, 'exportar Excel: utilizador normal recebe 403');
    await prisma.contract.delete({ where: { id: dupId } }); await prisma.auditLog.deleteMany({ where: { contractId: dupId } });
    await a.ctx.close(); await b.ctx.close(); }

  // Painel, exportação Excel e histórico geral (admin)
  { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
    await page.goto(BASE + '/login'); await page.waitForSelector('button[type=submit]:not([disabled])');
    await page.fill('#email', ADMIN_EMAIL); await page.fill('#password', ADMIN_PASSWORD); await page.click('button[type=submit]');
    await page.waitForURL('**/painel');
    const main = await page.textContent('main');
    check(main.includes('Olá, Administrador') && main.includes('Próximos 30 dias'), 'login abre o painel inicial');
    await shot(page, '10-painel', { fullPage: true });
    const res = await page.request.get(`${BASE}/contratos/exportar?estado=ativo`);
    check(res.status() === 200 && res.headers()['content-type'].includes('spreadsheetml'), 'exportar Excel: admin descarrega .xlsx');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await res.body());
    const names = wb.worksheets.map(w => w.name);
    const ents = []; wb.getWorksheet('Contratos').eachRow((r, i) => { if (i > 1) ents.push(r.getCell(1).value); });
    check(JSON.stringify(names) === '["Contratos","Obrigações","Pagamentos","Outras datas"]', 'Excel com 4 folhas (inclui Obrigações)');
    check(JSON.stringify(ents.sort()) === '["Agência Criativa, Lda.","Marca Exemplo, S.A."]', `Excel respeita o filtro (ativos: ${ents.join(', ')})`);
    const start = wb.getWorksheet('Contratos').getRow(2).getCell(8).value;
    const oblSheet = []; wb.getWorksheet('Obrigações').eachRow((r, i) => { if (i > 1) oblSheet.push(`${r.getCell(1).value}|${r.getCell(4).value}`); });
    check(oblSheet.includes('Agência Criativa, Lda.|15 dias após o término (30/12/2026)'), 'folha Obrigações com o prazo');
    check(start instanceof Date, 'datas no Excel são datas reais');
    await page.goto(BASE + '/admin/historico');
    const h = await page.textContent('main');
    check(h.includes('Apagou o contrato') && h.includes('Teste E2E Editado, Lda.'), 'histórico geral inclui contratos apagados');
    await shot(page, '11-historico', { fullPage: true });
    await ctx.close(); }

  // Tipos de contrato, secções colapsáveis, notas internas, relatório financeiro, ordenação e paginação
  { const { ctx, page } = await loginAs(browser, ADMIN_EMAIL, ADMIN_PASSWORD);
    const enabled = (label) => page.waitForSelector(`button:has-text("${label}"):not([disabled])`);
    const expanded = (id) => page.getAttribute(`[data-section-toggle="${id}"]`, 'aria-expanded');

    // --- tipos de contrato ---
    await page.goto(BASE + '/admin/tipos'); await enabled('Adicionar');
    check((await page.textContent('main')).includes('Patrocínio'), 'lista de tipos inclui os tipos iniciais');
    await page.fill('#newType', 'Concessão de espaço'); await page.click('button:has-text("Adicionar")');
    await page.waitForSelector('[data-testid=type-row]:has-text("Concessão de espaço")');
    check(true, 'admin cria tipo de contrato');
    await page.fill('#newType', 'concessão DE espaço'); await page.click('button:has-text("Adicionar")');
    await page.waitForSelector('div.bg-red-50[role=alert]');
    check((await page.textContent('div.bg-red-50[role=alert]')).includes('já existe'), 'tipo repetido rejeitado');
    const rowPat = page.locator('[data-testid=type-row]', { hasText: 'Patrocínio' });
    check(await rowPat.locator('button:has-text("Remover")').isDisabled(), 'tipo em uso não pode ser removido');
    await rowPat.locator('button:has-text("Renomear")').click();
    await page.fill('input[aria-label="Novo nome para Patrocínio"]', 'Patrocínio desportivo');
    await page.click('button:has-text("Guardar")');
    await page.waitForSelector('[data-testid=type-row]:has-text("Patrocínio desportivo")');
    check((await prisma.contract.findFirst({ where: { entity: 'Marca Exemplo, S.A.' } })).type === 'Patrocínio desportivo', 'renomear o tipo atualiza os contratos');
    page.once('dialog', (d) => d.accept());
    await page.locator('[data-testid=type-row]', { hasText: 'Concessão de espaço' }).locator('button:has-text("Remover")').click();
    await page.waitForFunction(() => !document.body.innerText.includes('Concessão de espaço'));
    check(true, 'tipo sem contratos removido');
    await shot(page, '13-tipos', { fullPage: true });

    // --- formulário: tipos em lista e secções colapsáveis ---
    await page.goto(BASE + '/contratos/novo'); await enabled('Criar contrato');
    const typeOpts = await page.locator('#type option').allTextContents();
    check(typeOpts.includes('Patrocínio desportivo') && !typeOpts.includes('Concessão de espaço') && !typeOpts.includes('Patrocínio'), 'formulário mostra a lista de tipos atual');
    const closed = await Promise.all(['pagamentos', 'datas', 'documentos', 'acesso'].map(expanded));
    check(closed.every((v) => v === 'false') && await page.isVisible('#entity') && await page.isVisible('text=+ Adicionar obrigação'),
      'novo contrato: só Dados e Obrigações abertas');
    check((await page.textContent('[data-section="acesso"]')).includes('Restrito') && (await page.textContent('[data-section="pagamentos"]')).includes('Sem pagamentos'),
      'secções fechadas mostram um resumo');
    await shot(page, '14-form-colapsado', { fullPage: true });
    await page.selectOption('#type', 'Fornecimento'); await page.fill('#entity', 'Teste Secções');
    await page.fill('#startDate', '2027-01-01'); await page.fill('#endDate', '2027-12-31');
    await page.click('text=+ Adicionar obrigação'); await page.locator('[data-testid=obligation-row] textarea').fill('Obrigação de teste');
    await page.click('button:has-text("Criar contrato")');
    await page.waitForSelector('#teamId-erro');
    check(await expanded('acesso') === 'true' && (await page.textContent('#teamId-erro')).includes('Obrigatória'), 'secção fechada com erro abre sozinha');
    await page.click('text=+ Adicionar pagamento');
    check(await expanded('pagamentos') === 'true', '"+ Adicionar pagamento" abre a secção');
    const marca = await prisma.contract.findFirst({ where: { entity: 'Marca Exemplo, S.A.' } });
    await page.goto(`${BASE}/contratos/${marca.id}/editar`); await enabled('Guardar alterações');
    check(await expanded('pagamentos') === 'true' && await expanded('documentos') === 'true' && await expanded('datas') === 'true' && await expanded('acesso') === 'false',
      'editar: abertas as secções com conteúdo');

    // --- notas internas ---
    await page.goto(`${BASE}/contratos/${marca.id}`); await enabled('Adicionar nota');
    await page.click('button:has-text("Adicionar nota")'); await page.waitForSelector('#new-note-erro');
    check((await page.textContent('#new-note-erro')).includes('Escreva a nota'), 'nota vazia rejeitada');
    await page.fill('#new-note', 'Reunião com a entidade: tudo alinhado.'); await page.click('button:has-text("Adicionar nota")');
    await page.waitForSelector('[data-testid=contract-note]');
    const note = await page.textContent('[data-testid=contract-note]');
    check(note.includes('Reunião com a entidade') && note.includes('Administrador'), 'nota adicionada com autor e data');
    const ana = await loginAs(browser, 'ana@empresa.pt', 'demo12345');
    await ana.page.goto(`${BASE}/contratos/${marca.id}`); await ana.page.waitForSelector('button:has-text("Adicionar nota"):not([disabled])');
    const notesAna = ana.page.locator('[data-testid=contract-note]');
    check((await notesAna.count()) === 1 && (await notesAna.first().locator('button:has-text("Apagar")').count()) === 0, 'quem vê o contrato lê as notas mas não apaga as dos outros');
    await ana.page.fill('#new-note', 'Nota da Ana'); await ana.page.click('button:has-text("Adicionar nota")');
    await ana.page.waitForSelector('[data-testid=contract-note]:has-text("Nota da Ana")');
    ana.page.once('dialog', (d) => d.accept());
    await ana.page.locator('[data-testid=contract-note]', { hasText: 'Nota da Ana' }).locator('button:has-text("Apagar")').click();
    await ana.page.waitForFunction(() => !document.body.innerText.includes('Nota da Ana'));
    check((await notesAna.count()) === 1, 'cada pessoa apaga as suas notas');
    await shot(page, '15-notas', { fullPage: true });

    // --- relatório financeiro ---
    // Neste ponto, Logística Sul é confidencial (da Carla): em 2027 a Ana só vê o recebimento da Marca.
    await ana.page.goto(`${BASE}/relatorio?ano=2027`);
    check(norm(await ana.page.textContent('[data-testid=report-months] tfoot')) === 'Total50 000,00 €0,00 €50 000,00 €',
      'relatório respeita o acesso (Ana não vê o contrato confidencial da Carla)');
    await ana.ctx.close();
    await page.goto(`${BASE}/relatorio?ano=2027`);
    check(norm(await page.textContent('[data-testid=report-months] tfoot')).includes('8000,00 €'), 'admin vê também os contratos confidenciais no relatório');
    await page.goto(`${BASE}/relatorio?ano=2026`);
    const months = (await page.locator('[data-testid=report-months] tbody tr').allTextContents()).map(norm);
    check(months[2].includes('50 000,00 €') && months[5].includes('12 000,00 €'), 'relatório: valores no mês certo');
    check(norm(await page.textContent('[data-testid=report-months] tfoot')) === 'Total50 000,00 €12 000,00 €38 000,00 €', 'relatório: totais e saldo do ano');
    check((await page.textContent('[data-testid=report-excluded]')).includes('1 pagamento em percentagem'), 'relatório indica o que fica de fora');
    await page.goto(`${BASE}/relatorio?ano=2026&tipo=${encodeURIComponent('Patrocínio desportivo')}`);
    check(norm(await page.textContent('[data-testid=report-months] tfoot')) === 'Total50 000,00 €0,00 €50 000,00 €', 'relatório: filtro por tipo');
    const juridico = await prisma.team.findFirst({ where: { name: 'Jurídico' } });
    await page.goto(`${BASE}/relatorio?ano=2026&equipa=${juridico.id}`);
    check((await page.textContent('main')).includes('Sem pagamentos de valor fixo em 2026'), 'relatório: filtro por equipa');
    await page.goto(`${BASE}/relatorio?ano=2026`);
    await page.hover('svg g[tabindex="0"] >> nth=2');
    check((await page.textContent('[role=status]')).includes('março 2026'), 'gráfico mostra o pormenor do mês ao passar o rato');
    await shot(page, '16-relatorio', { fullPage: true });
    const rx = await page.request.get(`${BASE}/relatorio/exportar?ano=2026`);
    const wbr = new ExcelJS.Workbook(); await wbr.xlsx.load(await rx.body());
    check(rx.status() === 200 && JSON.stringify(wbr.worksheets.map((w) => w.name)) === '["Por mês","Por equipa","Por tipo","Pagamentos"]', 'relatório exporta para Excel');

    // --- ordenação e paginação ---
    await page.goto(`${BASE}/contratos?ordem=entidade`);
    const asc = await listEntities(page);
    check(JSON.stringify(asc) === '["Agência Criativa, Lda.","Logística Sul, Lda.","Marca Exemplo, S.A.","Parceiro Estratégico"]', 'ordenar por entidade');
    await page.click('thead a:has-text("Entidade")'); await page.waitForURL('**dir=desc**', { waitUntil: 'commit' });
    check(JSON.stringify(await listEntities(page)) === JSON.stringify([...asc].reverse()), 'clicar outra vez inverte a ordem');
    const comercial = await prisma.team.findFirst({ where: { name: 'Comercial' } });
    await page.goto(`${BASE}/contratos?equipa=${comercial.id}&ordem=entidade&dir=desc`);
    check(JSON.stringify(await listEntities(page)) === '["Marca Exemplo, S.A.","Agência Criativa, Lda."]', 'ordenação mantém os filtros');
    const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL.toLowerCase() } });
    await prisma.contract.createMany({ data: Array.from({ length: 50 }, (_, i) => ({
      type: 'Fornecimento', entity: `Paginação ${String(i + 1).padStart(2, '0')}`, visibility: 'PUBLICO',
      startDate: new Date('2027-01-01'), endDate: new Date('2027-12-31'), creatorId: admin.id,
    })) });
    await page.goto(`${BASE}/contratos`);
    check((await listEntities(page)).length === 50 && (await page.textContent('[data-testid=list-count]')).includes('1–50 de 54'), 'lista paginada: 50 por página');
    await page.click('a:has-text("Seguinte")'); await page.waitForURL('**pagina=2**', { waitUntil: 'commit' });
    check((await listEntities(page)).length === 4 && (await page.textContent('[data-testid=list-count]')).includes('51–54 de 54'), 'segunda página');
    await prisma.contract.deleteMany({ where: { entity: { startsWith: 'Paginação ' } } });
    await ctx.close(); }

  await browser.close(); await prisma.$disconnect();
  console.log(fails ? `\n${fails} FALHAS` : '\nTODOS OS TESTES PASSARAM');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
