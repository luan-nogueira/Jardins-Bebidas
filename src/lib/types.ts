/**
 * Modelo de domínio da Jardins Bebidas.
 *
 * A loja vende de dois jeitos:
 *  - BALCAO: o cliente paga e leva na hora. Baixa o estoque na hora.
 *  - COMANDA: venda a prazo. A comanda fica aberta (o cliente vai pegando),
 *    e o estoque só baixa quando a comanda é finalizada. O que não foi pago
 *    na finalização vira conta a receber, com vencimento.
 */

export type FormaPagamento = "DINHEIRO" | "PIX" | "CREDITO" | "DEBITO";

export interface Categoria {
  id: string;
  nome: string;
  ordem: number;
}

export interface Produto {
  id: string;
  nome: string;
  categoria: string;
  /** Quantas unidades vêm em uma caixa. Corona = 24, Coca lata = 12, Suco = 6. */
  unPorCaixa: number;
  /** Preço de venda por unidade, em reais — a "Tabela 1", usada por padrão. */
  precoUn: number;
  /** Preço pra levar embora (ex.: litrão R$ 8 na retirada, R$ 15 no local). Sem ele, vale precoUn. */
  precoRetirada?: number;
  /** Preço alternativo (Tabela 2) — opcional, pra escolher ao montar o pedido. */
  precoTabela2?: number;
  /** Preço alternativo (Tabela 3) — opcional, pra escolher ao montar o pedido. */
  precoTabela3?: number;
  /** Preço do maço/pacote fechado (cigarro). Sem ele, vale precoUn × unPorCaixa. */
  precoPacote?: number;
  /** Preço promocional: enquanto vale, a venda usa ele no lugar do preço normal. */
  precoPromo?: number;
  /** Último dia da promoção (YYYY-MM-DD, inclusive). Sem data, vale até tirar. */
  promoAte?: string;
  /** Preço de custo por unidade, em reais. Usado pra margem. */
  precoCusto: number;
  estoqueUn: number;
  estoqueMinimo: number;
  /**
   * Porção, dose, couvert, taxa de entrega… — vende, mas não tem estoque
   * pra contar: a venda não baixa nada e o produto fica fora do Estoque.
   */
  semEstoque?: boolean;
  /** Taxa de entrega, arrumação…: o valor é digitado na hora de lançar. */
  precoVariavel?: boolean;
  /** Código de barras (EAN) — o leitor no caixa digita ele + Enter. */
  codigoBarras?: string;
  /** Código interno do sistema antigo (LC Sistemas). */
  codigo?: string;
  ativo: boolean;
  /** Aparece na tabela de preços pública enviada aos clientes. */
  visivelCatalogo: boolean;
  imagemUrl?: string;
  imagemCenario?: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Cliente {
  id: string;
  nome: string;
  tipo: "PF" | "PJ";
  documento?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  /** Ponto de referência do endereço (entrega). */
  referencia?: string;
  cidade?: string;
  obs?: string;
  /** Crédito pra consumir na loja (devolução sem dinheiro de volta), em R$. */
  credito?: number;
  ativo: boolean;
  criadoEm: string;
}

export interface Fornecedor {
  id: string;
  nome: string;
  documento?: string;
  telefone?: string;
  email?: string;
  obs?: string;
  ativo: boolean;
  criadoEm: string;
}

export type VendaTipo = "BALCAO" | "COMANDA";
export type VendaStatus = "ABERTA" | "FINALIZADA" | "CANCELADA";

export interface VendaItem {
  produtoId: string;
  /** Snapshot: renomear o produto não muda a venda antiga. */
  nome: string;
  categoria: string;
  qtd: number;
  /** Preço travado no momento da venda. */
  precoUn: number;
  /** Item vendido no preço de retirada. */
  retirada?: boolean;
  /** Custo no momento da venda (pro lucro). */
  custoUn: number;
  /** Item vendido em pacote (maço de cigarro): quantas unidades do estoque cada um leva. */
  fator?: number;
}

/** Cada vez que um item entra ou sai da comanda: quando, quem e quanto. */
export interface LancamentoComanda {
  em: string;
  por: string;
  produtoId: string;
  nome: string;
  /** Positivo = lançou; negativo = tirou. */
  qtd: number;
  fator?: number;
}

export interface VendaPagamento {
  id: string;
  forma: FormaPagamento;
  valor: number;
  /** Data/hora ISO do recebimento. */
  data: string;
  obs?: string;
  /** Caixa (computador) que recebeu. Sem isso, vale o caixa aberto naquela hora. */
  caixaId?: string;
}

export interface Venda {
  id: string;
  numero: number;
  /** Caixa (computador) onde a venda foi finalizada. */
  caixaId?: string;
  tipo: VendaTipo;
  status: VendaStatus;
  /** Obrigatório na comanda; opcional no balcão (consumidor final). */
  clienteId?: string;
  clienteNome?: string;
  itens: VendaItem[];
  desconto: number;
  /** Acréscimo (R$) somado ao total, ex.: taxa da maquininha. */
  acrescimo?: number;
  pagamentos: VendaPagamento[];
  /** Histórico de itens da comanda (quem lançou o quê e quando). */
  lancamentos?: LancamentoComanda[];
  /** Entrada importada da planilha de fechamento: quanto o sistema antigo marcou de venda no dia. */
  vendaSistema?: number;
  /** Comanda finalizada sem pagar tudo: até quando o cliente tem pra pagar. */
  vencimento?: string;
  obs?: string;
  operador?: string;
  /** Comanda externa: os produtos novos entram no preço de retirada. */
  retirada?: boolean;
  /** Parte paga com o crédito do cliente (não é dinheiro entrando: já entrou na venda devolvida). */
  creditoUsado?: number;
  /** Devoluções feitas depois (outro dia): a venda fica como estava, isto é só o registro. */
  devolucoes?: Devolucao[];
  /** Mesa (comanda de restaurante, lançada pelo garçom). Com mesa, o cliente é opcional. */
  mesa?: string;
  /** Nome de quem abriu a mesa no celular do garçom. */
  garcom?: string;
  abertaEm: string;
  /** Quando a venda conta nos relatórios e baixa o estoque. */
  finalizadaEm?: string;
  canceladaEm?: string;
  atualizadoEm: string;
}

/** Para onde foi o valor devolvido: uma forma (dinheiro de volta) ou crédito na loja. */
export type DestinoDevolucao = FormaPagamento | "CREDITO_LOJA";

/**
 * Devolução de itens de uma venda já fechada, registrada no dia em que
 * acontece: os itens voltam ao estoque hoje e o valor sai hoje (gasto
 * "Devolução a cliente") ou vira crédito do cliente.
 */
export interface Devolucao {
  id: string;
  em: string;
  por: string;
  itens: VendaItem[];
  valor: number;
  destino: DestinoDevolucao;
  clienteId?: string;
  clienteNome?: string;
  /** Gasto criado (dinheiro/Pix/cartão de volta). */
  gastoId?: string;
}

/* ---------------------------------------------------------------------------
   Pedido de cozinha — cada "Enviar pra cozinha" do garçom vira um pedido.
   Os itens também entram na comanda (é ela que cobra e baixa o estoque);
   o pedido é só o que a cozinha/bar precisa preparar e o andamento disso.
   --------------------------------------------------------------------------- */

/** Pra onde o pedido vai: cozinha (padrão) ou churrasqueira. */
export type SetorPedido = "COZINHA" | "CHURRASQUEIRA";
export const ROTULO_SETOR: Record<SetorPedido, string> = { COZINHA: "Cozinha", CHURRASQUEIRA: "Churrasqueira" };

export type PedidoStatus = "NOVO" | "PREPARANDO" | "PRONTO" | "ENTREGUE" | "CANCELADO";

export interface PedidoItem {
  produtoId: string;
  nome: string;
  categoria: string;
  qtd: number;
  /** "sem gelo", "bem passado"… */
  obs?: string;
  /** Cigarro vendido em maço: cada 1 da qtd = esse tanto de unidades (igual a VendaItem.fator). */
  fator?: number;
  cancelado?: boolean;
  motivoCancelamento?: string;
  canceladoEm?: string;
  canceladoPor?: string;
}

export interface Pedido {
  id: string;
  /** A comanda (venda) de onde o pedido saiu. */
  vendaId: string;
  comandaNumero: number;
  /** 1º, 2º, 3º pedido da mesma comanda. */
  sequencia: number;
  mesa?: string;
  clienteNome?: string;
  garcom?: string;
  itens: PedidoItem[];
  obs?: string;
  /** Sem setor = cozinha (pedidos antigos). */
  setor?: SetorPedido;
  status: PedidoStatus;
  criadoEm: string;
  atualizadoEm: string;
  preparoEm?: string;
  prontoEm?: string;
  entregueEm?: string;
  canceladoEm?: string;
  motivoCancelamento?: string;
  canceladoPor?: string;
  /** Quando o cupom saiu na impressora da cozinha (evita imprimir de novo). */
  impressoEm?: string;
}

/** CARTAO: notas antigas, de antes de separar débito e crédito. */
export type FormaAVista = "DINHEIRO" | "PIX" | "DEBITO" | "CREDITO" | "CARTAO";
export const ROTULO_AVISTA: Record<FormaAVista, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  DEBITO: "Cartão débito",
  CREDITO: "Cartão crédito",
  CARTAO: "Cartão",
};
/** Botões curtos na tela de entrada. */
const BOTAO_AVISTA: Partial<Record<FormaAVista, string>> = { DEBITO: "Débito", CREDITO: "Crédito" };
export const rotuloBotaoAVista = (f: FormaAVista) => BOTAO_AVISTA[f] ?? ROTULO_AVISTA[f];

export type EstoqueTipo = "ENTRADA" | "SAIDA" | "AJUSTE";
export type EstoqueOrigem = "COMPRA" | "VENDA" | "ESTORNO" | "AJUSTE" | "PERDA" | "CONSUMO";

/** Saída sem venda: consumo da equipe ou cortesia pra cliente. */
export type MotivoConsumo = "EQUIPE" | "CORTESIA";

export interface EstoqueMovimento {
  id: string;
  produtoId: string;
  produtoNome: string;
  tipo: EstoqueTipo;
  origem: EstoqueOrigem;
  /** Sempre em unidades, mesmo quando a entrada foi digitada em caixas. */
  quantidadeUn: number;
  custoUn?: number;
  fornecedorId?: string;
  /** Só em compra: pago na hora ou a prazo (gera conta a pagar). */
  pagamento?: "AVISTA" | "PRAZO";
  /** Compra à vista: como foi pago (dinheiro, Pix ou cartão). */
  formaAVista?: FormaAVista;
  /** Conta a pagar criada por uma compra a prazo (lançamentos antigos). */
  contaPagarId?: string;
  /** Contas a pagar (uma por parcela) criadas por uma compra a prazo. */
  contaPagarIds?: string[];
  /** Id da venda ou da compra (nota) que gerou o movimento. */
  referenciaId?: string;
  /** Número da nota fiscal da compra. */
  nota?: string;
  /** Validade do lote comprado (YYYY-MM-DD). */
  validade?: string;
  /** Consumo: quem consumiu (funcionário ou cliente da cortesia). */
  consumidor?: string;
  motivoConsumo?: MotivoConsumo;
  /** Consumo: quem lançou. */
  lancadoPor?: string;
  data: string;
  obs?: string;
  criadoEm: string;
}

/** "garcom": só entra na tela do garçom (/garcom), nada do sistema. */
export type PapelUsuario = "admin" | "funcionario" | "garcom";

/** O que um funcionário pode ver/mexer — cada chave liga/desliga uma parte do sistema. */
export interface Permissoes {
  vendas: boolean;
  comandas: boolean;
  relatorios: boolean;
  produtos: boolean;
  clientes: boolean;
  financeiro: boolean;
  estoque: boolean;
  fornecedores: boolean;
  /** Tela da cozinha/bar: ver os pedidos e mudar o andamento. */
  cozinha: boolean;
  /** Ver preço de custo, margem e lucro — mesmo em telas que ele já acessa. */
  verCusto: boolean;
  /** Excluir cadastros e cancelar vendas finalizadas. */
  excluir: boolean;
}

/** Garçom: lança e fecha mesas (comandas) e nada mais. */
export const PERMISSOES_GARCOM: Permissoes = {
  vendas: false,
  comandas: true,
  relatorios: false,
  produtos: false,
  clientes: false,
  financeiro: false,
  estoque: false,
  fornecedores: false,
  cozinha: false,
  verCusto: false,
  excluir: false,
};

export const PERMISSOES_PADRAO_FUNCIONARIO: Permissoes = {
  vendas: true,
  comandas: true,
  relatorios: false,
  produtos: true,
  clientes: true,
  financeiro: false,
  estoque: true,
  fornecedores: false,
  cozinha: false,
  verCusto: false,
  excluir: false,
};

/** Perfil de acesso — um documento por uid do Firebase Auth. */
export interface Usuario {
  id: string;
  email: string;
  nome: string;
  papel: PapelUsuario;
  permissoes: Permissoes;
  /** false = acesso revogado (login continua existindo, mas não vê nada). */
  ativo: boolean;
  criadoEm: string;
  /** Freelancer: acesso liberado por algumas horas de cada vez. */
  freelancer?: boolean;
  /** Freelancer: até quando o acesso vale (epoch em ms). Depois disso fica bloqueado. */
  acessoAte?: number;
  /** Freelancer: quantas horas cada liberação dá. */
  horasAcesso?: number;
  /** Tela da cozinha: de qual setor ele recebe os pedidos (padrão: cozinha). */
  setorPedidos?: SetorPedido;
}

/** Freelancer com o tempo de acesso vencido. */
export function acessoExpirado(u: Pick<Usuario, "freelancer" | "acessoAte">, agora = Date.now()): boolean {
  return !!u.freelancer && (u.acessoAte ?? 0) <= agora;
}

/** Uma despesa/conta a pagar — fornecedor, aluguel, combustível, etc. */
export interface ContaPagar {
  id: string;
  descricao: string;
  fornecedorId?: string;
  /** Snapshot: se o fornecedor for renomeado, a conta antiga não muda. */
  fornecedorNome?: string;
  valor: number;
  vencimento: string;
  pago: boolean;
  pagoEm?: string;
  obs?: string;
  /** Linha digitável do boleto, só os números — pra copiar e colar no app do banco. */
  codigoBoleto?: string;
  /** Compra (nota) que gerou esta conta. */
  compraId?: string;
  /**
   * Gasto do dia a dia (tela Gastos): mantimentos, carne, gelo, luz…
   * Entra já pago. Os campos abaixo só existem nesses lançamentos.
   */
  categoria?: string;
  /** Boleto só existe em gasto (fornecedor); venda não recebe em boleto. */
  forma?: FormaPagamento | "BOLETO";
  /** "Caixa da loja" ou o nome de quem pagou do próprio bolso (pra acertar depois). */
  pagoPor?: string;
  /** Quando o caixa devolveu o dinheiro a quem pagou do bolso. */
  acertadoEm?: string;
  /** E-mail de quem lançou no sistema. */
  lancadoPor?: string;
  /**
   * Tem foto da nota em comprovantes/{id}. A foto fica fora daqui pra
   * todo aparelho não baixar todas as fotos ao abrir o sistema.
   */
  temComprovante?: boolean;
  /**
   * Conta fixa que repete todo mês (internet, Sky, aluguel…). Ao marcar
   * como paga, o sistema cria a do mês seguinte, no mesmo dia.
   */
  mensal?: boolean;
  /** Dia do vencimento da série (pra 31 não virar 28 depois de fevereiro). */
  diaMensal?: number;
  /** Id da primeira conta da série: as próximas usam `${serieId}-AAAA-MM`. */
  serieId?: string;
  criadoEm: string;
}

/** Sangria (tirou dinheiro da gaveta) ou reforço (pôs dinheiro na gaveta). */
export interface CaixaMovimento {
  id: string;
  tipo: "SANGRIA" | "REFORCO";
  valor: number;
  /** Obrigatório: pra que foi o dinheiro. */
  motivo: string;
  /** Categoria do gasto (sangria lançada em Gastos). */
  categoria?: string;
  /** Quem tirou/pôs o dinheiro. */
  quem: string;
  /** Quem registrou no sistema. */
  registradoPor: string;
  data: string;
  /** Gasto criado junto (tela Gastos / Fluxo de caixa). */
  gastoId?: string;
}

/** Resumo gravado no fechamento (fica igual mesmo se mexerem nas vendas depois). */
export interface CaixaResumo {
  vendas: number;
  totalVendido: number;
  descontos: number;
  canceladas: number;
  totalCancelado: number;
  porForma: Partial<Record<FormaPagamento, number>>;
  totalRecebido: number;
  aPrazo: number;
  sangrias: number;
  reforcos: number;
  dinheiroEsperado: number;
}

/** Turno do caixa: abre com o fundo de troco e só fecha quando alguém aperta "Fechar caixa". */
export interface Caixa {
  id: string;
  numero: number;
  status: "ABERTO" | "FECHADO";
  abertoEm: string;
  abertoPor: string;
  /** Dinheiro que já estava na gaveta (troco) ao abrir. */
  fundoTroco: number;
  movimentos: CaixaMovimento[];
  fechadoEm?: string;
  fechadoPor?: string;
  /** Dinheiro contado na gaveta ao fechar. */
  contado?: number;
  obsFechamento?: string;
  resumo?: CaixaResumo;
}
