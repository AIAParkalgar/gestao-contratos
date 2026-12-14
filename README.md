# Gestão de Contratos

Plataforma web para registar e consultar contratos, com login e controlo de acesso por perfil e equipa.

## Funcionalidades (v0.1)

- **Login** com email e password. Não há registo público: as contas são criadas por um administrador.
- **Perfis**: Utilizador e Administrador.
- **Equipas**: começam com Comercial, Comunicação e Operações e são geridas pelos administradores. Um utilizador pode pertencer a várias equipas.
- **Painel inicial**: contratos ativos, o que termina ou renova nos próximos 60 dias, limites de denúncia, pagamentos dos próximos 30 dias e os contratos de que sou responsável.
- **Contratos**: tipo, entidade contratante (NIF e contactos), data de assinatura, datas de início e fim, renovação automática (duração e aviso prévio, com cálculo da data limite de denúncia), âmbito (scope), obrigações, notas, documentos (vários links, ex.: SharePoint), equipa, visibilidade e responsável interno.
- **Obrigações**: lista com descrição, quem cumpre (Parkalgar, entidade ou ambas) e prazo.
- **Prazos** (obrigações e pagamentos): numa data, no decorrer do contrato, X dias após a assinatura ou X dias após o término; as datas calculadas aparecem no Calendário.
- **Validação**: campos obrigatórios assinalados a vermelho com a mensagem junto do campo e um resumo no topo (as mesmas regras no browser e no servidor).
- **Duplicar contrato**: cria um novo contrato a partir de uma cópia de outro.
- **Histórico de alterações**: quem criou, alterou (e o quê) ou apagou cada contrato; vista geral para administradores.
- **Exportar para Excel** (administradores): contratos, obrigações, pagamentos e outras datas, com os filtros da lista.
- **Relatório financeiro**: totais a receber/pagar por mês, equipa e tipo, com gráfico e exportação para Excel (cada pessoa vê os contratos a que tem acesso).
- **Tipos de contrato**: lista gerida pelos administradores (renomear atualiza os contratos; só se remove um tipo sem uso).
- **Notas internas** por contrato: registo de contactos e decisões, com autor e data.
- **Lista de contratos** ordenável por qualquer coluna e paginada (50 por página).
- **Calendário de pagamentos**: De e Para (sempre entre a Parkalgar e a entidade contratante, indicando se é a receber ou a pagar), prazo e um montante, que pode ser:
  - um **valor** fixo em euros, ou
  - uma **percentagem** (com o campo "Percentagem de" em texto livre, ex.: "receita de bilheteira").
- **Outras datas relevantes**: renovação, rescisão antecipada, prazo de aviso prévio ou outra (com nome), cada uma com nota opcional.
- **Calendário**: vista mensal e lista dos próximos 12 meses com início e fim de contratos, pagamentos e outras datas, com filtros por tipo. Cada pessoa só vê as datas dos contratos a que tem acesso.
- **Lista** com pesquisa (entidade, tipo, obrigações) e filtros por visibilidade, equipa, estado (ativo / por iniciar / terminado) e "só os meus". Os contratos que terminam nos próximos 30 dias aparecem destacados.
- **Administração de utilizadores**: criar, editar, atribuir equipas e perfil, repor a password e desativar contas.
- **Administração de equipas**: criar, renomear, gerir membros e apagar equipas. Ao apagar, os contratos passam para outra equipa ou, se eram restritos, passam a confidenciais.
- **A minha conta**: cada utilizador pode alterar a sua password.
- **Proteção contra força bruta**: 15 minutos de bloqueio após 5 tentativas de login falhadas.

## Regras de acesso

| Visibilidade | Quem vê |
|---|---|
| Público | Todos os utilizadores |
| Restrito | Membros da equipa do contrato + quem criou |
| Confidencial | Só quem criou |

O responsável interno de um contrato vê-o sempre, mesmo que não pertença à equipa ou que o contrato seja confidencial.

- **Editar**: quem criou, o responsável interno e os administradores.
- **Apagar**: quem criou e os administradores.

Os administradores veem e podem editar todos os contratos. As regras são aplicadas no servidor
(`src/lib/access.ts`): um utilizador sem acesso recebe "não encontrado", mesmo que abra o URL diretamente.

## Marca (AIA)

A interface segue o design system **"AIA - Design System"** (Autódromo Internacional do Algarve):

- **Logótipo:** `public/brand/logo-aia-on-light.png` (fundo claro) e `logo-aia-on-dark.png` (fundo escuro), copiados sem alterações. O ícone do separador (`src/app/icon.png`) é o símbolo "A" recortado do logótipo.
- **Cores** (tokens em `src/app/globals.css`, prefixo `aia-`):
  - vermelho `#F60000`: só acento (linha do cabeçalho, separador ativo, números de destaque, caixas de seleção);
  - escuro `#2B2B2B`: texto e botões principais;
  - `#888888`: contornos dos campos;
  - `#D9D9D9`: divisórias e contornos.
- **Ajuste de acessibilidade:** em texto pequeno e no botão "Apagar" usa-se `#C70000` em vez de `#F60000`, que sobre branco não atinge o contraste mínimo de 4,5:1.
- **Tipografia:** Helvetica Neue / Helvetica / Arial; títulos, botões, menu e etiquetas em maiúsculas a negrito.
- **Estilo:** plano, sem sombras, cantos retos.
- **Cores funcionais:** verde, laranja, azul e rosa aparecem só em pequenas etiquetas de estado e no calendário, para leitura rápida.

## Tecnologia

- Next.js 15 (App Router, Server Actions) + React 19 + TypeScript
- Prisma 6 + PostgreSQL (Supabase em produção)
- Tailwind CSS 4
- Passwords com bcrypt; sessões guardadas na base de dados, com cookie httpOnly válido 7 dias

## Publicar online

Ver **[DEPLOY.md](DEPLOY.md)**: guia passo a passo para Netlify + Supabase.

## Desenvolvimento local

Requer Node.js 20 ou superior e uma base de dados PostgreSQL. Pode ser um Postgres local, por exemplo com Docker:
`docker run -d -p 5432:5432 -e POSTGRES_USER=contratos -e POSTGRES_PASSWORD=contratos postgres:16`.
Também pode ser um segundo projeto gratuito na Supabase. Nunca uses a base de dados de produção para testes.

```bash
npm install
cp .env.example .env      # ajuste DATABASE_URL, DIRECT_URL, ADMIN_EMAIL e ADMIN_PASSWORD
npm run setup             # cria as tabelas + equipas + administrador
npm run dev               # http://localhost:3000
```

Para carregar dados de demonstração (3 utilizadores e 4 contratos):

```bash
npm run db:seed:demo
```

Contas de demonstração (password `demo12345`):

- `ana@empresa.pt`: Comercial
- `bruno@empresa.pt`: Comunicação
- `carla@empresa.pt`: Operações e Comercial

O administrador inicial é criado com o `ADMIN_EMAIL` e o `ADMIN_PASSWORD` do `.env`, se ainda não existir nenhum.

## Estrutura

```
prisma/schema.prisma            modelo de dados (User, Team, Session, Contract, Payment, ContractDate, LoginAttempt)
netlify.toml                    configuração da publicação na Netlify
prisma/seed.ts                  equipas, admin inicial e dados de demonstração
src/lib/access.ts               regras de visibilidade e de edição
src/lib/auth.ts                 sessões, requireUser / requireAdmin
src/lib/validation.ts           validação (zod) de contratos e utilizadores
src/app/(app)/contratos/        lista, detalhe, criar, editar + server actions
src/app/(app)/calendario/       calendário (mês / lista)
src/lib/calendar.ts             recolha dos eventos do calendário (respeita as regras de acesso)
src/app/(app)/admin/utilizadores/  gestão de utilizadores (só admin)
src/app/(app)/admin/equipas/       gestão de equipas (só admin)
src/components/ContractForm.tsx formulário com o calendário de pagamentos
```

## Desempenho

- **Região:** o servidor da app (funções da Netlify) deve estar na mesma região que a base de dados
  (Frankfurt). Configura-se no painel da Netlify, em Functions → Region.
- **Pacote leve:** o script `build:netlify` apaga o motor Prisma da máquina de compilação antes
  do `next build`, o que torna o arranque a frio mais rápido.
- **Servidor acordado:** `netlify/functions/manter-acordado.mjs` visita a plataforma a cada 5 minutos,
  sem tocar na base de dados, para evitar arranques a frio.
- **Resposta imediata:** há uma barra de progresso no topo em todas as navegações e esqueletos de
  carregamento no Início, Novo contrato e Histórico.
- **Pré-carregamento:** está desligado nas listas de contratos; só os itens do menu são pré-carregados.

**Limitações conhecidas (Next.js 15.5):**
- Não usar `loading.tsx` em páginas que navegam por parâmetros do URL (ordenar, paginar, filtros,
  mudar de mês) nem em páginas com server actions que atualizam a própria página. Nesses casos a
  navegação ou a atualização ficava presa.
- `experimental.staleTimes` foi retirado pelo mesmo motivo.

## Disponibilidade

- **Base de dados sempre ativa:** no plano gratuito, a Supabase põe a base de dados em pausa após
  7 dias sem atividade. A tarefa agendada `manter-base-dados` (Netlify) chama `/api/saude` uma vez
  por dia, que faz uma consulta mínima à base de dados. Se a base de dados ficar mesmo assim em
  pausa, reative-a no painel da Supabase (Restore project). O plano Pro da Supabase nunca pausa e
  inclui cópias de segurança diárias.
- **Página de erro:** quando o servidor ou a base de dados falham, aparece uma página com a marca
  AIA ("Plataforma temporariamente indisponível") e um botão para tentar novamente.

## Testes

Testes de ponta a ponta num browser real: ver **[tests/README.md](tests/README.md)**. Correm automaticamente
no GitHub (GitHub Actions) em cada alteração.

## Migrações

Novas tabelas devem ter `ENABLE ROW LEVEL SECURITY` na sua migração (bloqueia a Data API da Supabase).
Como a migração `enable_rls` usa a tabela `_prisma_migrations`, o `prisma migrate dev` falha na base de dados
"shadow"; para criar uma migração, gere o SQL com
`npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script`
e guarde-o numa nova pasta em `prisma/migrations/`.

## Próximos passos possíveis

- Anexar o PDF do contrato
- Alertas por email de fim de contrato, pagamentos e prazos de aviso prévio
- Estado dos pagamentos (pendente / pago) e pagamentos em atraso
- Estado de cada pagamento (pendente / pago)
- Valor total do contrato e cálculo das percentagens
- Login com Microsoft 365
- Domínio próprio (ex.: contratos.empresa.pt)
