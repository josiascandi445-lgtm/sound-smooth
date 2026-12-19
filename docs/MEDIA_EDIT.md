# Efeito Media Edit (VIP)

- **Motor:** `src/lib/mediaEdit.ts` (`buildMediaWords`, `mediaWordAt`, `drawMediaEdit`), em canvas; a pré-visualização (`EffectStage.tsx`, que carrega a capa) e a exportação MP4 (`src/export/renderer.ts`) usam a mesma função.
- **Como funciona:** cartão claro de "secção de comentários" com rebordo rosado, sobre a capa desfocada (versão 24×24 ampliada, sem `ctx.filter`) em tom avermelhado; em cada palavra o cartão dá um pequeno pulo. Cabeçalho: avatar (capa), nome do artista, a palavra atual em letras grandes, "agora · Responder" e o contador real linha/total. Por baixo, comentários-esqueleto genéricos (barras cinzentas).
- **Sem marcas nem pessoas:** não usa logótipo nem nomes/comentários de utilizadores reais ou inventados; o único texto é a letra e o nome do artista (ou título).
- **Fonte:** muda para Montserrat se a fonte for a padrão (Anton).
- **Permissões:** `mediaedit` em `PREMIUM_EFFECTS`; Free fica em Soft.
- **Free:** demonstração local `public/demo/media-edit.{webm,mp4}` + poster e CRIAR NO STUDIO → `#/conta/plano`.
- **Testes:** `tests/mediaEdit.test.ts`.
- **Limitações:** a referência usa comentários reais de outras pessoas e emojis, que não são reproduzidos; a capa é opcional (sem capa o fundo é um degradê vermelho-escuro); exportação sem capa/controlos do player.
