# Efeito Fundo Inteligente (VIP)

- **Motor:** `src/lib/smartBg.ts` (`buildSmartScenes`, `drawSmartBg`), em canvas; pré-visualização (`EffectStage.tsx`) e exportação MP4 (`src/export/renderer.ts`) usam a mesma função.
- **Como funciona:** painel 16:9 ao centro; cada frase é uma cena com texto centrado, MAIÚSCULAS, sans a negrito (Montserrat 800; muda para ela se a fonte for a padrão). As palavras juntam-se à cena à medida que são cantadas e o texto reorganiza-se.
- **Fundo inteligente:** preto com texto branco nas frases normais; "papel" claro (com ligeira cintilação) com texto preto nos destaques: palavras sozinhas e, no mínimo, uma cena clara de 4 em 4 (frases até 3 palavras). Corte seco. Nas cenas claras com várias palavras desenha-se, por trás, o contorno gigante da palavra mais longa, da esquerda para a direita.
- **Permissões:** `smartbg` em `PREMIUM_EFFECTS`; Free fica em Soft (restrictStyle, presets, preferências do servidor).
- **Free:** demonstração local `public/demo/smart-bg.{webm,mp4}` + poster e botão CRIAR NO STUDIO → `#/conta/plano`.
- **Testes:** `tests/smartBg.test.ts`.
- **Limitações:** a regra do fundo claro é uma aproximação (a referência é editada à mão); a referência tem ilustrações desenhadas à mão que não são reproduzidas, só o contorno da palavra-chave; exportação sem capa nem controlos.
