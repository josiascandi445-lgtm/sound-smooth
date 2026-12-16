/**
 * DADOS DO VENDEDOR — o único ficheiro a preencher antes de submeter o site à Paddle.
 * Tudo o que estiver como [[PREENCHER: …]] aparece destacado nas páginas e o site mostra o aviso "rascunho".
 * Os dados têm de coincidir com os da verificação do vendedor na Paddle.
 * Quando estiverem todos preenchidos, o aviso desaparece sozinho (e LEGAL_STATUS pode passar a 'final').
 */
export const SELLER = {
  /** Nome completo do vendedor individual, igual ao da verificação Paddle. */
  name: 'Josias Gaspar Bravo Candi',
  country: 'Angola',
  address: 'Luanda-  benfica',
  /**
   * Morada que aparece nas páginas públicas. Vazio = não mostrar nenhuma morada.
   * `address` (a morada real) NUNCA é publicada; serve só de registo interno.
   * Alternativas: 'Luanda, Angola' (cidade e país), uma caixa postal ou uma morada de correspondência.
   */
  addressPublic: '',
  taxId: '',
  supportEmail: 'soundsmooth07@gmail.com',
  privacyEmail: 'soundsmooth07@gmail.com',
  supportHours: 'Até 3 dias úteis',
  governingLaw: 'República de Angola',
  /** Política de reembolso própria, além da Paddle e da lei. Deixar vazio se não existir. */
  extraRefundPolicy: '',
  /** Data da última atualização dos textos (AAAA-MM-DD). */
  updated: '2026-12-14',
};

export const SITE = {
  name: 'Sound Smooth',
  domain: 'sound-smooth.pages.dev',
  url: 'https://sound-smooth.pages.dev',
  brand: 'BUG Shop Apps',
};

/** 'draft' enquanto houver placeholders; só passe a 'final' depois de rever os textos com um advogado. */
export const LEGAL_STATUS: 'draft' | 'final' = 'draft';

/** Preço mostrado nas páginas estáticas. Tem de coincidir com o preço ativo em public.plan_prices e na Paddle. */
export const VIP_MONTHLY = { amount: '5,99', currency: 'USD', label: '5,99 USD', perMonth: '5,99 USD/mês' };

export const PADDLE_LINKS = {
  buyerTerms: 'https://www.paddle.com/legal/buyer-terms',
  buyerRefunds: 'https://paddle.com/help/manage/your-customers/buyers-refunds',
};

export const PLACEHOLDER = /\[\[PREENCHER:[^\]]*\]\]/g;
