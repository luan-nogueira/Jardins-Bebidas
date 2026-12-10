import { novoId } from "./db";
import { hojeISO, caixasEUnidades } from "./format";
import type {
  EstoqueMovimento,
  FormaPagamento,
  LancamentoComanda,
  Produto,
  Venda,
  VendaItem,
} from "./types";

export const ROTULO_FORMA: Record<FormaPagamento, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CREDITO: "Cartão crédito",
  DEBITO: "Cartão débito",
};

export const FORMAS: FormaPagamento[] = ["DINHEIRO", "PIX", "DEBITO", "CREDITO"];

export function subtotalItens(itens: VendaItem[]): number {
  return itens.reduce((s, i) => s + i.qtd * i.precoUn, 0);
}

/** Total cobrado: itens − desconto + acréscimo. */
export function totalVenda(v: Pick<Venda, "itens" | "desconto" | "acrescimo">): number {
  return Math.max(0, subtotalItens(v.itens) - (v.desconto || 0)) + (v.acrescimo || 0);
}

/** Pago: pagamentos + o que saiu do crédito do cliente. */
export function pagoVenda(v: Pick<Venda, "pagamentos" | "creditoUsado">): number {
  return v.pagamentos.reduce((s, p) => s + p.valor, 0) + (v.creditoUsado || 0);
}

/** Quanto de cada item ainda pode ser devolvido (vendido − já devolvido). */
export function restanteParaDevolver(v: Venda): number[] {
  return v.itens.map((item, idx) => {
    let ja = 0;
    for (const d of v.devolucoes ?? [])
      for (const di of d.itens)
        if (di.produtoId === item.produtoId && di.precoUn === item.precoUn && (di.fator ?? 1) === (item.fator ?? 1)) ja += di.qtd;
    // Mesmo produto e preço em duas linhas: a devolução abate da primeira.
    const antes = v.itens
      .slice(0, idx)
      .filter((x) => x.produtoId === item.produtoId && x.precoUn === item.precoUn && (x.fator ?? 1) === (item.fator ?? 1))
      .reduce((s, x) => s + x.qtd, 0);
    return Math.max(0, item.qtd - Math.max(0, ja - antes));
  });
}

/** O que falta receber. Negativo = troco/pagou a mais. */
export function saldoVenda(v: Venda): number {
  if (v.status === "CANCELADA") return 0;
  return totalVenda(v) - pagoVenda(v);
}

export function custoVenda(v: Pick<Venda, "itens">): number {
  return v.itens.reduce((s, i) => s + i.qtd * (i.custoUn || 0), 0);
}

export function lucroVenda(v: Venda): number {
  return totalVenda(v) - custoVenda(v);
}

export function unidadesVenda(v: Pick<Venda, "itens">): number {
  return v.itens.reduce((s, i) => s + i.qtd, 0);
}

/** Comanda finalizada com saldo em aberto: é conta a receber. */
export function vendaEmAberto(v: Venda): boolean {
  return v.status === "FINALIZADA" && saldoVenda(v) > 0.005;
}

export function vendaVencida(v: Venda, hoje = hojeISO()): boolean {
  return vendaEmAberto(v) && !!v.vencimento && v.vencimento < hoje;
}

/** Só venda finalizada conta nos relatórios (comanda aberta ainda pode mudar). */
export function vendaConta(v: Venda): boolean {
  return v.status === "FINALIZADA" && !!v.finalizadaEm;
}

/** Data local (YYYY-MM-DD) de um timestamp ISO. */
export function diaLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * O bar vira a noite: até essa hora da madrugada, a venda conta no dia
 * anterior (o "dia de movimento"), junto do caixa que estava aberto.
 */
export const CORTE_DIA_HORAS = 6;

/** Dia de movimento (YYYY-MM-DD) de um timestamp: madrugada conta no dia anterior. */
export function diaMovimento(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso.slice(0, 10);
  return diaLocal(new Date(t - CORTE_DIA_HORAS * 3_600_000).toISOString());
}

/** Dia de movimento de agora (de madrugada ainda é "ontem"). */
export function hojeMovimento(): string {
  return diaMovimento(new Date().toISOString());
}

export function diaDaVenda(v: Venda): string {
  return diaMovimento(v.finalizadaEm ?? v.abertaEm);
}

/** Promoção valendo hoje (preço promocional e dentro da data). */
export function promoAtiva(produto: Produto, dia = diaLocal(new Date().toISOString())): boolean {
  return (produto.precoPromo ?? 0) > 0 && (!produto.promoAte || dia <= produto.promoAte);
}

/** Preço normal, sem promoção: consumo no local ou, se o produto tiver, retirada. */
export function precoNormal(produto: Produto, retirada = false): number {
  return retirada && produto.precoRetirada ? produto.precoRetirada : produto.precoUn;
}

/** Preço que a venda usa: o normal ou, com promoção valendo, o promocional (se for menor). */
export function precoDe(produto: Produto, retirada = false): number {
  const normal = precoNormal(produto, retirada);
  return promoAtiva(produto) ? Math.min(normal, produto.precoPromo ?? normal) : normal;
}

/** Junta itens iguais (mesmo produto e preço) somando a quantidade. */
export function adicionarItem(itens: VendaItem[], produto: Produto, qtd = 1, retirada = false): VendaItem[] {
  const preco = precoDe(produto, retirada);
  const comRetirada = retirada && !!produto.precoRetirada;
  const i = itens.findIndex(
    (x) => x.produtoId === produto.id && x.precoUn === preco && !!x.retirada === comRetirada && !x.fator,
  );
  if (i >= 0) {
    const novos = [...itens];
    novos[i] = { ...novos[i], qtd: novos[i].qtd + qtd };
    return novos;
  }
  return [
    ...itens,
    {
      produtoId: produto.id,
      nome: produto.nome,
      categoria: produto.categoria || "Sem categoria",
      qtd,
      precoUn: preco,
      ...(comRetirada && { retirada: true }),
      custoUn: produto.precoCusto || 0,
    },
  ];
}

/** Cigarro e afins: na hora de vender pergunta se é o maço ou a unidade. */
export function vendePorMaco(p: Produto): boolean {
  return p.unPorCaixa > 1 && /tabac|cigar|fumo/i.test(`${p.categoria} ${p.nome}`);
}

/** Estoque pra mostrar: cigarro em "maços + un", o resto em "cx + un". */
export function textoEstoque(p: Produto): string {
  return caixasEUnidades(p.estoqueUn, p.unPorCaixa, vendePorMaco(p) ? "maço" : "cx");
}

export function precoMaco(p: Produto): number {
  return p.precoPacote && p.precoPacote > 0 ? p.precoPacote : Math.round(p.precoUn * p.unPorCaixa * 100) / 100;
}

/** Põe maço(s) na venda: 1 item = 1 maço, e cada um baixa unPorCaixa unidades do estoque. */
export function adicionarMaco(itens: VendaItem[], produto: Produto, qtd = 1): VendaItem[] {
  const preco = precoMaco(produto);
  const i = itens.findIndex((x) => x.produtoId === produto.id && x.fator === produto.unPorCaixa && x.precoUn === preco);
  if (i >= 0) {
    const novos = [...itens];
    novos[i] = { ...novos[i], qtd: novos[i].qtd + qtd };
    return novos;
  }
  return [
    ...itens,
    {
      produtoId: produto.id,
      nome: `${produto.nome} (${vendePorMaco(produto) ? "maço" : `caixa c/${produto.unPorCaixa}`})`,
      categoria: produto.categoria || "Sem categoria",
      qtd,
      precoUn: preco,
      custoUn: (produto.precoCusto || 0) * produto.unPorCaixa,
      fator: produto.unPorCaixa,
    },
  ];
}

/** Mesma "linha de produto" pro histórico: o produto, e maço separado da unidade. */
export const chaveLancamento = (x: { produtoId: string; fator?: number }) => `${x.produtoId}|${x.fator ?? 0}`;

/** O que mudou nos itens entre a versão gravada e a nova, virando lançamentos. */
export function lancamentosDaMudanca(
  antes: VendaItem[],
  depois: VendaItem[],
  por: string,
  em = new Date().toISOString(),
): LancamentoComanda[] {
  const soma = (itens: VendaItem[]) => {
    const m = new Map<string, { qtd: number; item: VendaItem }>();
    for (const i of itens) {
      const k = chaveLancamento(i);
      m.set(k, { qtd: (m.get(k)?.qtd ?? 0) + i.qtd, item: i });
    }
    return m;
  };
  const a = soma(antes);
  const d = soma(depois);
  const saida: LancamentoComanda[] = [];
  for (const k of new Set([...a.keys(), ...d.keys()])) {
    const delta = (d.get(k)?.qtd ?? 0) - (a.get(k)?.qtd ?? 0);
    if (!delta) continue;
    const item = (d.get(k) ?? a.get(k))!.item;
    saida.push({ em, por, produtoId: item.produtoId, nome: item.nome, qtd: delta, ...(item.fator && { fator: item.fator }) });
  }
  return saida;
}

export function numeroVenda(n: number): string {
  return `#${String(n).padStart(4, "0")}`;
}

interface DepsEstoque {
  produtoPorId: (id: string) => Produto | undefined;
  somarEstoque: (produtoId: string, delta: number) => Promise<void>;
  salvarMovimento: (m: EstoqueMovimento) => Promise<void>;
}

/**
 * Baixa do estoque o que a venda levou. Só é chamada ao finalizar — comanda
 * aberta não mexe no estoque (o cliente ainda pode trocar ou devolver).
 */
export async function baixarEstoqueVenda(venda: Venda, deps: DepsEstoque) {
  const porProduto = new Map<string, { nome: string; qtd: number }>();
  for (const i of venda.itens) {
    const atual = porProduto.get(i.produtoId) ?? { nome: i.nome, qtd: 0 };
    // Maço: cada item leva "fator" unidades do estoque.
    atual.qtd += i.qtd * (i.fator ?? 1);
    porProduto.set(i.produtoId, atual);
  }
  for (const [produtoId, { nome, qtd }] of porProduto) {
    if (qtd <= 0 || deps.produtoPorId(produtoId)?.semEstoque) continue;
    await deps.salvarMovimento({
      id: novoId(),
      produtoId,
      produtoNome: deps.produtoPorId(produtoId)?.nome ?? nome,
      tipo: "SAIDA",
      origem: "VENDA",
      quantidadeUn: qtd,
      referenciaId: venda.id,
      data: diaLocal(venda.finalizadaEm ?? new Date().toISOString()),
      criadoEm: new Date().toISOString(),
    });
    // Sem clamp em 0: negativo avisa que faltou lançar uma entrada.
    if (deps.produtoPorId(produtoId)) await deps.somarEstoque(produtoId, -qtd);
  }
}

/**
 * Cancelar uma venda finalizada: devolve ao estoque e apaga os lançamentos
 * dela, pra o histórico do produto não ficar com venda que não existe.
 */
export async function estornarEstoqueVenda(
  venda: Venda,
  deps: {
    produtoPorId: (id: string) => Produto | undefined;
    somarEstoque: (produtoId: string, delta: number) => Promise<void>;
    movimentos: EstoqueMovimento[];
    removerMovimento: (id: string) => Promise<void>;
  },
) {
  const daVenda = deps.movimentos.filter(
    (m) => m.referenciaId === venda.id && m.origem === "VENDA",
  );
  for (const m of daVenda) {
    if (deps.produtoPorId(m.produtoId)) await deps.somarEstoque(m.produtoId, m.quantidadeUn);
    await deps.removerMovimento(m.id);
  }
}
