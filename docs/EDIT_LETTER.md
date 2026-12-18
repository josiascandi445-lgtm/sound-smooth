# Edit Letter (efeito VIP)

Tipografia cinética a ecrã inteiro, a partir da referência "1- Edit letter".

- **Modelo e desenho:** `src/lib/editLetter.ts` (determinístico: mesmo instante → mesma imagem). Usado pela pré-visualização
  (`src/components/EditLetterStage.tsx`) e pela exportação (`src/export/renderer.ts`), por isso o MP4 é igual ao que se vê.
- **Cenas:** linhas com ≤ 3 palavras → cada palavra gigante (maiúsculas, altura ≈ 50 % do quadro) no instante em que é cantada;
  linhas maiores → texto escrito palavra a palavra, centrado, com letras que se "editam" (deslocamento, letra vizinha sobreposta, cursor).
  Fundos bordô `#600600` / creme `#FDE0AB` alternam a cada cena (corte seco). Usa a fonte, tamanho, espaçamento e maiúsculas do Studio.
- **VIP:** é um efeito premium (`PREMIUM_EFFECTS`) → mesma permissão `effectsPremium` dos outros. `restrictStyle` devolve Soft a quem é FREE
  (pré-visualização e exportação) e as preferências do servidor (`prefsForRead/Write`) não o guardam nem devolvem para FREE.
- **FREE:** clicar em Edit Letter abre `EditLetterDemo` (vídeo local `public/demo/edit-letter.webm|mp4`, gerado com o próprio motor e uma
  letra de exemplo; só carrega quando o painel abre). "CRIAR NO STUDIO" → `/conta/plano` (checkout Paddle existente), com mensagem de contexto.
- **Exportação:** o Edit Letter exporta só a composição (sem capa nem controlos) em todos os layouts/qualidades.
