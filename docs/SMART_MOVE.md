# Efeito Movimento Inteligente (VIP)

- **Motor:** `src/lib/smartMove.ts` (`buildMoveScenes`, `wordPose`, `placeWords`, `drawSmartMove`), em canvas; pré-visualização (`EffectStage.tsx`) e exportação MP4 (`src/export/renderer.ts`) usam a mesma função. Ocupa o quadro inteiro.
- **Como funciona:** cada frase é uma cena (mais de 6 palavras dividem-se). Cada palavra entra a voar de uma direção própria (determinística), com rotação, escala e rasto de movimento, assenta na frase (tamanhos e ligeiros ângulos variados; a palavra mais longa, se ≥5 letras e a frase tiver ≥3 palavras, é maior) e sai a voar no fim.
- **Cenários:** mudam de 3 em 3 cenas: noite com estrelas (texto branco), laranja com poeira (texto preto), céu claro com nuvens (texto azul). Riscos de velocidade radiais acompanham as entradas/saídas. Montserrat 800 (muda para ela se a fonte for a padrão).
- **Permissões:** `smartmove` em `PREMIUM_EFFECTS`; Free fica em Soft (restrictStyle, presets, preferências do servidor).
- **Free:** demonstração local `public/demo/smart-move.{webm,mp4}` + poster e CRIAR NO STUDIO → `#/conta/plano`.
- **Testes:** `tests/smartMove.test.ts`.
- **Limitações:** a referência tem efeitos 3D e desfoque real que aqui são aproximados por rasto de cópias; a escolha dos cenários é por secções fixas, não por significado; exportação sem capa nem controlos.
