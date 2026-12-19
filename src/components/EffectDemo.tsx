import { useEffect, useRef } from 'react';
import { IconClose } from './Icons';

/**
 * Demonstração do Edit Letter para o plano FREE: vídeo curto local (gerado pelo próprio motor do Sound Smooth com uma letra de exemplo),
 * sem serviços externos. Só carrega quando o painel abre. "Criar no Studio" segue para o fluxo VIP já existente.
 */
export type DemoFx = 'editletter' | 'editstar' | 'smartbg' | 'smartmove' | 'mediaedit' | 'cartoon';
const DEMOS: Record<DemoFx, { name: string; file: string; portrait: boolean; text: string }> = {
  editletter: {
    name: 'Edit Letter', file: 'edit-letter', portrait: false,
    text: 'Palavras gigantes que entram no instante em que são cantadas, linhas escritas letra a letra e fundos que alternam ao ritmo da música. Exemplo com uma letra de demonstração.',
  },
  cartoon: {
    name: 'Cartoon Singing', file: 'cartoon', portrait: true,
    text: 'Um boneco desenhado à mão canta a letra: a boca abre ao ritmo das palavras e da música, os olhos piscam, as mãos saltam e a cabeça muda de sítio a cada frase. Exemplo com uma letra de demonstração.',
  },
  mediaedit: {
    name: 'Media Edit', file: 'media-edit', portrait: true,
    text: 'A letra aparece palavra a palavra como um comentário num cartão claro, por cima da capa desfocada, com um pequeno pulo a cada palavra. Exemplo com uma letra de demonstração.',
  },
  smartmove: {
    name: 'Movimento Inteligente', file: 'smart-move', portrait: true,
    text: 'Palavras que voam, rodam e assentam na frase com rasto de movimento, sobre cenários que mudam por secções: noite, laranja e céu. Exemplo com uma letra de demonstração.',
  },
  smartbg: {
    name: 'Fundo Inteligente', file: 'smart-bg', portrait: true,
    text: 'O fundo alterna entre preto e papel claro nos momentos de destaque da letra, com as palavras a juntarem-se à frase e o contorno da palavra-chave a desenhar-se por trás. Exemplo com uma letra de demonstração.',
  },
  editstar: {
    name: 'Edit Star', file: 'edit-star', portrait: true,
    text: 'Frases que se empilham palavra a palavra, com uma onda suave, sobre um painel que nasce de uma estrela. Exemplo com uma letra de demonstração.',
  },
};

export function EffectDemo({ fx, onClose, onCreate }: { fx: DemoFx; onClose: () => void; onCreate: () => void }) {
  const d = DEMOS[fx];
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('button.primary')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <>
      <button type="button" className="eld-scrim" aria-label="Fechar demonstração" onClick={onClose} />
      <div className="eld" ref={box} role="dialog" aria-modal="true" aria-labelledby="eld-t">
        <header>
          <h2 id="eld-t">{d.name} <i className="vipb">VIP</i></h2>
          <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
        </header>
        <div className={`eld-media ${d.portrait ? 'portrait' : ''}`}>
          <video autoPlay muted loop playsInline preload="auto" poster={`/demo/${d.file}-poster.jpg`} aria-label={`Demonstração do efeito ${d.name}`} key={fx}>
            <source src={`/demo/${d.file}.webm`} type="video/webm" />
            <source src={`/demo/${d.file}.mp4`} type="video/mp4" />
          </video>
        </div>
        <p>{d.text}</p>
        <p>O {d.name} aplica-se às suas músicas, pré-visualiza-se no Studio e exporta-se em MP4 com o plano VIP.</p>
        <div className="acts">
          <button type="button" className="btn primary" onClick={onCreate}>CRIAR NO STUDIO</button>
          <button type="button" className="btn" onClick={onClose}>Agora não</button>
        </div>
      </div>
    </>
  );
}
