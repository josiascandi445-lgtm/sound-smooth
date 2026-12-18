# Efeito Edit Star (VIP)

- **Motor:** `src/lib/editStar.ts` (`buildStarScenes`, `drawEditStar`), desenhado em canvas; a pré-visualização (`src/components/EffectStage.tsx`) e a exportação MP4 (`src/export/renderer.ts`) usam a mesma função.
- **Cenas:** cada frase é uma cena (frases com mais de 6 palavras dividem-se). Alternam painel vermelho-escuro `#3B0500` (estrela branca) e painel preto (estrela vermelha `#BE0E00`). O painel vermelho cresce a partir do centro em forma de estrela/círculo (alternadas). As palavras empilham-se de cima para baixo com fade, subida suave e onda leve; no fim da frase desvanecem.
- **Fonte:** serifa a negrito; ao escolher o efeito com a fonte padrão (Anton) muda para Playfair Display (a fonte pode ser alterada).
- **Permissões:** `editstar` está em `PREMIUM_EFFECTS` (`shared/style.ts`). `restrictStyle`, `presetAllowed` e as preferências do servidor impedem Free de o usar, mesmo com localStorage manipulado.
- **Free:** modal com demonstração local (`public/demo/edit-star.{webm,mp4}` + poster, gerada com o próprio motor, sem serviços externos) e botão CRIAR NO STUDIO → `#/conta/plano` (checkout Paddle existente).
- **Testes:** `tests/editStar.test.ts`; harness de browser descrito em `docs/EDIT_LETTER.md`.
- **Limitações:** palavra de destaque vermelha é uma regra (última palavra de cenas pretas com ≥4 palavras); a exportação omite capa e controlos para este efeito.
