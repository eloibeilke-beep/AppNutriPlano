# NutriPlano

**Planejamento nutricional que cabe na rotina.** Um aplicativo (Android, iOS e PWA) para o paciente e um painel web para a nutricionista: cardápios semanais por dia da semana e por período do dia, lista de compras calculada de verdade (com fator de cocção e fator de correção) e um canal direto de orientação entre os dois.

---

## Sumário

- [Funcionalidades](#funcionalidades)
- [Stack e estrutura](#stack-e-estrutura)
- [Como rodar](#como-rodar)
- [Publicar na Vercel (front-end) + API](#publicar-na-vercel-front-end--api)
- [Contas de demonstração](#contas-de-demonstração)
- [Banco de dados no Firebase (Firestore)](#banco-de-dados-no-firebase-firestore)
- [Como os cálculos funcionam](#como-os-cálculos-funcionam)
- [Scripts](#scripts)
- [Testes](#testes)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [App mobile (Capacitor) e PWA](#app-mobile-capacitor-e-pwa)
- [Limitações e próximos passos](#limitações-e-próximos-passos)

---

## Funcionalidades

### Painel da nutricionista (`/admin`)

| Tela | O que faz |
|---|---|
| **Visão geral** | Saudação, anel de adesão dos pacientes nos últimos 7 dias, totais de pacientes/planos/refeições, distribuição por refeições/dia (4, 5 ou 6), custo médio de compras e tabela de pacientes com acesso ao prontuário. |
| **Pacientes** | Busca e filtros por status (em acompanhamento, em preparação, inativo). Cards com plano ativo/rascunho, peso, adesão, altura e restrições. Cadastro de novo paciente. |
| **Prontuário do paciente** | Abas **Cardápio atual**, **Compras**, **Evolução** (gráfico e registro de peso) e **Conversa**. Sidebar com ficha clínica, objetivo, restrições, observações e nutricionista responsável. |
| **Cardápios** | Lista de planos com status (ativo, rascunho, arquivado), dias configurados, macros médios, grade dos 7 dias com atalho para cada dia, ativar rascunho e excluir. Criação de novo cardápio escolhendo 4, 5 ou 6 refeições/dia. |
| **Editor de cardápio** | Montagem por dia da semana e por slot (café da manhã, lanche da manhã, almoço, lanche da tarde, jantar, ceia). Adicionar/remover refeições, editar título, horário e orientação, adicionar alimentos do banco, ajustar quantidade inline e ver os macros recalculados na hora. Alternância de 4/5/6 refeições com confirmação. Aba **Lista de compras** do plano. |
| **Alimentos** | Banco de alimentos com composição por 100 g/ml, categoria, unidade de compra (g, ml, un + peso por unidade), fator de cocção (FC), fator de correção (FCor) e preço (por kg/L ou por unidade). Busca, filtro por categoria, cadastro, edição e exclusão (bloqueada quando o alimento está em uso). |
| **Compras** | Lista de compras por cardápio, com período semanal (7 dias), quinzenal (14 dias) ou mensal (30 dias). |
| **Orientações** | Conversas com todos os pacientes: lista ordenada por última mensagem, contador de não lidas, chat com marcação de leitura e atualização automática. |
| **Equipe** (superadmin) | Exclusiva do superadmin: lista as contas de nutricionista com pacientes e planos ativos, cria novas contas (nome, e-mail e senha inicial), redefine a senha e exclui contas sem pacientes ou cardápios vinculados. |

### Aplicativo do paciente (`/app`)

| Tela | O que faz |
|---|---|
| **Início** | Saudação, anel de progresso do dia, resumo nutricional de hoje (kcal e macros vs. meta do plano), última orientação da nutricionista, aviso de mensagens não lidas e refeições do dia com itens, quantidade, orientação e botão **concluir refeição**. |
| **Cardápio** | 7 cards de dias da semana (com destaque para hoje, kcal, macros e refeições). Ao tocar no dia, abre as refeições **agrupadas por período**: Matutino, Meio-dia, Vespertino e Noturno, com descrição, alimentos, quantidades, macros e orientações. |
| **Compras** | A mesma lista calculada (semanal, quinzenal ou mensal) com itens conferidos, marcação do que já foi comprado, custo estimado e impressão/PDF. |
| **Conversa** | Chat direto com a nutricionista, com marcação de leitura. |
| **Perfil** | Dados pessoais, IMC com classificação, peso atual e evolução, plano ativo e registro de novas medições de peso. |

### Regras de refeições por dia

| Refeições/dia | Slots |
|---|---|
| 4 | `breakfast`, `lunch`, `afternoon_snack`, `dinner` |
| 5 | + `morning_snack` |
| 6 | + `supper` (ceia) |

Períodos: **Matutino** (café da manhã, lanche da manhã), **Meio-dia** (almoço), **Vespertino** (lanche da tarde) e **Noturno** (jantar, ceia).

---

## Stack e estrutura

- **Backend** — Node.js 22+, Express 5, SQLite (`better-sqlite3`), autenticação JWT, validação com Zod, `helmet`, CORS e rate limit no login. Serve o build do front-end em produção.
- **Front-end** — React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router 7, `lucide-react`. Fontes locais (Fraunces + Plus Jakarta Sans), sem dependências de CDN.
- **App** — o mesmo SPA empacotado com **Capacitor 8** (`web/android` e `web/ios`) e instalável como **PWA** (manifest + service worker).
- **Testes** — Vitest + Supertest (47 testes de cálculo, API, sincronização Firestore e criptografia de senhas).

```
.
├─ package.json              # workspaces npm: server + web
├─ vercel.json               # deploy do front-end no Vercel (build do workspace web, fallback da SPA, cache do sw.js)
├─ render.yaml               # blueprint do Render: API + disco persistente para o SQLite
├─ firebase.json             # configuração do Firebase (Firestore)
├─ .firebaserc               # projeto padrão: appnutriplano
├─ firestore.rules           # regras de segurança do Firestore
├─ firestore.indexes.json    # índices compostos do Firestore
├─ scripts/generate-icons.mjs
├─ scripts/firebase-seed.mjs # exporta SQLite -> Cloud Firestore
├─ server/
│  ├─ src/
│  │  ├─ app.js              # Express: rotas /api + SPA em produção
│  │  ├─ index.js            # bootstrap (carrega .env, seed automático, listen)
│  │  ├─ db.js               # schema SQLite
│  │  ├─ calc.js             # FC, FCor, arredondamento, dias da semana, compras
│  │  ├─ shoppingService.js  # períodos weekly/biweekly/monthly e query
│  │  ├─ helpers.js          # hidratação de planos, totais, resumos de cliente
│  │  ├─ seed.js             # dados de demonstração
│  │  ├─ superadmin.js      # conta superadmin (papel admin) e criação/atualização dela
│  │  ├─ superadmin-cli.js  # comando "npm run superadmin"
│  │  └─ routes/             # auth, clients, plans, foods, staff, me, dashboard
│  ├─ tests/                 # calc.test.js, api.test.js
│  └─ data/                  # nutriplano.db (criado automaticamente)
└─ web/
   ├─ src/
   │  ├─ pages/admin/        # Dashboard, Clients, ClientDetail, Plans, PlanBuilder, Foods, Shopping, Messages
   │  ├─ pages/client/       # Home, Week, Day, ClientShopping, ClientChat, Profile
   │  ├─ components/         # AdminLayout, ClientLayout, ShoppingPanel, ChatPanel, WeightTracker, Charts, modais, UI
   │  ├─ context/            # AuthContext, ToastContext
   │  └─ lib/                # api.ts, format.ts (constantes/formatadores), hooks.ts
   ├─ public/                # manifest.webmanifest, sw.js, ícones
   ├─ android/               # projeto Android (Capacitor)
   ├─ ios/                   # projeto iOS (Capacitor)
   ├─ capacitor.config.ts
   └─ .env.capacitor.example # modelo de configuração da API para o app nativo
```

---

## Como rodar

Pré-requisitos: **Node.js ≥ 22.12** e npm.

```bash
npm install
```

### Desenvolvimento

```bash
npm run dev
```

- API: <http://localhost:4000>
- App/painel (Vite com proxy `/api`): <http://localhost:5173>

Na primeira execução o banco `server/data/nutriplano.db` é criado e populado automaticamente com 43 alimentos, 5 pacientes, 4 cardápios (3 ativos completos e 1 rascunho), mensagens, histórico de peso e refeições concluídas dos últimos 7 dias.

Para recriar o banco de demonstração do zero:

```bash
npm run seed
```

### Produção (um único servidor)

```bash
npm run build     # gera web/dist
npm start         # API + app/painel em http://localhost:4000
```

O servidor Express entrega o build do front-end, o manifest, o service worker e os ícones, com fallback de SPA para rotas como `/admin/clientes/1` ou `/app/cardapio/2`.

---

## Publicar na Vercel (front-end) + API

> **Importante:** o Vercel hospeda o front-end (`web/`), mas **não** o back-end como está hoje. A API usa Express + SQLite em arquivo (`better-sqlite3`); em funções serverless o disco é efêmero (os dados se perdem a cada deploy/cold start e cada instância teria um banco diferente). Para manter os dados persistentes, a API precisa rodar em um serviço contínuo com **disco persistente** — Render, Railway, Fly.io ou um VPS. (Rodar tudo no Vercel só seria viável migrando o banco para um serviço externo como Turso/libSQL, Firestore ou Postgres, o que exige refatorar as consultas síncronas da API.)

### 1. API em um host com disco persistente (ex.: Render)

**Blueprint (recomendado):** suba o repositório no GitHub, no Render escolha **New → Blueprint** e selecione o repositório. O [`render.yaml`](render.yaml) cria o serviço `nutriplano-api` com Node 22, health check em `/api/health`, disco persistente de 1 GB em `/var/data` e `DB_PATH=/var/data/nutriplano.db`. Na criação, informe:

- `SUPERADMIN_PASSWORD`: senha forte do superadmin (`admin@nutriplano.app`);
- `CLIENT_ORIGINS`: a URL pública do front-end no Vercel (ex.: `https://nutriplano.vercel.app`), que você pode preencher depois em **Environment**;
- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON da conta de serviço do Firebase (pode ser em texto ou base64) com permissão no Cloud Firestore, para que contas de nutricionista criadas/editadas/excluídas em **Equipe** sejam sincronizadas em tempo real com `users/{uid}` no Firestore. Sem essa variável, a gestão de equipe continua funcionando no SQLite, mas o Firestore não é atualizado (a resposta da API traz `firestore.synced: false` e o painel mostra um aviso);
- `PASSWORD_ENCRYPTION_KEY`: chave que criptografa a senha das contas de equipe no campo `passwordEncrypted` do Firestore (use a mesma do `.env` local para descriptografar depois com `npm run firebase:password`; sem ela a conta sincroniza, mas a senha não é gravada e o painel avisa).

O `JWT_SECRET` é gerado automaticamente. O plano **Starter** (pago) é necessário porque discos persistentes não existem no plano gratuito. Ao final, copie a URL pública do serviço, ex.: `https://nutriplano-api.onrender.com`, e confirme `GET https://nutriplano-api.onrender.com/api/health`.

**Manual:** crie um Web Service apontando para o repositório, com Build Command `npm install`, Start Command `npm start` e as variáveis `NODE_VERSION=22`, `JWT_SECRET`, `DB_PATH=/var/data/nutriplano.db`, `SUPERADMIN_NAME`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `CLIENT_ORIGINS`, `FIREBASE_PROJECT_ID=appnutriplano`, `FIREBASE_SERVICE_ACCOUNT_JSON` e `PASSWORD_ENCRYPTION_KEY`; adicione um Persistent Disk montado em `/var/data`. Mantenha **uma única instância** (o SQLite não compartilha o arquivo entre instâncias).

### 2. Front-end no Vercel

**Pelo painel:**

1. **Add New → Project** e importe o repositório. Mantenha **Root Directory** vazio (a raiz do monorepo) — o [`vercel.json`](vercel.json) da raiz já define o build.
2. O preset **Vite** é detectado; as configurações vêm do `vercel.json`: Install Command `npm install`, Build Command `npm run build` e Output Directory `web/dist`.
3. Em **Settings → Environment Variables**, adicione `VITE_API_URL` com a URL pública da API (sem `/api` e sem barra no final, ex.: `https://nutriplano-api.onrender.com`) para Production, Preview e Development.
4. Faça o deploy. O `vercel.json` já configura o fallback da SPA (`/admin/...`, `/app/...` → `/index.html`) e `Cache-Control: no-cache` para `sw.js` e o manifest.

> `VITE_API_URL` é embutida no bundle durante o build. Se mudar a URL da API, altere a variável e refaça o deploy (**Redeploy**).

**Pela CLI** (na raiz do repositório):

```bash
npm i -g vercel
vercel login
vercel link
vercel env add VITE_API_URL production   # informe https://nutriplano-api.onrender.com
vercel --prod
```

### 3. Checklist de produção

- Troque a senha padrão do superadmin (`SUPERADMIN_PASSWORD` ou `npm run superadmin -- --password "…"`) e use um `JWT_SECRET` forte.
- Configure `CLIENT_ORIGINS` na API com a URL do Vercel (e domínio próprio, se houver). Se estiver em branco, a API reflete qualquer origem.
- Se for usar o app nativo (Capacitor), aponte `web/.env.capacitor` para a mesma URL HTTPS da API e rode `npm run cap:sync`.
- Verifique o login em produção e faça backup do arquivo/disco do SQLite.
- Não publique a API/SQLite como função no Vercel: o `vercel.json` publica apenas o build estático de `web/`.

---

## Contas de demonstração

| Perfil | E-mail | Senha | Observações |
|---|---|---|---|
| Superadmin | `admin@nutriplano.app` | `admin123` | Administrador NutriPlano — papel `admin`. Cria e gerencia as contas de nutricionista em **Equipe** (`/admin/equipe`) e vê todos os pacientes. |
| Nutricionista | `nutri@nutriplano.app` | `nutri123` | Dra. Marina Costa — vê todos os pacientes |
| Paciente | `ana@nutriplano.app` | `cliente123` | Ana Beatriz Souza — 5 refeições/dia, plano ativo **Equilíbrio diário** |
| Paciente | `carlos@nutriplano.app` | `cliente123` | Carlos Eduardo Lima — 6 refeições/dia, plano **Performance e massa magra** |
| Paciente | `juliana@nutriplano.app` | `cliente123` | Juliana Ferreira — 4 refeições/dia, plano **Leveza e saúde intestinal** |
| Paciente | `rafael@nutriplano.app` | `cliente123` | Rafael Nogueira — plano em **rascunho** (Controle glicêmico) |
| Paciente | `fernanda@nutriplano.app` | `cliente123` | Fernanda Alves — ainda **sem plano** |

A tela de login também tem botões de acesso rápido para o superadmin, para a nutricionista e para a paciente Ana.

> **Superadmin:** o papel `admin` é o nível mais alto do sistema. Só ele acessa **Equipe** (`/admin/equipe`) e o `POST /api/staff`, que cria contas de nutricionista (papel `nutritionist`). Cada nutricionista entra com o próprio e-mail e vê apenas os pacientes vinculados a ela. Um banco já existente ganha a conta padrão automaticamente ao subir o servidor (`ensureSuperadmin`), e `npm run superadmin` cria outra conta ou troca a senha. Em produção, **troque a senha padrão** (`SUPERADMIN_PASSWORD` ou `npm run superadmin -- --password "…"`).

---

## Banco de dados no Firebase (Firestore)

O projeto **AppNutriPlano** (`appnutriplano`) tem um banco **Cloud Firestore** em modo nativo (região `southamerica-east1`) criado e populado com os dados do NutriPlano: perfis (admin, nutricionista e pacientes), fichas dos pacientes, evolução de peso, mensagens, refeições concluídas, alimentos, cardápios completos e listas de compras calculadas.

- Console: <https://console.firebase.google.com/project/appnutriplano/firestore/databases/-default-/data>
- Projeto: `appnutriplano` · banco: `(default)`

### Coleções

| Coleção | ID do documento | Conteúdo |
|---|---|---|
| `users` | `u_admin`, `u_nutri`, `u_ana`, ... | Perfis: nome, e-mail, `role` (`admin`/`nutritionist`/`client`), cor do avatar e, para pacientes, `clientId`. O ID foi escolhido para ser o UID do Firebase Auth quando ele for ativado. |
| `clients` | UID do paciente (`u_ana`, ...) | Ficha clínica: objetivo, restrições, refeições/dia, status, plano ativo e resumo de peso (`currentWeightKg`, `firstWeightKg`, `weightChangeKg`). |
| `clients/{uid}/weightLogs` | data `AAAA-MM-DD` | Peso, circunferência da cintura e observações. |
| `clients/{uid}/messages` | `msg_0001`, ... | Orientações nutricionista ↔ paciente, com `senderId`, `senderRole`, `createdAt` e `readAt`. |
| `clients/{uid}/mealCompletions` | data `AAAA-MM-DD` | Refeições concluídas no dia: `planId` e `meals: [{ mealId, completedAt }]`. |
| `foods` | `f1`...`f43` | Banco de alimentos: macros por 100 g/ml, unidade de compra, peso por unidade, FC, FCor e preços. |
| `plans` | `p1`...`p4` | Cardápios: paciente, nutricionista, status, refeições/dia, `summary` (dias ativos, refeições e totais médios) e `daySummaries`. |
| `plans/{planId}/days` | `0` (segunda) ... `6` (domingo) | Refeições do dia (`meals`) com itens (`items`), totais e prévia de compra de cada item; só existem documentos para dias configurados. |
| `shoppingLists` | `{planId}_{period}_{AAAA-MM-DD}` | Compras calculadas para `weekly` (7), `biweekly` (14) e `monthly` (30) dias: `items` com peso bruto, quantidade de compra e custo, `summary` e `checkedFoodIds`. |
| `config/app` | `app` | Constantes do app: slots de refeição, presets de 4/5/6 refeições, períodos, ordem de categorias, cores e dias da semana. |
| `meta/seed` | `seed` | Metadados da carga (data, origem, contagens). |

Resumo da carga atual (**159 documentos**): 7 usuários (6 do app + o perfil administrador `admin@nutriplano.app` em `users/u_admin`), 5 pacientes, 43 alimentos, 4 cardápios (24 dias), 12 listas de compras (4 cardápios × 3 períodos), 31 registros de peso, 10 mensagens e 21 dias com refeições concluídas.

### Regras de segurança

As regras em `firestore.rules` são baseadas em papéis (`users/{uid}.role`): admin e a nutricionista responsável gerenciam pacientes, cardápios, alimentos e listas; o paciente lê apenas os próprios dados, registra peso, conclui refeições, envia mensagens e altera somente os itens conferidos (`checkedFoodIds`) da lista de compras. Sem autenticação, todo acesso de cliente é negado; o servidor (Admin SDK) continua com acesso total. Os índices compostos ficam em `firestore.indexes.json`.

> **Importante:** o Firebase Auth ainda não foi inicializado no projeto, então os logins (e-mail/senha) continuam no SQLite local (`npm run dev` / `npm start`). Os IDs em `users/` (`u_admin`, `u_nutri`, `u_ana`, ...) já estão prontos para virarem UIDs do Firebase Auth quando essa etapa for feita, e o perfil `admin@nutriplano.app` já existe no Firestore e no SQLite como superadmin (papel `admin`). A API Express atual continua lendo e gravando no SQLite; o Firestore está populado e pronto para a migração do backend.

### Popular, simular e publicar

Pré-requisito: `firebase login` e `gcloud auth login` (ou `FIREBASE_ACCESS_TOKEN` com um token OAuth).

```bash
npm run seed                         # garante o SQLite de demonstração atualizado
npm run firebase:seed -- --dry-run   # só mostra as contagens, sem enviar nada
npm run firebase:seed                # exporta SQLite -> Firestore
npm run firebase:deploy              # publica firestore.rules e firestore.indexes.json
```

O script `scripts/firebase-seed.mjs` lê `server/data/nutriplano.db`, recalcula totais e listas de compras com as mesmas fórmulas do servidor e grava via API REST do Firestore em lotes de 200 documentos. Rodar de novo atualiza os documentos existentes (documentos antigos que mudaram de ID não são removidos automaticamente).

### Sincronização das contas de equipe (tempo real)

As rotas `POST /api/staff`, `PUT /api/staff/:id`, `POST /api/staff/:id/password` e `DELETE /api/staff/:id` (tela **Equipe** do superadmin) sincronizam automaticamente o documento `users/{uid}` no Firestore usando o mesmo UID determinístico do seed (`buildUserIds` em `server/src/firebaseIds.js`):

- **Criar nutricionista** e **Redefinir senha** gravam a senha **criptografada** no campo `passwordEncrypted` (AES-256-GCM, formato `enc:v1:<iv>:<tag>:<ciphertext>`; nunca texto puro). A chave vem de `PASSWORD_ENCRYPTION_KEY` (64 caracteres hexadecimais, base64 de 32 bytes ou frase derivada com SHA-256), definida no `.env` da raiz (ignorado pelo git; veja `.env.example`). Use a **mesma chave** no Render e localmente para conseguir descriptografar com `npm run firebase:password`.
- **Editar nome/e-mail** usa `updateMask` só nos campos de perfil, preservando a senha criptografada; se o e-mail mudar o UID, o `passwordEncrypted` é levado para o documento novo e o antigo é removido.
- **Excluir** apaga o documento correspondente do Firestore (404 conta como já removido).
- Sem `PASSWORD_ENCRYPTION_KEY`, o perfil é sincronizado, mas a senha não é gravada (a senha antiga do documento não é apagada) e a resposta traz `passwordSynced: false` + `passwordError`.
- Para ver a senha de uma conta gravada no Firestore:
  ```bash
  npm run firebase:password -- u_danielscherendacruz
  npm run firebase:password -- danielscherendacruz@gmail.com
  npm run firebase:password -- --ciphertext "enc:v1:..."
  ```
  O comando precisa da mesma `PASSWORD_ENCRYPTION_KEY` usada ao gravar e de credencial do Firebase (conta de serviço, `FIREBASE_ACCESS_TOKEN` ou `gcloud auth login`).

Autenticação da sincronização (`server/src/firebaseAuth.js`), em ordem:

1. `FIREBASE_SERVICE_ACCOUNT_JSON` / `FIREBASE_SERVICE_ACCOUNT` / `GOOGLE_SERVICE_ACCOUNT_JSON`: JSON da conta de serviço em texto ou base64 (recomendado no Render). Crie em **Console do Firebase → Configurações do projeto → Contas de serviço → Gerar nova chave privada** e dê à conta acesso ao Cloud Firestore (ex.: papel **Cloud Datastore User**).
2. `GOOGLE_APPLICATION_CREDENTIALS`: caminho de um arquivo JSON de conta de serviço.
3. `FIREBASE_ACCESS_TOKEN` / `GOOGLE_OAUTH_ACCESS_TOKEN`: token OAuth pronto.
4. `gcloud auth print-access-token`: usado automaticamente em desenvolvimento local quando `gcloud auth login` está ativo.

Para gerar o base64 no PowerShell (cole o resultado em `FIREBASE_SERVICE_ACCOUNT_JSON`):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("serviceAccountKey.json"))
```

A sincronização é **best-effort**: se o Firebase falhar ou falte credencial, a conta continua sendo criada/editada/excluída no SQLite e a resposta da API inclui `firestore: { synced: false, error: "..." }`; a tela **Equipe** mostra um toast de aviso. Defina `FIREBASE_SYNC_DISABLED=1` para desligar (os testes usam isso). Pacientes, cardápios, mensagens e demais coleções continuam sendo copiados apenas por `npm run firebase:seed`.

---

## Como os cálculos funcionam

Cada alimento é cadastrado com valores nutricionais **por 100 g/ml do alimento pronto**, a forma de compra e dois fatores:

- **FC (fator de cocção / rendimento)**: quanto o alimento rende ao preparar. Ex.: 100 g de arroz cru viram 250 g cozidos → `FC = 2,50` (média de 1 a 3, conforme cereais e leguminosas).
- **FCor (fator de correção)**: corrige perdas de limpeza (cascas, sementes, aparas). Ex.: banana prata `FCor = 1,30`; ovo `1,10`; carnes `1,05–1,10`.

Fórmulas por alimento, para a soma das porções prontas no período:

```
peso cru limpo = peso pronto ÷ FC
peso bruto     = peso cru limpo × FCor
```

Arredondamento e custo:

- **g / ml**: quantidade arredondada **para cima** na unidade inteira (ex.: 50,5 g → 51 g).
- **un**: `quantidade = ⌈peso bruto ÷ peso por unidade⌉` (mínimo 1). O peso por unidade vem do cadastro (`unitWeightG`); se não houver, assume-se 100 g por unidade.
- Custo: `(quantidade em g ÷ 1000) × preço por kg` ou `quantidade em unidades × preço por unidade`.

Períodos (sempre **para frente**, a partir da data de início):

| Período | Dias |
|---|---|
| Semanal | 7 |
| Quinzenal | 14 |
| Mensal | 30 |
| Personalizado | 1 a 366 (`?days=N`) |

A lista considera **quantas vezes cada dia da semana aparece no período**. Ex.: começando numa quarta-feira, 30 dias têm cinco quartas e cinco quintas, mas apenas quatro segundas — e as refeições de segunda entram 4 vezes. Também é possível escolher outra data de início (`?start=AAAA-MM-DD`).

Exemplo do seed: no plano da Ana (semanal), o arroz branco cozido soma 400 g prontos na semana; com `FC = 2,50` e `FCor = 1,00`, a compra é de 160 g.

O custo total impresso na lista é a soma dos custos arredondados de cada item.

---

## Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | Sobe API (`:4000`) e front-end Vite (`:5173`) juntos |
| `npm run build` | Type-check + build de produção do front-end (`web/dist`) |
| `npm start` | Sobe a API servindo o build em `http://localhost:4000` |
| `npm run seed` | Recria o banco de demonstração |
| `npm run superadmin` | Cria uma conta superadmin ou atualiza a existente (`-- --name "…" --email "…" --password "…"`; sem argumentos usa `SUPERADMIN_*` ou os padrões) |
| `npm run firebase:seed` | Exporta os dados do SQLite para o Cloud Firestore (`-- --dry-run` apenas simula) |
| `npm run firebase:deploy` | Publica regras e índices do Firestore no projeto `appnutriplano` |
| `npm test` | Roda os testes (Vitest + Supertest) |
| `npm run icons` | Regenera ícones PWA/Android/iOS a partir de `scripts/generate-icons.mjs` |
| `npm run cap:sync` | Build mobile + sincroniza `android/` e `ios/` (requer `web/.env.capacitor`) |
| `npm run cap:android` | Build mobile, sincroniza e abre o projeto Android no Android Studio |
| `npm run cap:ios` | Build mobile, sincroniza e abre o projeto iOS no Xcode (macOS) |

Atalhos por workspace: `npm run <script> -w server` e `npm run <script> -w web` (em `web`: `build:mobile`, `preview`).

> O `cap:sync` usa o build mobile (com `VITE_API_URL` de `web/.env.capacitor`), copia para `web/android` e `web/ios` e, no final, roda o build web normal — assim `web/dist` continua pronto para ser servido em `http://localhost:4000` com a API na mesma origem.

---

## Testes

```bash
npm test
```

- `server/tests/calc.test.js` — `countWeekdays` (7, 14, 30 dias, virada de ano), `calcPurchaseForFood` (FC/FCor, arredondamento em g/ml/un, fallback de 100 g/un, fatores inválidos), `calcShopping` (ocorrências por dia da semana, totais, períodos inválidos) e `resolvePeriodDays`.
- `server/tests/api.test.js` — testes de integração com o app Express em um banco SQLite em memória (`DB_PATH=:memory:`): login e autorização por papel, gestão de contas pelo superadmin (login, criação de nutricionista, isolamento dos pacientes, redefinição de senha e bloqueios de exclusão), compras semanal/quinzenal/mensal/personalizada, dia do paciente e concluir/desmarcar refeição, plano semanal completo, paciente sem plano, compras do paciente e canal de orientação (envio, não lidas e marcação de leitura).

---

## Variáveis de ambiente

Copie `.env.example` para `.env` na raiz (ou em `server/`) conforme a necessidade.

| Variável | Onde | Padrão | Descrição |
|---|---|---|---|
| `PORT` | servidor | `4000` | Porta da API |
| `JWT_SECRET` | servidor | segredo de desenvolvimento | **Troque em produção** |
| `DB_PATH` | servidor | `server/data/nutriplano.db` | Caminho do SQLite (`:memory:` para testes) |
| `CLIENT_ORIGINS` | servidor | libera a origem da requisição | Origens CORS separadas por vírgula (ex.: `capacitor://localhost,https://localhost`) |
| `VITE_API_URL` | build do front-end | `""` (mesma origem) | URL pública da API (sem `/api`). Obrigatória no app nativo e no deploy do front-end na Vercel (`web/.env.capacitor`) |
| `SUPERADMIN_NAME` | servidor / CLI | `Administrador NutriPlano` | Nome da conta superadmin criada automaticamente quando não existe nenhum `admin` |
| `SUPERADMIN_EMAIL` | servidor / CLI | `admin@nutriplano.app` | E-mail (login) da conta superadmin |
| `SUPERADMIN_PASSWORD` | servidor / CLI | `admin123` | Senha da conta superadmin — **troque em produção** |

JWT expira em 7 dias. Senhas são armazenadas com hash bcrypt.

---

## App mobile (Capacitor) e PWA

### PWA

Com `npm run build` + `npm start`, abra `http://localhost:4000` em um navegador compatível (Chrome/Edge/Android, Safari/iOS) e use **Instalar aplicativo / Adicionar à Tela de Início**. O manifest define `display: standalone`, tema `#0F644C`, ícones 192/512 e maskable; o service worker (`web/public/sw.js`) guarda o app shell em cache (rede primeiro para navegação, stale-while-revalidate para estáticos e **sem cache para `/api`**).

### App nativo (Android e iOS)

Os projetos nativos já estão gerados em `web/android` e `web/ios` (appId `app.nutriplano.mobile`). O app usa os arquivos empacotados no próprio aparelho — portanto **precisa saber onde está a API**:

1. Copie `web/.env.capacitor.example` para `web/.env.capacitor` e ajuste `VITE_API_URL`:
   - Emulador Android: `http://10.0.2.2:4000`
   - Simulador iOS: `http://localhost:4000`
   - Celular físico na mesma rede Wi-Fi: `http://SEU_IP_LOCAL:4000` (suba a API com `npm start`; para acesso externo use HTTPS)
   - Produção: `https://api.seudominio.com`
2. Gere e sincronize: `npm run cap:sync` (ou `npm run cap:android` / `npm run cap:ios`).
3. **Android**: abra `web/android` no Android Studio e rode, ou compile por linha de comando:

   ```powershell
   cd web\android
   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
   $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
   .\gradlew.bat assembleDebug
   ```

   O APK de debug fica em `web/android/app/build/outputs/apk/debug/app-debug.apk`. Neste ambiente ele já foi compilado com sucesso (4,4 MB), configurado para o emulador Android acessar a API em `http://10.0.2.2:4000` (rode `npm start` na máquina antes de abrir o app). Para instalar em um celular físico, ajuste `VITE_API_URL` para o IP da máquina na rede Wi-Fi e rode `npm run cap:sync` + build novamente.
4. **iOS**: requer macOS com Xcode. Rode `npm run cap:ios` (ou `npx cap open ios` dentro de `web/`) e execute no simulador/dispositivo. O projeto já está gerado e sincronizado, mas não é compilável no Windows.

Observações:

- O `gradle.properties` de `web/android` inclui `android.overridePathCheck=true` porque este projeto está em um caminho com acentos (`Área de Trabalho/.../Cardápio`). Ainda assim, o mais seguro é usar um caminho sem caracteres especiais.
- Para permitir testes com a API local via HTTP, o projeto Android está com `usesCleartextTraffic="true"` no `AndroidManifest.xml` e `android.allowMixedContent: true` no `capacitor.config.ts` (o app roda em `https://localhost` e chama a API em `http://`). Em produção com HTTPS, esses dois ajustes podem ser removidos.
- Se o app for gerado sem `VITE_API_URL`, as telas exibem uma mensagem clara pedindo a configuração em vez de falharem silenciosamente.
- O bundle web é uma SPA única de ~540 kB (147 kB gzip), dentro do limite ajustado no `vite.config.ts`.

---

## Limitações e próximos passos

- **Tempo real do chat**: as novas mensagens aparecem por atualização automática a cada 10 s (e ao voltar para a janela); não há WebSocket/notificações push nativas.
- **Configuração local do build nativo**: este ambiente tem um `web/.env.capacitor` apontando para `http://10.0.2.2:4000` (emulador Android). O arquivo é ignorado pelo git; em outra máquina, copie `web/.env.capacitor.example` e ajuste a URL.
- **Autenticação**: JWT em `localStorage` (adequado para demonstração); para produção, considere cookies `httpOnly`/refresh tokens e recuperação de senha por e-mail.
- **Contas de nutricionista**: o seed traz uma nutricionista (Dra. Marina); o superadmin (`admin@nutriplano.app`, papel `admin`) cria as demais em **Equipe** (`/admin/equipe`) e vê todos os pacientes. Ainda não há transferência de pacientes entre nutricionistas pela interface, por isso uma conta com pacientes ou cardápios vinculados não pode ser excluída (é possível redefinir a senha).
- **App nativo**: requer `VITE_API_URL` configurada e um servidor acessível pelo aparelho (HTTPS em produção). O APK de debug foi compilado; a execução em dispositivo/emulador não foi testada aqui porque não havia nenhum conectado nesta máquina. O build iOS não foi executado (requer macOS/Xcode).
- **Impressão da lista de compras** usa o diálogo de impressão do navegador (salvar como PDF); não há geração de PDF no servidor.
- **Sem migrações formais de banco**: o schema é criado com `CREATE TABLE IF NOT EXISTS`; alterações futuras de colunas pedem migração.
- **Firebase**: o Cloud Firestore já está criado e populado em `appnutriplano` (veja [Banco de dados no Firebase](#banco-de-dados-no-firebase-firestore)). A API Express continua usando o SQLite como fonte da verdade e o Firebase Auth ainda não foi inicializado. Contas de equipe (superadmin e nutricionistas) criadas/editadas/excluídas pela API são sincronizadas em tempo real com `users/{uid}` no Firestore; pacientes, cardápios, compras e mensagens ainda dependem de `npm run firebase:seed` para atualizar a cópia. Próximos passos: estender a sincronização em tempo real às demais coleções, ativar o Auth com os UIDs de `users/` e publicar o app no Firebase Hosting, se desejado.
- **Convites/recuperação de senha**: o cadastro de pacientes é feito pela nutricionista; ainda não há fluxo de “esqueci minha senha”.
