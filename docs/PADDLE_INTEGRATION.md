# Integração Paddle (Merchant of Record) — Sound Smooth

**Estado honesto:** a lógica (assinatura, eventos, permissões) está testada com 50 testes automáticos. **Nada foi testado contra a Paddle Sandbox nem contra um Supabase real**, porque não há credenciais nem rede neste ambiente de desenvolvimento. A integração só deve ser considerada concluída depois de executar o §7 com credenciais reais.

## 1. Como encaixa na arquitetura existente

| Peça | Onde | Responsabilidade |
|---|---|---|
| Paddle.js | `src/saas/paddle.ts` | Abre o checkout com o *client-side token*. Não concede nada. |
| Criar checkout | `functions/api/billing/checkout.ts` | Autentica, escolhe o preço **no servidor**, cria a transação (`custom_data.user_id`). |
| Portal | `functions/api/billing/portal.ts` | Link temporário do Customer Portal (gerir/cancelar/método de pagamento). |
| Config pública | `functions/api/billing/config.ts` | Ambiente, client token e preços para mostrar. Nunca devolve `price_id`. |
| **Webhook** | `functions/api/webhooks/paddle.ts` | Único sítio que concede/retira VIP. |
| Lógica | `shared/paddle.ts`, `shared/entitlements.ts` | Assinatura, idempotência, eventos → estado → plano. Testada. |
| API Paddle | `shared/paddleApi.ts` | Chamadas servidor→Paddle (chave só aqui). |
| Dados | `supabase/migrations/0001_foundation.sql` | `plan_prices`, `paddle_customers`, `subscriptions`, `paddle_events`, `transactions`, RLS. |
| Sessão | `functions/api/me.ts` | Plano efetivo calculado no backend a partir da BD. |

Decisão: mantêm-se as **Pages Functions** (mesmo runtime dos Workers, um só deploy, custo zero); extraem-se para um Worker separado só se for necessário.

## 2. Variáveis de ambiente (Cloudflare Pages → Settings → Variables and Secrets)

| Variável | Tipo | Notas |
|---|---|---|
| `SUPABASE_URL` | texto | URL do projeto |
| `SUPABASE_ANON_KEY` | texto | chave pública anon |
| `SUPABASE_SERVICE_ROLE_KEY` | **segredo** | só backend |
| `PADDLE_ENV` | texto | `sandbox` ou `live` (omitido = sandbox) |
| `PADDLE_API_KEY` | **segredo** | chave de API do servidor (`..._sdbx_...` ou `..._live_...`) |
| `PADDLE_CLIENT_TOKEN` | texto | client-side token do mesmo ambiente |
| `PADDLE_WEBHOOK_SECRET` | **segredo** | segredo do destino de notificações (`pdl_ntfset_...`) |

Os mesmos nomes têm valores diferentes por ambiente do Pages: **Preview = Sandbox**, **Production = Live**. A chave de um ambiente é recusada no outro (`assertKeyMatchesEnv`). Nunca coloque estes valores no repositório, no frontend ou numa conversa.

## 3. Configurar credenciais (feito por si, no painel da Paddle)

1. Criar conta **Sandbox** (sandbox-vendors.paddle.com).
2. Developer Tools → Authentication: criar uma **API key** e um **client-side token**.
3. Guardar ambos como variáveis no Cloudflare (Preview). Não os envie por chat.

## 4. Produtos e preços

1. Catalog → Products: criar o produto "Sound Smooth VIP".
2. Criar dois preços recorrentes: mensal ($5,99) e anual ($59,99). Os valores são configuração: mudar o preço = criar novo preço na Paddle e atualizar `plan_prices`; **o código não muda**.
3. Inserir em `plan_prices` (SQL Editor do Supabase):
```sql
insert into plan_prices (plan_id, interval, environment, paddle_product_id, paddle_price_id, amount, active)
values ('vip','month','sandbox','pro_...','pri_...','5.99', true),
       ('vip','year','sandbox','pro_...','pri_...','59.99', false); -- anual em rascunho: não aparece nem vende
```
O VIP Anual fica **inativo** (rascunho) até ser decidido: só preços com `active = true` aparecem e podem ser comprados. O campo `amount` serve só para mostrar; a cobrança é a do preço na Paddle. Só pode haver um preço ativo por intervalo e ambiente.

## 5. Webhook

1. Developer Tools → Notifications → novo destino, tipo webhook, URL `https://<o-seu-dominio>/api/webhooks/paddle` (Preview: o URL de preview).
2. Subscrever: `transaction.completed`, `transaction.payment_failed`, `subscription.created`, `subscription.updated`, `subscription.canceled`, `subscription.past_due` (recomendado também `subscription.paused`, `subscription.resumed`, `transaction.past_due`).
3. Copiar o segredo do destino para `PADDLE_WEBHOOK_SECRET`.

Garantias implementadas: assinatura HMAC-SHA256 sobre `ts:corpo-bruto` com tolerância de 5 s e comparação em tempo constante; idempotência por `event_id` (tabela `paddle_events`); falha interna → HTTP 500 para a Paddle repetir; eventos fora de ordem ignorados comparando `occurred_at`; preço desconhecido ou utilizador inexistente nunca concedem VIP; estado desconhecido = FREE.

## 6. Regras de acesso

- `active`/`trialing` → VIP (e FREE se o período acabou há mais de 3 dias sem renovação, caso de webhook perdido).
- `past_due` → VIP durante 5 dias (configurável em `plans.limits.pastDueGraceDays`), depois FREE; pagar recupera.
- `paused`/`canceled`/desconhecido → FREE.
- Cancelamento agendado mantém VIP até ao fim do período pago.

## 7. Processo de testes em Sandbox (a executar por si)

Cartão de teste da Paddle (ver documentação de test cards). Para cada ponto, confirmar em `paddle_events` (processed = true) e em `/api/me`:

1. Compra mensal → VIP ativo.
2. Compra anual → VIP ativo, `interval = year`.
3. Ativação automática sem refrescar manualmente além do polling.
4. Renovação (Sandbox permite simular/avançar o ciclo).
5. Cancelamento no portal → mantém VIP até ao fim, depois FREE.
6. Pagamento falhado (cartão de teste que falha) → `past_due` → FREE após a tolerância.
7. Expiração.
8. Regresso ao FREE e nova subscrição.
9. Reenviar um evento pelo painel (idempotência) e testar assinatura inválida (deve dar 401).

## 8. Passagem a produção (só com a sua autorização)

1. Conta Paddle live aprovada (verificação do negócio).
2. Repetir §3–§5 no ambiente Live; inserir os preços com `environment = 'live'`.
3. Definir as variáveis em **Production** com `PADDLE_ENV=live`.
4. Recomendado: projeto Supabase separado para produção.
5. Confirmar por escrito com a Paddle a tarifa para preços abaixo de $10.

## 9. Limitações conhecidas

- O nome do evento `checkout.completed` do Paddle.js e o campo `details.totals.total` não foram verificados na documentação; só afetam o polling e o valor registado.
- Os endpoints de billing não têm limitação de pedidos; recomenda-se uma regra de rate limiting no Cloudflare.
- Falta a interface de conta/planos (etapa 4, com o login). Hoje `src/saas/paddle.ts` está pronto mas sem botões, para não haver botões inativos.
- `functions/_lib/*` e a migração SQL não foram executados contra serviços reais.

## Diagnóstico de erros do checkout e do portal

Quando a Paddle recusa um pedido, o backend deixa de devolver só `checkout_failed`:

- **Resposta ao browser** (`502`): `{"error":"checkout_failed","reason":{"kind","status","code","requestId"}}`. Só códigos, nunca texto livre da Paddle. A interface mostra uma frase em português e o código real.
- **Log do servidor** (Cloudflare → Pages → Functions → Real-time logs): uma linha `paddle_checkout_failed {…}` (ou `paddle_portal_failed`) com `status`, `code`, `kind`, `detail` sanitizado, `requestId`, `fields` (campos recusados), `env` e `priceId`. Chaves, tokens, e-mails e identificadores de utilizador são removidos antes de escrever.

| `kind` | Origem | Exemplos |
|---|---|---|
| `configuration` | configuração da conta ou do servidor | `api_key_env_mismatch`, `api_key_malformed`, `transaction_default_checkout_url_not_set`, `transaction_checkout_url_domain_is_not_approved` |
| `authentication` | 401, chave não aceite | |
| `permission` | 403, chave sem permissões | |
| `not_found` | 404, preço/cliente inexistente nesta conta | |
| `validation` | 400/422, dados recusados | |
| `rate_limit`, `server`, `network` | 429, 5xx, sem resposta | `network_error`, `non_json_response` |

A mensagem "falta o Default payment link" só aparece quando a Paddle devolve esse código. Sandbox e Live usam a mesma lógica (`PADDLE_ENV`); a chave de um ambiente nunca é aceite no outro.

## Associação conta ↔ cliente Paddle (proteções)

- **Checkout** (`functions/api/billing/checkout.ts`): o e-mail é sempre o da conta autenticada (nunca vem do browser). Se a conta não tem
  cliente ligado, procura-se/cria-se o cliente Paddle com esse e-mail e a transação leva `customer_id` + `custom_data.user_id` (servidor).
  Se esse cliente já pertence a outra conta, o checkout é recusado (409 `customer_belongs_to_another_account`).
- **Webhook** (`shared/paddle.ts`, `resolveIdentity`): cruza `custom_data.user_id` (validado), o dono em `paddle_customers` e o dono da subscrição.
  Se discordarem → **conflito**: não grava subscrição, não liga clientes, não prolonga nada; transações ficam registadas sem conta.
  O evento fica `processed=false`, `error='CONFLICT:<código>'` (HTTP 200) e o log `paddle_identity_conflict` traz os identificadores.
  Depois de resolver a causa, reenviar o evento a partir da Paddle (Notifications → Replay) volta a avaliá-lo.
- **Ligação de clientes** (`linkCustomer`): só insere; nunca re-aponta um cliente já ligado a outra conta.

Investigar conflitos (só leitura):

```sql
select event_id, event_type, occurred_at, payload #>> '{data,customer_id}' as customer, payload #>> '{data,subscription_id}' as sub, error
from paddle_events where error like 'CONFLICT:%' order by received_at desc;
```
