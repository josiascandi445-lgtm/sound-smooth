import { useEffect, useState } from 'react';
import { FEATURE_CATALOG } from '../../shared/features';
import { FORMAT_LABEL } from '../lib/audioFormats';
import { getBillingConfig } from '../saas/paddle';
import type { Route } from '../saas/router';
import { NICheck, NIClock, NIUpload } from './NavIcons';
import { SiteFooter } from './SiteFooter';

interface Props {
  onUpload: () => void;
  go: (r: Route) => void;
  authEnabled: boolean;
  signedIn: boolean;
  plan: 'free' | 'vip';
}

const DEMO = ['Cada palavra', 'no seu tempo,', 'em sintonia com a música.'];

/** Página inicial (estado vazio do editor): apresenta o produto e dá acesso imediato ao editor. */
export function Home({ onUpload, go, authEnabled, signedIn, plan }: Props) {
  const [price, setPrice] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void getBillingConfig().then((c) => {
      const m = c.prices?.find((x) => x.interval === 'month');
      const n = Number(m?.amount);
      if (alive && m?.amount && Number.isFinite(n)) {
        try { setPrice(n.toLocaleString('pt-PT', { style: 'currency', currency: m.currency_code ?? 'USD' })); } catch { setPrice(`${m.amount} ${m.currency_code ?? ''}`); }
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const free = FEATURE_CATALOG.filter((f) => f.plan === 'free');
  const vip = FEATURE_CATALOG.filter((f) => f.plan === 'vip');
  const seePlans = () => go(signedIn ? '/conta/plano' : '/entrar');

  return (
    <div className="home">
      <section className="hero-h">
        <div className="hero-tx">
        <p className="eyebrow">Sound Smooth <i>·</i> by BUG Shop Apps</p>
        <h1>Letras que <em>acompanham</em> cada palavra.</h1>
        <p className="lead">Carregue uma música, sincronize a letra palavra a palavra e exporte um vídeo MP4 pronto a publicar. Tudo no navegador, sem instalar nada.</p>
        <div className="hero-cta">
          <button type="button" className="btn primary big" onClick={onUpload}><NIUpload /> Carregar música</button>
          {authEnabled && !signedIn && <button type="button" className="btn big" onClick={() => go('/entrar')}>Entrar ou criar conta</button>}
          {authEnabled && signedIn && <button type="button" className="btn big" onClick={() => go('/conta')}>A minha conta</button>}
        </div>
        <p className="fine">{FORMAT_LABEL} · o áudio nunca sai do seu dispositivo · não precisa de conta</p>
        </div>

        <div className="demo" aria-hidden="true">
          <aside className="float f1"><b>Sincronização por palavra</b><span>Tempos exatos quando o ficheiro os tem; estimados nas restantes.</span></aside>
          <div className="demo-frame">
            <div className="demo-bg" />
            {DEMO.map((l, i) => (<p key={l} className={`demo-l d${i}`}>{l}</p>))}
          </div>
          <aside className="float f2"><b>Exportação MP4</b><span>720p ou 1080p, sem marca de água.</span></aside>
        </div>
      </section>

      <section className="how">
        <h2>Do ficheiro ao vídeo em três passos</h2>
        <ol>
          <li><span>01</span><b>Carregue a música</b><p>Arraste os ficheiros. O título, o artista e a capa são lidos do próprio ficheiro e a letra é procurada automaticamente.</p></li>
          <li><span>02</span><b>Afine a sincronização</b><p>Escolha o layout, o estilo da legenda (Normal, Soft ou Fluid) e a tipografia. Corrija os tempos linha a linha.</p></li>
          <li><span>03</span><b>Exporte ou grave</b><p>Gere o MP4 diretamente no navegador ou use o modo de gravação para capturar o ecrã.</p></li>
        </ol>
      </section>

      <section className="plans-h" id="planos">
        <h2>Planos</h2>
        <p className="lead">Comece grátis. O VIP acrescenta ferramentas para quem cria com frequência.</p>
        <div className="plans-row">
          <article className={`pl ${plan === 'free' ? 'cur' : ''}`}>
            <h3>FREE</h3>
            <p className="pr"><strong>$0</strong></p>
            <ul>{free.map((f) => <li key={f.id}><NICheck />{f.label}</li>)}</ul>
            <button type="button" className="btn wide" onClick={onUpload}>Começar grátis</button>
          </article>
          <article className={`pl feat ${plan === 'vip' ? 'cur' : ''}`}>
            <span className="badge">Recomendado</span>
            <h3>VIP Mensal</h3>
            <p className="pr"><strong>{price ?? '—'}</strong>{price && <span>/mês</span>}</p>
            <ul>
              <li><NICheck />Tudo do plano FREE</li>
              {vip.map((f) => (
                <li key={f.id} className={f.status === 'soon' ? 'soon' : ''}>
                  {f.status === 'available' ? <NICheck /> : <NIClock />}{f.label}{f.status === 'soon' && <em>Em breve</em>}
                </li>
              ))}
            </ul>
            {authEnabled && plan !== 'vip' && <button type="button" className="btn primary wide" onClick={seePlans}>{signedIn ? 'Ver o plano VIP' : 'Entrar para subscrever'}</button>}
            {plan === 'vip' && <p className="mut">É o seu plano atual.</p>}
          </article>
        </div>
        <p className="fine">O VIP renova automaticamente todos os meses até cancelar. <a href="/precos">Ver preços e condições</a></p>
      </section>
      <SiteFooter />
    </div>
  );
}
