# Sound Smooth SaaS — Arquitetura (v2, sem IA paga)

Estado: **proposta, nada implementado**. Preços pesquisados em 10/12/2026; confirmar nas páginas oficiais antes de contratar.

## 1. O que mudou face à v1
- **Adiado (fora desta versão):** transcrição por IA, separação vocal, reconhecimento de canto, impressão digital de áudio, análise vocal avançada e qualquer fornecedor de IA pago.
- **Removido da arquitetura inicial:** tabelas `ai_jobs`, `transcription_cache`, `global_budget`, quotas de minutos de IA, bucket de áudio temporário, adaptador de transcrição, cotação `/api/ai/quote`.
- **Planos:** diferenciação passa a ser por **ferramentas de edição e criatividade** e por projetos, não por IA.
- **Preços:** FREE $0, VIP mensal $5,99, VIP anual $59,99, definidos como **configuração de produto**.
- **Exportação:** sem marca de água e sem limite de plano, até 1080p, para todos.

## 2. Decisões mantidas
- Cloudflare Pages (frontend), Cloudflare Workers (backend), Supabase (Auth, PostgreSQL, Storage), Paddle (pagamentos).
- O backend é a autoridade sobre o plano. O frontend nunca concede acesso.
- Reprodução, sincronização e exportação são locais: o áudio não sai do aparelho.
- Login não é necessário para usar o reprodutor; é pedido para descarregar o MP4. Como o export é local e sem limites de plano, é um filtro de produto, não uma barreira de segurança.

## 3. Planos

| | FREE ($0) | VIP ($5,99/mês ou $59,99/ano) |
|---|---|---|
| Reprodução, upload multi-formato, 2 layouts, gradiente inteligente | sim | sim |
| Pesquisa automática de letras e leitura de etiquetas | sim | sim |
| Sincronização por linha | sim | sim |
| Sincronização por palavra quando há tempos disponíveis | sim | sim |
| Editor manual básico (marcar linhas, ajuste global) | sim | sim |
| Exportação MP4 local, sem marca de água, até 1080p | sim | sim |
| Projetos guardados | 3 | 30 (apagados recuperáveis 30 dias) |
| Editor avançado de sincronização | não | sim |
| Ajuste individual do início e fim de cada palavra | **em aberto** (ver §13) | sim |
| Tipografia avançada, efeitos e animações exclusivos | não | sim |
| Presets personalizados | não | sim |
| Layouts premium futuros | não | sim |

Todos os limites e funcionalidades vivem na tabela `plans` (JSON) e em `user_limit_overrides`. O frontend só reflete o que `/api/me` devolve.

## 4. Sincronização local, sem fingir precisão

Cada linha e cada palavra carrega a **origem e a qualidade** do seu tempo, e a interface mostra-a.

| Qualidade | Origem | Como se apresenta |
|---|---|---|
| `exact` | Tempos por palavra existentes no ficheiro ou na fonte ("enhanced LRC", `<mm:ss.xx>`) | Usados tal como estão. |
| `line` | Só tempo de início por linha (o caso mais comum, incluindo LRCLIB) | Linha exata; palavras **estimadas**. |
| `estimated` | Palavras distribuídas dentro da linha | Etiqueta "tempos estimados" e convite a corrigir. |
| `manual` | Marcadas ou ajustadas pelo utilizador | Prioridade máxima. |

**Realidade a assumir:** a maioria das letras sincronizadas disponíveis só tem tempo por linha. Sem IA, a sincronização por palavra será na maioria dos casos uma **estimativa corrigível**, não medição.

**Distribuição aproximada (sem IA):**
- A janela de cada linha vai do seu início ao início da seguinte, limitada por uma duração máxima plausível quando há pausa longa.
- Dentro da janela, o peso de cada palavra vem de uma estimativa de **sílabas** (regras simples por língua), não do número de letras, e as pausas de pontuação ganham folga.
- Opcional, mais tarde: **refinamento por análise local do áudio** (envelope de energia e deteção de ataques, tudo no browser, sem API). Ajuda a encontrar onde a voz acaba, mas é heurístico e será sempre apresentado como estimativa.

**Edição manual:**
- Básica (FREE): marcar o início de cada linha e deslocamento global.
- Avançada (VIP): ajuste individual de início e fim de cada palavra, em linha do tempo, com pré-escuta; marcar palavras a tocar no ritmo.
- O preenchimento passa a seguir início e fim reais de cada palavra, com a frente suave e o efeito de onda, e o mesmo código alimenta a pré-visualização e o vídeo exportado.

**Mudanças necessárias no código atual:** o analisador de LRC descarta hoje as marcas por palavra; passa a lê-las. Os tipos de letra passam a admitir `words[]` com `start`, `end` e `quality`.

**Preparado para o futuro:** a obtenção de tempos fica atrás de uma interface local `SyncSource` (ficheiro, LRCLIB, estimador, manual). Uma fonte de IA no futuro seria mais uma implementação, sem mudar o resto.

## 5. Arquitetura e responsabilidades

```
Browser (React) ──supabase-js──► Supabase Auth (identidade, Google OAuth, reset)
     │                     └──► Postgres + RLS (leituras do próprio utilizador)
     │
     └──Bearer JWT──► Worker "api" ──► Postgres (service role): entitlements, billing, projetos
                          ├──► Paddle API + webhooks
                          ├──► LRCLIB / iTunes (já existentes)
                          └──► Cron: reconciliação Paddle, limpeza de projetos apagados
```

| Componente | Responsável por | Não faz |
|---|---|---|
| Cloudflare Pages | Servir o frontend | Lógica de negócio |
| Worker `api` | Verificar JWT, entitlements, Paddle, procura de letras, cron, segredos | Guardar dados fora do Postgres |
| Supabase Auth | Contas, sessões, Google, recuperação | Billing, limites |
| Supabase Postgres | Fonte única de verdade | Chamar APIs externas |
| Supabase Storage | Apenas fotografias de perfil (opcional) | Guardar música |

Notas:
- As Functions atuais (`lookup`, `cover`, `me`) passam para o Worker `api`: um só backend.
- A Cloudflare recomenda Workers para novos projetos; o Pages existente continua válido.
- A `anon key` do Supabase é pública (protegida por RLS). `service_role`, chave Paddle e segredo do webhook existem só como segredos do Worker.
- O Worker valida o JWT e nunca confia em claims de plano enviados pelo cliente.

## 6. Tabelas (PostgreSQL)

Todas com RLS. O utilizador só **lê** as suas linhas em `subscriptions` e `transactions`; não escreve nelas.

| Tabela | Campos principais | Notas |
|---|---|---|
| `profiles` | `id` (= auth.users.id), `display_name`, `avatar_url`, `locale`, `created_at`, `deleted_at` | Email em `auth.users`. |
| `plans` | `id` ('free','vip'), `name`, `limits` jsonb, `features` jsonb, `is_active` | Ex.: `max_projects`, `word_editor`, `typography_advanced`, `effects_premium`, `presets`, `premium_layouts`, `past_due_grace_days`, `deleted_retention_days`. **Sem preços.** |
| `plan_prices` | `id`, `plan_id`, `interval` ('month'\|'year'), `environment` ('sandbox'\|'live'), `paddle_price_id`, `is_active`, `sort_order` | Liga produto a preço Paddle. Ver §8. |
| `user_limit_overrides` | `user_id`, `limits` jsonb, `reason`, `expires_at` | Ofertas e suporte. |
| `customers` | `user_id`, `paddle_customer_id` (único), `email` | |
| `subscriptions` | `id`, `user_id`, `paddle_subscription_id` (único), `plan_id`, `plan_price_id`, `status`, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `canceled_at`, `paddle_updated_at` | `status`: active, trialing, past_due, paused, canceled. |
| `paddle_events` | `event_id` (PK), `event_type`, `occurred_at`, `payload` jsonb, `processed_at`, `error` | Idempotência e auditoria. |
| `transactions` | `paddle_transaction_id`, `user_id`, `subscription_id`, `status`, `amount`, `currency`, `invoice_url`, `created_at` | Histórico (registo do que a Paddle cobrou). |
| `projects` | `id`, `user_id`, `name`, `track_title`, `track_artist`, `audio_hash`, `layout`, `settings` jsonb, `lyrics` jsonb, `lyrics_source`, `deleted_at`, `created_at`, `updated_at` | **Sem áudio.** `audio_hash` reassocia o ficheiro ao reabrir. Limite por trigger. |
| `style_presets` | `id`, `user_id`, `name`, `settings` jsonb, `created_at` | Presets e favoritos (VIP). |
| `user_settings` | `user_id`, `preferences` jsonb | Configurações pessoais. |
| `admin_roles`, `audit_log`, `error_log` | papéis, auditoria, erros | Base do futuro painel. |
| `usage_events` | `id`, `user_id`, `kind`, `created_at`, `meta` | **Histórico de utilização** (exportações, projetos criados); sem quotas. |

Função SQL `get_entitlements(user_id)`: junta `plans` + `user_limit_overrides` segundo o estado da subscrição. É a única decisão de acesso; Worker e triggers usam-na.

**Quando houver IA no futuro:** acrescentar `ai_jobs`, `ai_usage` (reserva/confirmação), cache e orçamento global, mais um bucket temporário. Nada do que existe precisa de ser reescrito.

## 7. Autenticação
1. **Registo:** email e palavra-passe com **confirmação de email obrigatória**.
2. **Login:** palavra-passe ou Google OAuth (callback do Supabase registado na consola Google; domínios na lista de redirecionamentos).
3. **Contas duplicadas:** o Supabase liga identidades com o mesmo email **verificado**; a confirmação obrigatória impede que alguém registe o email de outra pessoa e fique ligado à conta Google dela.
4. **Recuperação:** `resetPasswordForEmail` → página `/reset-password` → `updateUser`.
5. **Sessão:** JWT curto + refresh token (supabase-js); cada pedido ao Worker leva `Authorization: Bearer`. Logout com `signOut`.
6. **Eliminar conta:** apaga projetos, presets e definições.
7. **Email em produção:** SMTP próprio (o de teste do Supabase não serve produção).

## 8. Preços como configuração (Paddle)

**Princípio:** o valor em dinheiro vive **na Paddle**; o código só conhece `plan_id` e `status`.

- O catálogo (produto VIP e os preços mensal e anual) cria-se no painel da Paddle. Cada preço tem um `paddle_price_id`.
- A tabela `plan_prices` mapeia esse ID para `plan_id` e `interval`. É o único sítio onde um preço "existe" para a aplicação.
- A página de planos pede `GET /api/billing/prices` ao Worker, que consulta a Paddle (pré-visualização de preços) e guarda em cache curta. Os montantes, a moeda local e os impostos vêm de lá. **Nenhum número de preço no frontend nem no código.**
- O checkout usa o `paddle_price_id` escolhido; o webhook resolve `price_id → plan_prices → plan_id`. Mensal e anual dão o mesmo acesso VIP.
- **Mudar um preço:** criar o novo preço na Paddle → inserir linha em `plan_prices` → desativar a antiga (`is_active=false`). Quem já subscreve mantém o preço antigo até migração deliberada. Nenhuma lógica muda.
- Sandbox e produção têm IDs diferentes: a coluna `environment` e uma variável do Worker escolhem o conjunto.
- Texto de poupança do anual ("2 meses grátis") é calculado dos preços devolvidos pela Paddle, não escrito à mão.

## 9. Fluxo de pagamentos
1. Utilizador autenticado escolhe mensal ou anual → `POST /api/billing/checkout`.
2. O Worker cria a transação **no servidor** com `custom_data.user_id` e o `paddle_price_id` ativo. O cliente abre o checkout com esse ID e não consegue alterar preço nem utilizador.
3. A Paddle chama `POST /api/webhooks/paddle`. O Worker **verifica a assinatura**, grava em `paddle_events` (idempotente por `event_id`) e atualiza `subscriptions` e `transactions`. Eventos: `subscription.created/activated/updated/canceled/past_due/paused/resumed`, `transaction.completed/payment_failed`.
4. Depois do checkout, o frontend consulta `/api/me` até o plano mudar. O retorno do checkout nunca concede acesso.
5. **Gerir e cancelar:** portal de cliente da Paddle. Cancelar mantém VIP até `current_period_end`.
6. **Acesso:** VIP se `active`/`trialing`, ou `past_due` dentro de `past_due_grace_days`; caso contrário FREE.
7. **Downgrade:** projetos acima de 3 ficam só de leitura até o utilizador escolher quais manter; nada é apagado. Presets e estilos VIP ficam guardados mas inativos.
8. **Reconciliação:** cron diário compara com a Paddle para recuperar webhooks perdidos.
9. Sandbox primeiro. Produção só depois de testar todos os estados e a Paddle aprovar domínio e páginas legais.

## 10. Tarifas da Paddle abaixo de $10 (verificado)

- A página oficial de preços indica **5% + $0,50 por transação** no plano "pay-as-you-go" e **não define condições nem escalões para valores baixos**.
- Na mesma página, o FAQ diz que quem vende produtos de **valor inferior a $10 pode contactar a Paddle para preços à medida**. O plano "custom" menciona "high-volume, low-value transactions". **Não há tabela pública para esse caso.**
- Uma página comparativa da própria Paddle chegou a mencionar "10% em transações abaixo de $10", mas isso **não aparece na página de preços** e não consegui confirmá-lo; não o uso como facto.
- Conclusão: **para o plano mensal de $5,99 (abaixo de $10) a tarifa real é desconhecida até a Paddle confirmar por escrito.** O anual de $59,99 está claramente acima do limiar. Outras condições a ter em conta: $20 por chargeback (não devolvido mesmo se ganhar), pagamento mensal só com saldo acima de $100 (configurável), margem de conversão de moeda até 1,5% em pagamentos noutra moeda e $15 por transferência internacional (wire). Pagamentos ACH (EUA) e SEPA não têm taxa da Paddle.
- **Ação recomendada:** antes de fixar o preço mensal, pedir à Paddle (via vendas) a tarifa escrita para $5,99/mês e confirmar que o negócio é aprovado. Posso redigir esse email.

## 11. Custos recalculados (sem IA)

**Receita líquida por subscritor, por cenário de tarifa:**

| Cenário | Taxa Paddle | Líquido | % retido |
|---|---|---|---|
| Mensal $5,99, tarifa padrão 5% + $0,50 | $0,80 | **$5,19** | 86,7% |
| Mensal $5,99, hipótese "10%" (não confirmada) | $0,60 | $5,39 | 90% |
| Anual $59,99, tarifa padrão | $3,50 | **$56,49** (≈ $4,71/mês) | 94,2% |

O anual custa ao cliente $59,99 contra $71,88 em 12 mensais (16,5% de desconto, quase 2 meses grátis) e rende à Paddle uma fatia menor, mas entra o dinheiro adiantado e há menos cancelamentos.

**Custos variáveis por utilizador:** praticamente nulos. Sem IA, não há custo por minuto; pesquisa de letras e capas usa serviços públicos e a exportação corre no aparelho.

**Custos fixos estimados (a confirmar nas páginas oficiais; não os pesquisei nesta ronda):**

| Item | Lançamento (testes) | Produção recomendada |
|---|---|---|
| Cloudflare Pages + Workers | $0 (escalões gratuitos) | $0 a ~$5 |
| Supabase | $0 (plano gratuito: sem backups e pode pausar projetos inativos) | ~$25 (Pro) |
| Email transacional | $0 (escalão gratuito) | $0 a ~$20 |
| Domínio | ~$1/mês | ~$1/mês |
| **Total** | **~$1/mês** | **~$26 a ~$50/mês** |

**Ponto de equilíbrio** (custos fixos de ~$30): cerca de **6 VIP mensais** ($30 ÷ $5,19) ou **7 VIP anuais** ($30 ÷ $4,71 por mês). A partir daí cada subscritor novo é quase todo margem. Nota de tesouraria: a Paddle só paga com saldo acima de $100, por isso os primeiros recebimentos demoram.

**Riscos de custo restantes:** chargebacks ($20 cada), abuso dos serviços públicos de letras (cache e limites já previstos nas Functions) e o preço do plano pago do Supabase. Sem IA, o risco de custo descontrolado desaparece.

## 12. Privacidade
- Áudio nunca sai do aparelho nesta versão: reprodução, sincronização, edição e exportação são locais.
- Projetos guardam apenas definições, letra e tempos. Eliminar projetos e conta fica ao alcance do utilizador.
- Quando houver IA no futuro, será com consentimento explícito e áudio temporário; hoje não se aplica.

## 13. Etapas de implementação (para aprovação)

1. **Fundação:** projeto Supabase, migrações (§6), Worker `api` (migrar lookup, cover, me), validação de JWT, `/api/me` real, planos e funcionalidades lidos da base de dados.
2. **Sincronização local por palavra** (independente de contas; pode arrancar já): leitura de LRC com tempos por palavra, tipos com qualidade e origem, estimador por sílabas, efeito de onda, editor básico, mesmo desenho no vídeo exportado.
3. **Exportação:** passar de 720/1280 para 720/1080 (lado menor) sem marca de água; manter o pedido de login ao descarregar.
4. **Contas:** registo com confirmação, login, Google, recuperação, logout, página de conta.
5. **Projetos e limites:** guardar, abrir, apagar e recuperar; trigger de 3/30; histórico de utilização; área do utilizador.
6. **Paddle em sandbox:** catálogo mensal e anual, `plan_prices`, preços vindos da Paddle, checkout no servidor, webhooks, portal, estados e reconciliação.
7. **Extras VIP:** editor avançado por palavra, tipografia avançada, efeitos exclusivos, presets, estrutura para layouts premium.
8. **Produção:** domínio, páginas legais, SMTP, tarifa Paddle confirmada, Paddle live, monitorização.

## 14. Decisões e tarefas em aberto
- **Edição individual de palavras:** no seu texto, a secção 4 sugere que o utilizador deve poder ajustar início e fim de cada palavra, mas a lista de planos coloca isso no VIP. Proposta: FREE edita por linha e vê palavras estimadas; **VIP** ajusta palavra a palavra.
- **Resolução:** o código atual oferece 720 e 1280; a nova regra é "até 1080p". Proponho trocar 1280 por 1080 (Layout 01: 1080×1110; Layout 02: 1728×1080).
- **Tarifa abaixo de $10:** confirmar por escrito com a Paddle antes de fixar $5,99.
- **Criar (sem me enviar chaves):** projeto Supabase, credenciais Google OAuth, conta Paddle em sandbox, conta Cloudflare, domínio, serviço de email.

## Fontes
- Paddle, preços e FAQ: https://www.paddle.com/pricing
- Paddle, pagamentos e taxas de payout: https://www.paddle.com/help/manage/get-paid/is-there-a-fee-taken-for-payouts
- Resumo de tarifas, chargebacks e payout mínimo: https://checkoutpage.com/blog/paddle-pricing
- Paddle, como funciona para SaaS e webhooks: https://developer.paddle.com/get-started/how-paddle-works/saas
- Cloudflare, Pages e Workers: https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/
