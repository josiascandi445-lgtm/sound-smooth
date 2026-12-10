# Sound Smooth — caminho para mini SaaS

## Já preparado
- `src/saas/plans.ts`: planos e limites (qualidades de export, duração máxima). Hoje tudo está liberto.
- `src/saas/session.ts` + `functions/api/me.ts`: contrato de sessão `{ user, plan }`. O export já consulta o plano.
- `functions/`: backend em Cloudflare Pages Functions, sem chaves no frontend.

## Próximos passos (por ordem sugerida)
1. **Autenticação** — Clerk, Supabase Auth ou Cloudflare Access. Só `functions/api/me.ts` valida o token.
2. **Base de dados** — Cloudflare D1: utilizadores, plano, projetos (música, layout, letra sincronizada, ajustes).
3. **Armazenamento** — Cloudflare R2 para áudios e capas, se os projetos passarem a ser guardados na nuvem.
4. **Pagamentos** — Stripe Checkout + webhook em `functions/api/stripe-webhook.ts` que atualiza o plano na D1.
5. **Limites** — apertar o plano `free` em `plans.ts` (ex.: 720p, duração máxima, marca de água) e validar no servidor.
6. **Export no servidor (opcional)** — se o export no browser for limitado (aparelhos sem WebCodecs), mover a renderização para um worker/contentor.

## Notas
- Direitos de música e letras: a app trata áudio carregado pelo utilizador; antes de abrir ao público definir termos de uso.
- LRCLIB e iTunes Search são públicos, mas convém respeitar limites e cache (já há `cache-control` nas Functions).
