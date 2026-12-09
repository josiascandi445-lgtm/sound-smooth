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

## Deploy (GitHub + Cloudflare Pages)

- Build command: `npm run build` · Output directory: `dist`
- A pasta `functions/` é publicada automaticamente como Cloudflare Functions.

## Estrutura

```
src/lib/        formatos, etiquetas, LRC, paleta, providers
src/usePlayer.ts  reprodutor, fila, análise de áudio
src/components/   layouts, letras, controlos, painéis
functions/api/    lookup.ts, cover.ts
```
