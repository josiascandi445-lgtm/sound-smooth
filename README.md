# Sound Smooth — by Bug Shop Apps

Reprodutor de música com letras sincronizadas e dois layouts de referência (Layout 01 "Self Aware" e Layout 02 "Attention").

## Executar

```bash
npm install
npm run dev          # interface (sem pesquisa online de letras/capas)
npm run cf:dev       # build + Cloudflare Pages local, com /api/lookup e /api/cover
```

## Upload de música

Aceita **MP3, M4A, AAC, WAV, FLAC, OGG, OPUS e WEBM** (seleção múltipla ou arrastar e largar).
Cada ficheiro é validado pela extensão/MIME e por `canPlayType`; se o browser não o reproduzir, a app indica qual e porquê.
Título, artista, álbum, capa e letra embutidos são lidos das etiquetas (ID3, atoms MP4, Vorbis).

## Letras e capas

1. Letra embutida no ficheiro (LRC ou sincronizada).
2. Pesquisa em LRCLIB e capa no iTunes Search, via `functions/api/lookup.ts` (sem chaves no frontend).
3. Sem letra online: colar LRC/texto no painel **Letra** e sincronizar manualmente (Enter marca cada linha). Ajuste fino ±0,5 s.

Limitação: a identificação automática usa etiquetas e nome do ficheiro. Reconhecimento por impressão digital de áudio (AcoustID/ACRCloud) exige chave de API e deve ser feito numa nova Cloudflare Function.

## Exportar MP4

Botão **Exportar MP4** na barra superior. Escolhe-se a qualidade (**720p** ou **1080p**), o intervalo (início/fim) e se os controlos entram no vídeo. Sem marca de água em ambos os planos.

| Layout | 720p | 1080p |
|---|---|---|
| Layout 01 | 720×740 | 1080×1110 |
| Layout 02 | 1152×720 | 1728×1080 |

- O vídeo é desenhado em canvas (mesmos dois layouts, a 30 fps) e codificado no próprio aparelho com WebCodecs (H.264 + AAC), sem enviar nada para servidores.
- Requer Chrome, Edge ou Safari recentes, num computador. Noutros browsers o painel avisa que não é suportado.
- Letras não sincronizadas não aparecem no vídeo. Em Safari/Firefox sem `ctx.filter`, o desfoque das letras laterais é omitido.
- O ficheiro é montado em memória: para músicas longas em 1080p, prefira exportar por intervalos.

## Efeitos e fontes da legenda

Na barra superior: **Normal** (preenche sem movimento), **Soft** (a palavra sobe ao ser preenchida) e **Fluid** (preenchimento contínuo que acompanha a voz). No painel **Letra** escolhe-se a fonte da legenda (13 opções). O resto da interface usa a fonte do sistema.

## Fonte

Anton (SIL OFL) em `public/fonts/Anton.ttf`, aplicada como fonte padrão em toda a interface e no vídeo exportado.

## Mini SaaS

O código atual só tem a base em `src/saas/` e `functions/api/me.ts` (plano free, sem contas). A arquitetura aprovada para a evolução está em `docs/SAAS_ARCHITECTURE.md`. Resumo das decisões:

- **Sem IA paga nesta versão.** Transcrição, separação vocal, reconhecimento de canto e impressão digital de áudio ficam adiados; a arquitetura deixa espaço para os acrescentar depois sem reescrever.
- **Sincronização local.** Usa tempos por palavra quando existem; com tempos só por linha, distribui palavras de forma aproximada, assinalada como estimativa, e permite correção manual.
- **Stack:** Cloudflare Pages + Workers, Supabase (Auth, PostgreSQL, Storage), Paddle.
- **Planos:**
  - FREE ($0): reprodutor, layouts, letras por linha e por palavra (quando há tempos), editor básico, export MP4 sem marca de água até 1080p, 3 projetos.
  - VIP (em estudo: $5,99/mês ou $59,99/ano): editor avançado e ajuste por palavra, tipografia e efeitos exclusivos, presets, 30 projetos, layouts premium futuros.
- **Preços como configuração:** os valores vivem na Paddle e são mapeados em `plan_prices`; o código só conhece o plano e o estado da subscrição.
- **Tarifa Paddle abaixo de $10:** por confirmar por escrito (ver §10 do documento de arquitetura).

### Contas e administração

Registo, login, recuperação, área de conta (`#/conta`) e painel de administração (`#/admin`). O player continua a funcionar sem conta. Configuração e segurança: `docs/ACCOUNTS_AND_ADMIN.md`. Migrações: `supabase/migrations/0001` e `0002`.

### Pagamentos (Paddle) e testes

Núcleo de pagamentos implementado (webhook assinado e idempotente, checkout e portal no servidor, permissões calculadas no backend). **Ainda não testado contra a Paddle Sandbox nem contra um Supabase real.** Variáveis, configuração, webhooks e processo de teste: `docs/PADDLE_INTEGRATION.md`. Migração da base de dados: `supabase/migrations/0001_foundation.sql`.

```bash
npm install
npm test             # 70 testes: letras por palavra, permissões, assinatura Paddle e fluxos de subscrição
```

## Deploy (GitHub + Cloudflare Pages)

- Build command: `npm run build` · Output directory: `dist`
- A pasta `functions/` é publicada automaticamente como Cloudflare Functions.

## Estrutura

```
src/lib/        formatos, etiquetas, LRC, paleta, providers
src/usePlayer.ts  reprodutor, fila, análise de áudio
src/components/   layouts, letras, controlos, painéis
src/export/       renderização em canvas e exportação MP4
src/saas/         planos e sessão (base; ver docs/SAAS_ARCHITECTURE.md)
functions/api/    lookup.ts, cover.ts, me.ts
```
