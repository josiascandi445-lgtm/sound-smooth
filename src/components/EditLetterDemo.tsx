import { useEffect, useRef } from 'react';
import { IconClose } from './Icons';

/**
 * Demonstração do Edit Letter para o plano FREE: vídeo curto local (gerado pelo próprio motor do Sound Smooth com uma letra de exemplo),
 * sem serviços externos. Só carrega quando o painel abre. "Criar no Studio" segue para o fluxo VIP já existente.
 */
export function EditLetterDemo({ onClose, onCreate }: { onClose: () => void; onCreate: () => void }) {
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
          <h2 id="eld-t">Edit Letter <i className="vipb">VIP</i></h2>
          <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}><IconClose /></button>
        </header>
        <div className="eld-media">
          <video autoPlay muted loop playsInline preload="auto" poster="/demo/edit-letter-poster.jpg" aria-label="Demonstração do efeito Edit Letter">
            <source src="/demo/edit-letter.webm" type="video/webm" />
            <source src="/demo/edit-letter.mp4" type="video/mp4" />
          </video>
        </div>
        <p>Palavras gigantes que entram no instante em que são cantadas, linhas escritas letra a letra e fundos que alternam ao ritmo da música. Exemplo com uma letra de demonstração.</p>
        <p>O Edit Letter aplica-se às suas músicas, pré-visualiza-se no Studio e exporta-se em MP4 com o plano VIP.</p>
        <div className="acts">
          <button type="button" className="btn primary" onClick={onCreate}>CRIAR NO STUDIO</button>
          <button type="button" className="btn" onClick={onClose}>Agora não</button>
        </div>
      </div>
    </>
  );
}
