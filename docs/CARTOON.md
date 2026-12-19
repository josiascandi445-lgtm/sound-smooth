# Efeito Cartoon Singing (VIP)

- **Motor:** `src/lib/cartoon.ts` (`buildCartoonScenes`, `mouthOpen`, `mouthShape`, `blinking`, `kick`, `drawCartoon`), em canvas, sem imagens nem serviços externos. Pré-visualização (`EffectStage.tsx`) e exportação MP4 (`src/export/renderer.ts`) usam a mesma função.
- **Segue a música:** (1) tempos de cada palavra da letra: a boca abre e vibra enquanto a palavra é cantada, as mãos saltam no início de cada palavra e a palavra aparece ao lado; (2) energia do áudio (`--energy` na pré-visualização, a energia calculada na exportação): aumenta a abertura da boca, o balanço das mãos e o salto da cabeça.
- **Boneco:** cabeça redonda com traço "a tremer" a 12 imagens/s, olhos (3 variantes por frase, pisca de ~2,7 s em ~2,7 s), boca (3 formas por palavra), duas mãos soltas; a cabeça salta para uma nova posição a cada frase. Texto manuscrito (Patrick Hand; muda para ela se a fonte for a padrão), algumas palavras em maiúsculas maiores. Papel claro com fibras ténues.
- **Permissões:** `cartoon` em `PREMIUM_EFFECTS`; Free fica em Soft.
- **Free:** demonstração local `public/demo/cartoon.{webm,mp4}` + poster e CRIAR NO STUDIO → `#/conta/plano`.
- **Testes:** `tests/cartoon.test.ts`.
- **Limitações:** o boneco é um desenho procedural simples (não há personagens animados à medida); a boca segue as palavras e a energia, não os fonemas; a fonte manuscrita precisa de ligação à internet para carregar (sem ela usa a alternativa do sistema); exportação sem capa nem controlos.
