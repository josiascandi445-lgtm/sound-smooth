# Contas, base de dados e administração

**Estado honesto:** a lógica (regras de plano, permissões, guarda de admin, suspensão, auditoria) tem testes automáticos (70 no total). **Nada foi executado contra um Supabase real nem contra a Paddle**: o ecrã de login, o envio de emails e as migrações SQL só ficam validados quando fizer a configuração abaixo e testar.

## Como funciona

- **Sem conta** o player funciona como antes (FREE). Conta só é necessária para a área de conta e para subscrever.
- **Autenticação:** o browser fala com o Supabase Auth (REST) usando só a chave `anon`. A sessão fica em `localStorage` e renova-se sozinha. O acesso a dados e planos é decidido **no backend** (`functions/api`), que valida o token no Supabase em cada pedido.
- **Plano:** `/api/me` devolve o plano calculado no servidor: subscrição Paddle válida (via webhook) ou concessão manual ativa; conta suspensa = FREE.
- **Admin:** todas as rotas `/api/admin/*` passam por `requireAdmin` (`functions/_lib/admin.ts`): valida o token, lê o papel em `admin_roles` e recusa tudo o resto. O botão "Admin" no ecrã é só conveniência: sem papel na base de dados, o backend devolve 403.
- **VIP Anual:** rascunho. O checkout só vende um intervalo se existir um preço **ativo** em `plan_prices`; a página só mostra o mensal. Para ativar no futuro basta `update plan_prices set active = true where interval = 'year' and environment = '...'` (sem código).

## Ficheiros

| Ficheiro | Função |
|---|---|
| `supabase/migrations/0002_accounts_admin.sql` | nome e estado no perfil, preferências, concessões manuais, auditoria |
| `shared/accounts.ts` | validação, permissões, plano final, estatísticas (puro, testado) |
| `functions/_lib/account.ts`, `admin.ts` | conta autenticada e guarda de admin |
| `functions/api/auth/config.ts` | URL e chave anon públicas |
| `functions/api/account/*` | histórico de pagamentos, preferências |
| `functions/api/admin/*` | sessão, estatísticas, utilizadores, detalhe/ações, atividade |
| `src/saas/auth.ts`, `router.ts`, `session.ts` | cliente de auth, rotas por hash, sessão |
| `src/components/AuthView.tsx`, `AccountView.tsx`, `AdminView.tsx` | ecrãs |

## Configuração a fazer por si (nunca envie chaves pela conversa)

### 1. Supabase (plano Free)
1. Criar um projeto em supabase.com.
2. **SQL Editor:** executar `0001_foundation.sql` e depois `0002_accounts_admin.sql`.
3. **Authentication → Providers → Email:** ativar "Confirm email". Palavra-passe mínima: 8.
4. **Authentication → URL Configuration:** *Site URL* = o seu domínio (ex.: `https://sound-smooth.pages.dev`); em *Redirect URLs* adicionar o mesmo domínio (com `/`) e os URLs de preview que usar.
5. **Emails:** o serviço de email por defeito do Supabase tem um limite muito baixo de envios por hora e serve só para testes. Para produção configure um SMTP próprio (Authentication → SMTP). Opcional: traduzir os modelos de email (Authentication → Email Templates).
6. **Chaves e URL.** *Project URL*: Project Settings → **Data API** (campo "API URL", forma `https://<ref>.supabase.co`), ou o botão **Connect** no topo. Chaves: Project Settings → **API Keys**. No painel novo, a chave **Publishable** (`sb_publishable_…`) é a pública e substitui a `anon`; a **Secret** (`sb_secret_…`) substitui a `service_role`. O código aceita estas chaves novas e também as antigas (JWT).

### 2. Cloudflare Pages (Settings → Variables and Secrets)
| Variável | Tipo |
|---|---|
| `SUPABASE_URL` | texto |
| `SUPABASE_ANON_KEY` | texto |
| `SUPABASE_SERVICE_ROLE_KEY` | **segredo** |
| `ADMIN_BOOTSTRAP_EMAIL` | **segredo** (o seu email; ver abaixo) |
| variáveis Paddle | ver `PADDLE_INTEGRATION.md` |

Depois de alterar variáveis é preciso um novo deploy.

### 3. Primeiro administrador
Opção A (recomendada): defina `ADMIN_BOOTSTRAP_EMAIL` com o seu email, registe-se com esse email, confirme-o, entre e abra `#/admin`. O primeiro acesso cria o papel `admin` **só se ainda não existir nenhum admin** e o email estiver confirmado. Depois pode remover a variável.

Opção B (manual, no SQL Editor):
```sql
insert into public.admin_roles (user_id, role)
select id, 'admin' from auth.users where email = 'o-seu@email.com';
```
Não existe registo público de administradores; o frontend não consegue atribuir papéis.

### 4. Preços Paddle
O mensal fica `active = true`. O anual, se for criado, deve ficar **inativo** (rascunho):
```sql
insert into plan_prices (plan_id, interval, environment, paddle_product_id, paddle_price_id, amount, active)
values ('vip','month','sandbox','pro_...','pri_...','5.99', true),
       ('vip','year','sandbox','pro_...','pri_...','59.99', false);
```

## Segurança — o que está garantido por desenho
- A `service_role` só existe em variáveis do Cloudflare e é usada apenas nas Functions.
- RLS ligada em todas as tabelas; o cliente só lê o que é seu (perfil, subscrições, transações, preferências).
- Suspensão: estado no perfil **e** bloqueio no Supabase Auth (impede novo login e renovação de sessão); conta suspensa = FREE e sem checkout.
- Operações administrativas: motivo obrigatório; a auditoria é gravada **antes** da ação (se falhar, a ação não acontece); um admin não se suspende nem altera outros admins por este painel.
- A resposta ao registo/recuperação é igual para emails existentes e inexistentes.

## Limitações conhecidas
- As estatísticas leem até 10 000 linhas por consulta (suficiente nesta fase; depois passar a agregação em SQL).
- Receitas = soma dos pagamentos guardados pelos webhooks (valor bruto); o campo do total da transação ainda não foi confirmado na documentação da Paddle.
- Não há limitação de pedidos (rate limiting) nos endpoints; configure uma regra no Cloudflare.
- Mudança de email, eliminação de conta e autenticação em dois passos não estão implementados.
- Os projetos guardados (limites 3/30) ainda não existem; por isso não são anunciados na área de conta.

## Interface (redesign) e diagnóstico

- **Navegação**: barra lateral no desktop (Editor, Conteúdos, Conta, Administração só para admins); no telemóvel, barra inferior (Editor, Músicas, Letra, Estilo, Conta) com painéis em folha (bottom sheet) e mini-player. O editor fica sempre montado, por isso a música continua a tocar ao navegar.
- **Conta** (`#/conta`, `/plano`, `/pagamentos`, `/definicoes`): estados *a carregar*, *pronto*, *degradado* (`/api/me` devolveu `degraded:'db_error'`), *erro de comunicação* (com «Tentar novamente»), *sessão expirada* e *perfil incompleto* (pede o nome via `PATCH /api/account/profile`).
- **Planos**: só mostra o VIP Mensal; o VIP Anual continua inativo. Funcionalidades ainda inexistentes aparecem como «Em breve» (`shared/features.ts`).
- **Diagnóstico**: `GET /api/status` devolve apenas booleanos (variáveis presentes, Auth acessível, tabelas legíveis, `migrationsApplied`). Nunca devolve valores de segredos. Se o perfil aparecer vazio, abra este endpoint: o mais provável é faltarem as migrações `0001` e `0002` ou a chave `sb_secret_…` estar a ser enviada em `Authorization` por uma versão antiga.
- **Testes**: `npm test` (80 testes de backend/lógica) e, localmente, um harness Playwright com `/api` simulado (desktop 1440, tablet 820, telemóvel 390): sem scroll horizontal, navegação, estados da conta, gating do admin, folha do telemóvel.

## Sessão: como é decidido que a sessão terminou (correção do "sessão expirada" após login)

Causa encontrada na análise do código: `/api/me` tratava **qualquer** falha do Supabase Auth (5xx, 429, rede, chave de API do servidor recusada) como "token inválido" e devolvia 401, e o frontend terminava a sessão de imediato. Agora:

| Situação no servidor | `/api/me` | Frontend |
|---|---|---|
| Supabase recusa o token (JWT inválido/expirado) | 401 `session_expired` + `reason` | tenta renovar com o refresh token; só se este for recusado termina a sessão |
| Token acabado de emitir e mesmo assim recusado | 401 | **mantém** a sessão e mostra erro com código (problema de servidor, não de sessão) |
| Auth indisponível, 429, 5xx, chave de API do servidor recusada | 503 `auth_unavailable` + `reason` | mantém a sessão, mostra erro com «Tentar novamente» |
| Email por confirmar | 403 `email_not_confirmed` | erro explícito |

O refresh token só termina a sessão local se o Supabase o recusar de facto (400/401/403); 429, 5xx e falhas de rede mantêm a sessão e repetem a tentativa. O estado de autenticação é explícito: `checking` → `authenticated` | `anonymous` | `recovering`.

Se o problema persistir na sua instalação, o ecrã da conta mostra o código técnico (`token_recusado:…`, `server_api_key_rejected`, `auth_http_5xx`…), sem segredos. `server_api_key_rejected` significa que `SUPABASE_ANON_KEY` no Cloudflare não corresponde ao projeto.

## Novidades de interface

- Página inicial editorial (estado vazio do editor), histórico local de músicas (só metadados + miniatura, no navegador), navegação inferior flutuante no telemóvel.
- **Vista cinema (VIP)**: carrossel animado na lista de Músicas, permissão `premiumCarousel` validada pelo backend (`/api/me` → `entitlements.features`). No FREE aparece bloqueada e leva ao plano.

## Causa do `auth_unreachable` (corrigida)

`functions/_lib/supabase.ts` guardava o `fetch` num campo da classe e chamava `this.fetchFn(...)`. No Cloudflare Workers, chamar `fetch` com outro `this` lança `TypeError: Illegal invocation`; o `catch` convertia isso em `auth_unreachable`. Os testes antigos não apanhavam o problema porque o `fetch` simulado não verificava o `this`. Agora o `fetch` é envolvido numa função solta e `tests/workersFetch.test.ts` reproduz a regra do Workers (o teste falha com o código antigo). O código técnico passa a incluir o tipo do erro (`auth_unreachable:TypeError`), nunca valores de configuração.

## Exportação MP4: compatibilidade

- Antes de exportar, o painel sonda o aparelho (`src/export/codecs.ts`, `VideoEncoder.isConfigSupported`) para cada qualidade. Uma qualidade não suportada fica desativada com a explicação, e a seleção passa para a melhor suportada. Não se promete 1080p sem o aparelho o suportar.
- Ordem de tentativa: H.264 (hardware e software, vários perfis) → VP9 dentro do MP4 (codificador por software, presente na maioria dos Chrome/Android). Se for usado VP9 ou áudio Opus, o utilizador é avisado das limitações de compatibilidade.
- O vídeo é sempre gerado localmente (WebCodecs); nada é enviado para servidores. O `MediaRecorder` não é usado: grava em tempo real, sem controlo de resolução/bitrate, e o WebCodecs dá resultados mais fiáveis.

## Funcionalidades VIP de estilo (tipografia, efeitos, layouts, presets)

Todas dependem de permissões do backend (`shared/entitlements.ts`): `typographyAdvanced`, `effectsPremium`, `premiumLayouts`, `presets`.

| Funcionalidade | O que existe | Onde |
|---|---|---|
| Tipografia avançada | tamanho 70–140 %, espaçamento −0,02…0,12 em, altura da linha 100–180 %, maiúsculas | `shared/style.ts` (`Typo`), CSS `--ty-*`, `renderer.ts` |
| Efeitos exclusivos | Onda, Pulso, Revelar, Edit Letter, Edit Star, Fundo Inteligente, Movimento Inteligente, Media Edit e Cartoon Singing (além de Normal/Soft/Fluid) | `wordFx()` em `shared/style.ts`, usada pelo CSS (variáveis por palavra) e pelo canvas |
| Layouts premium | 03 vertical 9:16 (720×1280 / 1080×1920) e 04 "Palco" 16:9 | `Layouts.tsx`, `styles.css`, `renderer.ts`, `format.ts` |
| Presets | 4 incluídos + até 12 próprios (nome ≤ 30), guardados no browser e na conta | `Panels.tsx` (`PresetsPanel`), `shared/style.ts` |

**Valores por omissão** = comportamento anterior (tipografia 100 % / 0 / 120 % / sem maiúsculas; efeito Soft; Layout 01).

**Autoridade no backend.** `GET/PUT /api/account/preferences` carrega a conta real (`loadAccount`) e aplica `prefsForRead`/`prefsForWrite`:
- quem não tem a permissão não grava layouts 03/04, efeitos premium, tipografia nem presets (os já guardados mantêm-se, para o caso de voltar a subscrever) e não os recebe na leitura;
- na interface, `restrictStyle()` faz os valores não permitidos caírem para o comportamento base e os botões bloqueados levam a `/conta/plano`.
- Limitação: a renderização e a exportação MP4 são locais, por isso o bloqueio na interface é uma restrição de utilização e não uma proteção criptográfica; o que o servidor garante é o que fica guardado na conta.

**Paridade player ↔ vídeo.** O mesmo `wordFx()` alimenta o DOM e o canvas; `tests/style.test.ts` cobre os limites, os efeitos, os presets e as regras de leitura/escrita; as capturas lado a lado (DOM/canvas) foram verificadas no Chromium.

**Não testado:** exportação MP4 real dos layouts 03/04 num aparelho (o canvas foi desenhado e verificado, a codificação WebCodecs não); build real (`npm run build`).

## Páginas públicas para a verificação da Paddle

URLs reais (sem login): `/precos`, `/termos`, `/privacidade`, `/reembolso`, `/contacto`.

- **Geração:** `scripts/build-pages.mjs` (chamado por `npm run build`) lê `content/*.ts` e escreve `public/{precos,termos,privacidade,reembolso,contacto}.html`. São HTML estático, sem JavaScript nem recursos de terceiros; o Cloudflare Pages serve `precos.html` em `/precos`. Os ficheiros gerados estão no `.gitignore`.
- **Dados a preencher:** só em `content/seller.ts` (nome, morada, NIF, e-mails, prazo de resposta, lei aplicável, prazos de conservação e idade mínima estão em `content/pages.ts` como `[[PREENCHER: …]]`). Enquanto existirem, as páginas mostram o aviso "Rascunho para revisão" e os campos a amarelo.
- **Preço:** `VIP_MONTHLY` em `content/seller.ts` tem de coincidir com `plan_prices` e a Paddle. As listas de funcionalidades vêm de `shared/features.ts`, por isso nunca anunciam o que não existe.
- **Na app:** rodapé no fim da página inicial (`SiteFooter`) e aviso `CheckoutNotice` antes do botão "Passar a VIP". A lógica de checkout não foi alterada.
- **Testes:** `tests/publicPages.test.ts`.

## Eliminação de conta (autosserviço)

Conta → Segurança e privacidade → Eliminar conta (`#/conta/seguranca`).

**Migrações obrigatórias, por ordem:** `0003_account_deletion.sql` e `0004_erasure_guard.sql` (SQL Editor do Supabase; ambas repetíveis). Aplicar a 0004 **antes** de publicar o código que a usa. Testadas em PostgreSQL 16 com um esquema `auth` simulado (`supabase/tests/run.sh`, base descartável local), **nunca** num Supabase real: experimentar primeiro num projeto de teste. A 0004 inclui um `UPDATE` final que reduz os payloads antigos de `paddle_events` (irreversível; comentar se não se quiser).

**Endpoints:** `GET /api/account/deletion` (só leitura: `{canDelete, blockers[], subscriptions[]}`) e `POST /api/account/delete {password, confirm:"ELIMINAR"}`.

**Fluxo (nada destrutivo antes de todas as validações)**
1. Sessão válida; conta suspensa e último administrador não podem.
2. Cobrança verificada na **Paddle**: só `canceled` liberta; `active/trialing/past_due/paused` ou desconhecido bloqueiam; cancelamento agendado bloqueia até ao fim do período pago (mantém VIP); Paddle inacessível/chave em falta/registo por cancelar noutro ambiente = bloqueia. O cancelamento é sempre do utilizador (Customer Portal).
3. Reautenticação: palavra-passe + escrever ELIMINAR.
4. `prepare_user_erasure(p_user, p_customer_ids)`: valida de novo na base de dados e regista a intenção com os ids de clientes Paddle descobertos. **Não altera dados.**
5. Supabase Auth Admin API apaga o utilizador. Dentro da MESMA transação, o trigger `profiles_before_delete` (0004): recusa se houver subscrição por cancelar, grava as tombstones (hashes), retira o id do cliente dos eventos, anonimiza a auditoria sobre a conta, limpa o `error_log` e regista `account.erased` (só hash). A cascata remove perfil, preferências, subscrições, ligação Paddle, concessões; `transactions` ficam com `user_id` nulo.

**Atomicidade:** o passo 5 é o único ponto de commit. Se falhar, ou se o trigger abortar (ex.: subscrição criada entretanto), nada foi alterado e o pedido é repetível. Não se verificou se a eliminação interna do GoTrue é transacional; a cascata e o trigger são uma única instrução SQL. A mesma limpeza corre se um utilizador for apagado à mão no painel do Supabase. Um utilizador apagado ali com subscrição por cancelar é recusado: pôr primeiro `status='canceled'` na linha de `subscriptions` (só em Sandbox/teste).

**Webhooks (`record_paddle_event`)**
- O payload completo nunca é guardado: um trigger reduz qualquer escrita a uma lista de permissões financeira, e um evento `erased` nunca recupera o id do cliente (monótono).
- Idempotência por `event_id` (`on conflict do nothing`); repetições e atrasos nunca reescrevem o payload.
- Sujeito eliminado: `subscription.*` e o resto são "ignored" com 200; `transaction.*` guarda-se sem utilizador.
- **Era:** as tombstones nunca se removem. Para um cliente eliminado, um evento é de sujeito eliminado se a entidade (`data.created_at`) foi criada antes da eliminação; só entidades criadas depois (nova compra, nova conta) podem associar-se. Sem `created_at` exige-se prova (`custom_data.user_id` de conta existente) e evento posterior à eliminação. O id de uma conta eliminada nunca volta a ser conta.
- **Sem migração 0004 (ou base em baixo): 503 e nada é gravado**; a Paddle repete. Não existe caminho alternativo que guarde o payload completo. Atenção: enquanto a migração não for aplicada, os pagamentos não sincronizam.
- Locks consultivos por sujeito serializam webhook e eliminação (testado com sessões concorrentes).

**O que permanece:** `transactions` (sem ligação), `paddle_events` reduzidos e sem id de cliente, `audit_log` anonimizado + `account.erased`, `erased_subjects` (hashes, sem prazo de eliminação), registos do alojamento. O cliente e as faturas na Paddle (Merchant of Record) seguem a política da Paddle.

**Para testar em Sandbox:** (a) conta FREE descartável → eliminar; (b) conta com subscrição ativa → bloqueia e abre o portal; (c) cancelar no portal → continua bloqueada com a data; (d) com a subscrição `canceled` → elimina; (e) `select * from erased_subjects; select event_id, erased, payload from paddle_events order by occurred_at desc limit 10; select * from audit_log order by id desc limit 5;` (f) nova conta com o mesmo e-mail e nova compra deve sincronizar.
