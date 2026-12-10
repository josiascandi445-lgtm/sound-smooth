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

Botão **Exportar MP4** na barra superior. Escolhe-se a qualidade (**720p** ou **1280p**, medida no lado menor do vídeo), o intervalo (início/fim) e se os controlos entram no vídeo.

| Layout | 720p | 1280p |
|---|---|---|
| Layout 01 | 720×740 | 1280×1316 |
| Layout 02 | 1152×720 | 2048×1280 |

- O vídeo é desenhado em canvas (mesmos dois layouts, a 30 fps) e codificado no próprio aparelho com WebCodecs (H.264 + AAC), sem enviar nada para servidores.
- Requer Chrome, Edge ou Safari recentes, num computador. Noutros browsers o painel avisa que não é suportado.
- Letras não sincronizadas não aparecem no vídeo. Em Safari/Firefox sem `ctx.filter`, o desfoque das letras laterais é omitido.
- O ficheiro é montado em memória: para músicas longas em 1280p, prefira exportar por intervalos.

## Fonte

Anton (SIL OFL) em `public/fonts/Anton.ttf`, aplicada como fonte padrão em toda a interface e no vídeo exportado.

## Mini SaaS

Preparação em `src/saas/` e `functions/api/me.ts` (planos, sessão, limites). Ver `docs/SAAS_ROADMAP.md`.

## Deploy (GitHub + Cloudflare Pages)

- Build command: `npm run build` · Output directory: `dist`
- A pasta `functions/` é publicada automaticamente como Cloudflare Functions.

## Estrutura

```
src/lib/        formatos, etiquetas, LRC, paleta, providers
src/usePlayer.ts  reprodutor, fila, análise de áudio
src/components/   layouts, letras, controlos, painéis
src/export/       renderização em canvas e exportação MP4
src/saas/         planos e sessão (base para mini SaaS)
functions/api/    lookup.ts, cover.ts, me.ts
```
