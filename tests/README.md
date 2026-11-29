# Testes automáticos

`tests/e2e.js` abre a plataforma num browser real (Playwright / Chromium) e verifica, de ponta a ponta,
cerca de 150 pontos: login e bloqueio por tentativas, regras de acesso de cada perfil, criação e
edição de contratos (obrigações, prazos, pagamentos, documentos, renovação), mensagens de erro,
calendário, painel, equipas, tipos de contrato, notas internas, relatório financeiro, ordenação,
paginação, histórico e exportações para Excel.

Correm automaticamente no GitHub em cada alteração (`.github/workflows/testes.yml`).

## Correr localmente

Precisa de um PostgreSQL **só para testes** (os testes apagam e criam dados — nunca use a base de dados
de produção).

```bash
# 1. base de dados limpa com os dados de demonstração
npx prisma migrate deploy
npm run db:seed:demo

# 2. compilar e arrancar a app com a data fixa usada pelos testes
npm run build
APP_TODAY=2026-11-29 npm start

# 3. noutro terminal
npm run test:e2e
```

Variáveis: `BASE_URL` (por omissão `http://localhost:3000`), `DATABASE_URL`, `ADMIN_EMAIL`,
`ADMIN_PASSWORD` (iguais às do `.env`) e `SCREENSHOTS_DIR` (opcional, guarda capturas de ecrã).

Para repetir, volte a criar a base de dados (passo 1): os testes alteram os dados de demonstração.
