// Conteúdo das páginas públicas. Baseado exclusivamente no funcionamento real do projeto.
import { FEATURE_CATALOG } from '../shared/features';
import { PADDLE_LINKS, SELLER, SITE, VIP_MONTHLY } from './seller';

export interface Section { h?: string; p?: string[]; ul?: string[]; links?: { href: string; text: string }[] }
export interface PageDef { path: string; nav: string; title: string; description: string; lead: string; sections: Section[]; legal: boolean }

const S = SELLER;
const supportLine = `${S.name}, ${S.country}`;
const has = (v: string): boolean => v.trim().length > 0;
/** Campos opcionais vazios são omitidos; nunca ficam frases vazias ou "()". */
const lcFirst = (v: string): string => (v ? v.charAt(0).toLowerCase() + v.slice(1) : v);

export const freeFeatures = () => FEATURE_CATALOG.filter((f) => f.plan === 'free' && f.status === 'available').map((f) => f.label);
export const vipFeatures = () => FEATURE_CATALOG.filter((f) => f.plan === 'vip' && f.status === 'available').map((f) => f.label);

const terms = (): PageDef => ({
  path: '/termos', nav: 'Termos', legal: true,
  title: 'Termos de Serviço', description: `Termos de Serviço do ${SITE.name}.`,
  lead: `Condições de utilização do ${SITE.name} (${SITE.domain}).`,
  sections: [
    { h: '1. Quem somos', p: [`O ${SITE.name} é um serviço online, disponível em ${SITE.domain}, explorado por ${supportLine}, vendedor individual (“nós”). ${has(S.addressPublic) ? ` Morada: ${S.addressPublic}.` : ''}${has(S.taxId) ? ` Identificação fiscal: ${S.taxId}.` : ''}`, `Contacto: ${S.supportEmail}.`] },
    { h: '2. O serviço', p: [`O ${SITE.name} é um leitor de música com letras sincronizadas. Permite abrir ficheiros de áudio do seu dispositivo, sincronizar e editar letras, personalizar o aspeto da legenda e exportar vídeo MP4 com a letra.`, 'Os ficheiros de áudio e as letras que abre são processados no seu navegador e não são enviados para os nossos servidores. A exportação de vídeo também é feita no seu dispositivo.', 'Para sugerir letras e capas, o serviço pode enviar o título, o artista e outros metadados da música a serviços de terceiros (ver a Política de Privacidade).'] },
    { h: '3. Conta', p: ['Pode usar o editor sem conta. Para guardar preferências na conta e subscrever o plano VIP precisa de criar uma conta com e-mail e palavra-passe, e confirmar o e-mail.', 'É responsável por manter a palavra-passe segura e pela atividade na sua conta. Podemos suspender contas que violem estes termos.'] },
    { h: '4. Planos', p: ['O plano FREE é gratuito. O plano VIP Mensal custa ' + VIP_MONTHLY.perMonth + ' e acrescenta as funcionalidades indicadas na página de Preços. Só descrevemos como disponíveis as funcionalidades que existem.', 'Os preços podem ser alterados. O preço que se aplica à sua compra é o apresentado no checkout antes de pagar.'], links: [{ href: '/precos', text: 'Ver planos e preços' }] },
    { h: '5. Subscrição, pagamentos e cancelamento', p: [
      'Os pagamentos são processados pela Paddle, que atua como vendedor oficial (Merchant of Record) e é responsável pela cobrança, pelas faturas e pelos impostos aplicáveis. Ao pagar, aceita também os termos de compra da Paddle.',
      'A subscrição VIP Mensal renova automaticamente todos os meses, ao mesmo preço, até ser cancelada.',
      'Pode cancelar a qualquer momento em Conta → Plano → Cancelar subscrição, no Customer Portal da Paddle. Depois de cancelar, mantém o VIP até ao fim do período já pago e não há novas cobranças.',
      'O acesso VIP é ativado e retirado automaticamente a partir da confirmação enviada pela Paddle ao serviço.'],
      links: [{ href: PADDLE_LINKS.buyerTerms, text: 'Termos de compra da Paddle' }, { href: '/reembolso', text: 'Política de Reembolso' }] },
    { h: '6. Conteúdo e direitos de autor', p: ['O áudio, as letras e as imagens que carrega continuam a ser seus ou dos respetivos titulares. Não reclamamos propriedade sobre eles.', 'É o único responsável por ter os direitos necessários para usar, sincronizar e exportar esse conteúdo, incluindo a publicação dos vídeos que criar. O serviço não fornece licenças sobre músicas nem letras.'] },
    { h: '7. Utilização aceitável', ul: ['Não usar o serviço para fins ilegais ou para violar direitos de terceiros.', 'Não tentar aceder a contas, dados ou sistemas que não sejam seus, nem comprometer a segurança do serviço.', 'Não contornar os limites do plano nem as verificações de acesso.'] },
    { h: '8. Disponibilidade e alterações', p: ['O serviço é fornecido “como está” e depende de serviços de terceiros (alojamento, autenticação, pagamentos). Pode haver interrupções e podemos alterar ou descontinuar funcionalidades.', 'A exportação de vídeo depende do navegador e do aparelho; algumas qualidades podem não estar disponíveis em certos dispositivos.'] },
    { h: '9. Responsabilidade', p: ['Na medida permitida pela lei aplicável, não respondemos por danos indiretos nem por perdas resultantes do uso do serviço. Nada nestes termos exclui direitos que a lei reconhece aos consumidores e que não podem ser afastados por contrato.'] },
    ...(has(S.governingLaw) ? [{ h: '10. Lei aplicável', p: [S.governingLaw] }] : []),
    { h: has(S.governingLaw) ? '11. Alterações a estes termos' : '10. Alterações a estes termos', p: [`Podemos atualizar estes termos. A data da última atualização é ${S.updated}. O uso continuado após uma alteração significa que a aceita, sem prejuízo dos seus direitos legais.`] },
  ],
});

const privacy = (): PageDef => ({
  path: '/privacidade', nav: 'Privacidade', legal: true,
  title: 'Política de Privacidade', description: `Como o ${SITE.name} trata os seus dados pessoais.`,
  lead: 'Que dados tratamos, para quê, com quem os partilhamos e que direitos tem.',
  sections: [
    { h: '1. Responsável pelo tratamento', p: [`${supportLine}.${has(S.addressPublic) ? ` Morada: ${S.addressPublic}.` : ''} Contacto de privacidade: ${S.privacyEmail}.`] },
    { h: '2. Dados que tratamos', ul: [
      'Conta: e-mail, nome e palavra-passe (guardada de forma protegida pelo serviço de autenticação, nunca em texto simples), estado da conta e data de criação.',
      'Preferências: fonte, estilo da legenda, layout, tipografia e presets guardados na conta.',
      'Subscrição e pagamentos: identificadores de cliente, subscrição e transações da Paddle, estado, datas, valores e moeda. Os dados do cartão e de faturação são recolhidos e tratados pela Paddle; nós não os recebemos.',
      'Registos de funcionamento e segurança: eventos de faturação recebidos da Paddle, registo de ações administrativas (por exemplo suspender uma conta ou conceder um plano), registo de erros e registos operacionais do servidor.',
      'Ficheiros de áudio, letras e imagens que abre no editor: ficam no seu dispositivo e não são enviados para os nossos servidores.',
      'Metadados da música (título, artista, álbum, duração): usados, a seu pedido, para procurar letras e capas (ver ponto 4).'] },
    { h: '3. Para que usamos os dados', ul: ['Criar e gerir a sua conta e a sua sessão.', 'Gerir a subscrição VIP e dar acesso às funcionalidades a que tem direito.', 'Guardar as suas preferências.', 'Suporte, segurança e prevenção de abuso.', 'Cumprir obrigações legais.'] },
    { h: '4. Serviços de terceiros', p: ['Usamos os seguintes serviços. Cada um trata dados segundo as suas próprias políticas:'], ul: [
      'Supabase: autenticação e base de dados (conta, preferências, subscrições).',
      'Cloudflare: alojamento do site e das funções do servidor.',
      'Paddle: pagamentos, faturas e impostos, na qualidade de Merchant of Record. O checkout e o Customer Portal são da Paddle.',
      'LRCLIB e iTunes Search: quando usa a identificação automática, o título, o artista e outros metadados são enviados a estes serviços, através dos nossos servidores, para obter a letra e a capa.',
      'Google Fonts: as fontes do site são carregadas dos servidores da Google, que pode receber o seu endereço IP.'],
      links: [{ href: PADDLE_LINKS.buyerTerms, text: 'Termos e aviso de privacidade da Paddle' }] },
    { h: '5. Armazenamento no navegador', p: ['Usamos o armazenamento local do navegador (localStorage) para manter a sessão, as preferências, o histórico de músicas reproduzidas (só metadados e uma miniatura, no seu dispositivo) e os presets. Não usamos cookies de publicidade nem ferramentas de análise de audiência. Serviços de terceiros, como a Paddle durante o pagamento, podem definir os seus próprios cookies.'] },
    { h: '6. Quanto tempo guardamos e o que acontece se eliminar a conta', p: ['Enquanto a conta existir, mantemos os dados da conta, as preferências, a subscrição e a ligação ao seu cliente na Paddle.', 'Pode eliminar a conta em Conta → Segurança e privacidade → Eliminar conta, confirmando a sua palavra-passe. Também pode pedi-lo através do contacto de privacidade.', 'Se tiver uma subscrição, tem de a cancelar antes (pelo portal da Paddle). A eliminação só fica disponível quando a Paddle der a subscrição como terminada: se o cancelamento estiver agendado, a subscrição continua ativa, com VIP, até ao fim do período já pago, e só depois pode eliminar a conta. A eliminação não cancela a subscrição por si.', 'Quando a conta é eliminada, são removidos:'], ul: [
      'a conta de autenticação e o perfil (e-mail e nome);',
      'as preferências guardadas na conta;',
      'a ligação entre a conta e o seu cliente na Paddle;',
      'os registos da subscrição (estado, períodos e preço);',
      'as concessões de plano feitas pela administração, se existirem.'] },
    { p: ['Depois de a conta ser eliminada, permanecem, sem ligação à conta:'], ul: [
      'os registos de transações (identificador da transação e da subscrição na Paddle, estado, origem, valor, moeda e data);',
      'os eventos de faturação recebidos da Paddle, guardados desde o início apenas com os dados financeiros essenciais (identificadores, estado, valores e datas), sem nome, e-mail, morada nem identificador interno do utilizador; quando a conta é eliminada, deixa também de constar deles o identificador do cliente na Paddle;',
      'uma lista de contas e clientes já eliminados, guardada apenas como códigos irreversíveis, usada para que dados de pagamentos antigos não voltem a ser associados a uma conta;',
      'o registo de ações administrativas: as entradas sobre a conta ficam anonimizadas (sem identificador da conta nem motivo) e fica um registo de que a eliminação ocorreu, com um código irreversível que não contém o e-mail nem o nome;',
      'registos operacionais de funcionamento do servidor, mantidos pelo fornecedor de alojamento segundo a política dele.'] },
    { p: ['Os registos de transações e de faturação não são eliminados automaticamente: são conservados para faturação, contabilidade, prevenção de fraude e segurança, e para cumprir obrigações legais. Pode pedir-nos informação sobre eles através do contacto de privacidade. A Paddle e os restantes fornecedores conservam os seus próprios dados, e as respetivas cópias de segurança, segundo as políticas deles.', 'Os dados guardados apenas no seu dispositivo (histórico, presets e preferências locais) ficam consigo e pode apagá-los quando quiser, limpando os dados do site no navegador.'] },
    { h: '7. Os seus direitos', p: [`Pode pedir o acesso, a retificação ou a eliminação dos seus dados, e opor-se ao tratamento, nos termos da lei aplicável${has(S.governingLaw) ? ` (${S.governingLaw})` : ''}. Escreva para ${S.privacyEmail}; a eliminação da conta pode ser feita por si, em Conta → Segurança e privacidade, ou a seu pedido por esse contacto. Pode também apresentar queixa à autoridade de proteção de dados competente.`] },
    { h: '8. Segurança', p: ['As ligações usam HTTPS. O acesso às tabelas com dados de pagamento e subscrição só é possível através do nosso servidor, e as autorizações são validadas no servidor. Nenhum sistema é totalmente seguro.'] },
    { h: '9. Menores', p: ['O serviço destina-se a maiores de 18 anos. Não recolhemos intencionalmente dados de menores de 18 anos; se tomarmos conhecimento de que uma conta pertence a um menor, podemos suspendê-la e eliminar os dados.'] },
    { h: '10. Alterações', p: [`Podemos atualizar esta política. Última atualização: ${S.updated}.`] },
  ],
});

const refund = (): PageDef => ({
  path: '/reembolso', nav: 'Reembolso', legal: true,
  title: 'Política de Reembolso', description: `Reembolsos das subscrições do ${SITE.name}.`,
  lead: 'Como pedir um reembolso da subscrição VIP.',
  sections: [
    { h: 'Quem processa os pagamentos', p: [`Os pagamentos do ${SITE.name} são processados pela Paddle, que atua como vendedor oficial (Merchant of Record). Por isso, os reembolsos seguem os termos de compra e a política de reembolsos da Paddle, que se aplicam à sua compra.`], links: [{ href: PADDLE_LINKS.buyerTerms, text: 'Termos de compra da Paddle' }, { href: PADDLE_LINKS.buyerRefunds, text: 'Reembolsos para compradores (Paddle)' }] },
    { h: 'Como pedir um reembolso', ul: ['Use os dados e a ligação de apoio que constam do recibo ou da fatura enviados pela Paddle depois do pagamento.', `Ou contacte-nos em ${S.supportEmail}, indicando o e-mail da conta e a data da compra. Responderemos ${lcFirst(S.supportHours)}.`] },
    { h: 'Cancelamento não é reembolso', p: ['Cancelar a subscrição (Conta → Plano → Cancelar subscrição) impede cobranças futuras e mantém o VIP até ao fim do período já pago. Não devolve, por si só, o valor já cobrado.'] },
    { h: 'Direitos dos consumidores', p: ['Esta página não afasta nem limita os direitos que a lei reconhece aos consumidores e que não podem ser excluídos por contrato, incluindo os que resultem dos termos da Paddle.'] },
    ...(S.extraRefundPolicy ? [{ h: 'Política adicional', p: [S.extraRefundPolicy] }] : []),
  ],
});

const contact = (): PageDef => ({
  path: '/contacto', nav: 'Contacto', legal: false,
  title: 'Contacto', description: `Contacto e dados do vendedor do ${SITE.name}.`,
  lead: 'Suporte, privacidade, faturação e dados do vendedor.',
  sections: [
    { h: 'Suporte', p: [`E-mail: ${S.supportEmail}`, `Prazo de resposta: ${S.supportHours}`, 'Indique o e-mail da sua conta e descreva o problema. Nunca nos envie palavras-passe nem dados de cartão.'] },
    { h: 'Privacidade', p: [`Pedidos sobre os seus dados pessoais: ${S.privacyEmail}`] },
    { h: 'Pagamentos e faturação', p: ['Faturas, impostos e métodos de pagamento são geridos pela Paddle. Para gerir ou cancelar a subscrição use Conta → Plano → Gerir subscrição. Para pedir um reembolso consulte a Política de Reembolso.'], links: [{ href: '/reembolso', text: 'Política de Reembolso' }] },
    { h: 'Dados do vendedor', ul: [`Nome: ${S.name}`, `País: ${S.country}`, ...(has(S.addressPublic) ? [`Morada: ${S.addressPublic}`] : []), ...(has(S.taxId) ? [`Identificação fiscal: ${S.taxId}`] : []), `Website: ${SITE.url}`] },
  ],
});

export const pricingPage = (): PageDef => ({
  path: '/precos', nav: 'Preços', legal: false,
  title: 'Preços', description: `Planos e preços do ${SITE.name}: FREE gratuito e VIP Mensal por ${VIP_MONTHLY.perMonth}.`,
  lead: 'Comece grátis. O VIP acrescenta ferramentas para quem cria com frequência.',
  sections: [],
});

/** Construído a cada chamada, para refletir os dados atuais de SELLER. */
export const buildPages = (): PageDef[] => [pricingPage(), terms(), privacy(), refund(), contact()];
export const PAGES: PageDef[] = buildPages();
