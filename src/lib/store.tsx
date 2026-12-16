"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { colecao, modoDemonstracao, novoId } from "./db";
import type { Filtro } from "./db/adapter";
import { caixaDestePc } from "./caixaPc";
import { chaveLancamento, lancamentosDaMudanca, saldoVenda } from "./vendas";
import { useAuth } from "./auth";
import type {
  Cliente,
  ContaPagar,
  EstoqueMovimento,
  Fornecedor,
  LancamentoComanda,
  Pedido,
  Produto,
  Usuario,
  Venda,
} from "./types";

interface Dados {
  produtos: Produto[];
  clientes: Cliente[];
  fornecedores: Fornecedor[];
  vendas: Venda[];
  movimentos: EstoqueMovimento[];
  contasPagar: ContaPagar[];
  /** Pedidos de cozinha (mais novos primeiro). */
  pedidos: Pedido[];
  /** Pedidos esperando a cozinha começar — badge da tela Cozinha. */
  pedidosNovos: number;
  /** Comandas abertas — para o badge da navegação. */
  comandasAbertas: number;
  usuarios: Usuario[];
  carregando: boolean;
  modoDemonstracao: boolean;

  salvarProduto: (p: Produto) => Promise<void>;
  salvarProdutosLote: (p: Produto[]) => Promise<void>;
  salvarMovimentosLote: (m: EstoqueMovimento[]) => Promise<void>;
  somarEstoque: (produtoId: string, delta: number, extras?: Partial<Produto>) => Promise<void>;
  atualizarProduto: (produtoId: string, campos: Partial<Produto>) => Promise<void>;
  removerProduto: (id: string) => Promise<void>;
  salvarCliente: (c: Cliente) => Promise<void>;
  /** Soma (ou tira) do crédito do cliente direto no banco. */
  somarCredito: (clienteId: string, delta: number) => Promise<void>;
  removerCliente: (id: string) => Promise<void>;
  salvarFornecedor: (f: Fornecedor) => Promise<void>;
  removerFornecedor: (id: string) => Promise<void>;
  salvarVenda: (v: Venda) => Promise<void>;
  removerVenda: (id: string) => Promise<void>;
  salvarMovimento: (m: EstoqueMovimento) => Promise<void>;
  removerMovimento: (id: string) => Promise<void>;
  salvarContaPagar: (c: ContaPagar) => Promise<void>;
  removerContaPagar: (id: string) => Promise<void>;
  salvarUsuario: (u: Usuario) => Promise<void>;
  removerUsuario: (id: string) => Promise<void>;
  salvarPedido: (p: Pedido) => Promise<void>;
  removerPedido: (id: string) => Promise<void>;

  proximoNumeroVenda: () => number;
  produtoPorId: (id: string) => Produto | undefined;
  clientePorId: (id: string) => Cliente | undefined;
  vendaPorId: (id: string) => Venda | undefined;
  /** Quanto o cliente deve em comandas finalizadas e não quitadas. */
  pendenciaDoCliente: (clienteId: string) => number;
  /**
   * Primeiro dia (YYYY-MM-DD) de vendas e movimentações de venda que já
   * estão carregados; "" = histórico inteiro. Ver useHistorico.
   */
  historicoDesde: { vendas: string; movimentos: string };
  garantirHistorico: (desde: string, alvo?: AlvoHistorico) => void;
}

export type AlvoHistorico = "vendas" | "movimentos" | "tudo";

/** Quantos dias de histórico cada aparelho baixa ao abrir o sistema. */
export const DIAS_HISTORICO = 40;

/** "" (tudo) vem antes de qualquer data. */
const maisAntigo = (a: string, b: string) => (a === "" || b === "" ? "" : a < b ? a : b);

const DadosContext = createContext<Dados | null>(null);

/**
 * Escuta uma coleção protegida — só inicia a subscription quando `ativo`
 * é verdadeiro (i.e. o usuário está autenticado).
 * Avisa marcar(nome, pronto): falso ao começar a escutar, verdadeiro quando
 * os dados chegam (ou quando fica inativa — não há o que esperar).
 */
function useColecaoProtegida<T extends { id: string }>(
  nome: Parameters<typeof colecao>[0],
  marcar: (nome: string, pronto: boolean) => void,
  ativo: boolean,
  /** Sem filtros: a coleção inteira. Com filtros: junta os recortes (sem repetir). */
  filtros?: Filtro[],
) {
  const [itens, setItens] = useState<T[]>([]);
  const chaveFiltros = filtros ? JSON.stringify(filtros) : "";
  // Já tem dados na tela: ao ampliar o recorte (mais histórico) não volta a
  // "carregando" — as telas continuariam montadas e só recebem o resto.
  const jaCarregou = useRef(false);

  // Quando passa de inativo → ativo, reseta para não acumular dados stale.
  useEffect(() => {
    if (!ativo) {
      jaCarregou.current = false;
      setItens([]);
      marcar(nome, true);
      return;
    }

    const lista: (Filtro | undefined)[] = chaveFiltros ? JSON.parse(chaveFiltros) : [undefined];
    const partes: (T[] | null)[] = lista.map(() => null);
    let avisou = jaCarregou.current;
    if (!avisou) marcar(nome, false);
    const paradas = lista.map((filtro, i) =>
      colecao<T>(nome).observar((novos) => {
        partes[i] = novos;
        if (partes.some((p) => p === null)) return;
        if (lista.length === 1) setItens(novos);
        else {
          const porId = new Map<string, T>();
          for (const p of partes) for (const item of p!) porId.set(item.id, item);
          setItens([...porId.values()]);
        }
        jaCarregou.current = true;
        if (!avisou) {
          avisou = true;
          marcar(nome, true);
        }
      }, filtro),
    );
    return () => paradas.forEach((parar) => parar());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nome, ativo, chaveFiltros]);
  // Nota: marcar intencionalmente omitido das deps — é estável via useCallback.

  return itens;
}

/** Evento que o AvisoGravacao escuta pra avisar na tela. */
export const EVENTO_AVISO_GRAVACAO = "aviso-gravacao";

/**
 * Muitas telas salvam sem tratar erro — se a gravação falhava (sem
 * internet, sem permissão), parecia que tinha salvado. Aqui toda gravação
 * avisa a tela quando falha ou quando passa de 8s sem confirmar (sem
 * internet, o Firestore segura a gravação até a conexão voltar).
 */
async function comAviso<T>(gravacao: Promise<T>): Promise<T> {
  const avisar = (tipo: "erro" | "lento") =>
    window.dispatchEvent(new CustomEvent(EVENTO_AVISO_GRAVACAO, { detail: tipo }));
  const lento = setTimeout(() => avisar("lento"), 8000);
  try {
    return await gravacao;
  } catch (e) {
    avisar("erro");
    throw e;
  } finally {
    clearTimeout(lento);
  }
}

const salvarEm =
  <T extends { id: string }>(nome: Parameters<typeof colecao>[0]) =>
  (item: T) =>
    comAviso(colecao<T>(nome).salvar(item));
const removerDe =
  (nome: Parameters<typeof colecao>[0]) => (id: string) =>
    comAviso(colecao(nome).remover(id));

/**
 * Funções de gravar/apagar criadas uma vez só, fora do Provider. Antes
 * eram recriadas a cada mudança de dados — e como o salvamento automático
 * do pedido depende de salvarPedido, cada gravação gerava uma função nova,
 * que disparava outra gravação 700ms depois, em loop infinito enquanto o
 * pedido estivesse aberto. Isso deixava todos os aparelhos redesenhando a
 * tela sem parar (impressão e navegação lentas).
 */
/**
 * O que o salvarVenda precisa saber pra montar o histórico da comanda: a
 * versão já gravada de cada venda e quem está usando o aparelho. Fica fora
 * do React porque as ações abaixo são criadas uma vez só.
 */
const vivo = { vendas: new Map<string, Venda>(), quem: "Equipe" };

/**
 * Toda mudança de itens numa comanda passa por aqui (caixa, garçom, editar
 * comanda fechada, cancelar pedido): compara com o que estava gravado e
 * anota quem lançou/tirou o quê e quando.
 */
/** Toques seguidos (+ + +) da mesma pessoa no mesmo item em até 3 min viram um lançamento só. */
function juntarLancamentos(base: LancamentoComanda[], novos: LancamentoComanda[]) {
  const lista = [...base];
  for (const n of novos) {
    const i = lista.findLastIndex((l) => chaveLancamento(l) === chaveLancamento(n));
    const ult = lista[i];
    if (
      ult &&
      ult.por === n.por &&
      Math.sign(ult.qtd) === Math.sign(n.qtd) &&
      Date.parse(n.em) - Date.parse(ult.em) < 3 * 60_000
    ) {
      lista[i] = { ...ult, qtd: ult.qtd + n.qtd };
    } else lista.push(n);
  }
  return lista;
}

/**
 * Anota o caixa deste computador nos pagamentos recebidos agora e na venda
 * finalizada agora (com dois caixas abertos, cada um conta só o seu).
 */
function carimbarCaixa(v: Venda, antiga: Venda | undefined): Venda {
  const caixaId = caixaDestePc();
  if (!caixaId) return v;
  const jaTinha = new Set((antiga?.pagamentos ?? []).map((p) => p.id));
  const recente = new Date(Date.now() - 10 * 60_000).toISOString();
  let mudou = false;
  const pagamentos = v.pagamentos.map((p) => {
    if (p.caixaId || jaTinha.has(p.id) || p.data < recente) return p;
    mudou = true;
    return { ...p, caixaId };
  });
  const finalizouAgora = v.status === "FINALIZADA" && antiga?.status !== "FINALIZADA" && !v.caixaId;
  if (!mudou && !finalizouAgora) return v;
  return { ...v, pagamentos, ...(finalizouAgora && { caixaId }) };
}

function salvarVenda(v: Venda) {
  let final = carimbarCaixa(v, vivo.vendas.get(v.id));
  v = final;
  if (v.tipo === "COMANDA") {
    const antiga = vivo.vendas.get(v.id);
    const base =
      (antiga?.lancamentos?.length ?? 0) >= (v.lancamentos?.length ?? 0) ? antiga?.lancamentos : v.lancamentos;
    const novos = lancamentosDaMudanca(antiga?.itens ?? [], v.itens, vivo.quem);
    final = { ...v, ...((base || novos.length) && { lancamentos: juntarLancamentos(base ?? [], novos) }) };
    // Dois toques seguidos (+ +) antes do banco responder: o segundo já compara com o primeiro.
    vivo.vendas.set(v.id, final);
  }
  return comAviso(colecao<Venda>("vendas").salvar(final));
}

const ACOES = {
  salvarProduto: salvarEm<Produto>("produtos"),
  salvarProdutosLote: (itens: Produto[]) => comAviso(colecao<Produto>("produtos").salvarLote(itens)),
  salvarMovimentosLote: (itens: EstoqueMovimento[]) =>
    comAviso(colecao<EstoqueMovimento>("movimentos").salvarLote(itens)),
  /**
   * Soma (ou tira, com delta negativo) do estoque direto no banco. Gravar
   * `{...produto, estoqueUn: produto.estoqueUn - x}` partia do número que a
   * tela tinha: duas gravações seguidas (o salvamento automático do pedido
   * enquanto se digita) partiam do mesmo número e uma apagava a outra — o
   * lançamento ficava no histórico, mas o estoque não.
   */
  somarEstoque: (produtoId: string, delta: number, extras: Partial<Produto> = {}) =>
    comAviso(
      colecao<Produto>("produtos").somar(produtoId, "estoqueUn", delta, {
        ...extras,
        atualizadoEm: new Date().toISOString(),
      }),
    ),
  /** Grava só estes campos do produto, sem mexer no resto (estoque incluído). */
  atualizarProduto: (produtoId: string, campos: Partial<Produto>) =>
    comAviso(
      colecao<Produto>("produtos").atualizar(produtoId, {
        ...campos,
        atualizadoEm: new Date().toISOString(),
      }),
    ),
  removerProduto: removerDe("produtos"),
  salvarCliente: salvarEm<Cliente>("clientes"),
  somarCredito: (clienteId: string, delta: number) =>
    comAviso(colecao<Cliente>("clientes").somar(clienteId, "credito", Math.round(delta * 100) / 100)),
  removerCliente: removerDe("clientes"),
  salvarFornecedor: salvarEm<Fornecedor>("fornecedores"),
  removerFornecedor: removerDe("fornecedores"),
  salvarVenda,
  removerVenda: removerDe("vendas"),
  salvarMovimento: salvarEm<EstoqueMovimento>("movimentos"),
  removerMovimento: removerDe("movimentos"),
  salvarContaPagar: salvarEm<ContaPagar>("contasPagar"),
  removerContaPagar: removerDe("contasPagar"),
  salvarUsuario: salvarEm<Usuario>("usuarios"),
  removerUsuario: removerDe("usuarios"),
  salvarPedido: salvarEm<Pedido>("pedidos"),
  removerPedido: removerDe("pedidos"),
};

export function DadosProvider({ children }: { children: React.ReactNode }) {
  // Coleções que ainda estão esperando a primeira resposta do banco.
  const [pendentes, setPendentes] = useState<ReadonlySet<string>>(new Set());
  const marcarPronta = useCallback((nome: string, pronto: boolean) => {
    setPendentes((atual) => {
      if (atual.has(nome) === !pronto) return atual;
      const novo = new Set(atual);
      if (pronto) novo.delete(nome);
      else novo.add(nome);
      return novo;
    });
  }, []);

  const { usuario, perfil, permissoes, exigeLogin, ehAdmin, ehGarcom, perfilPronto, carregando: authCarregando } = useAuth();
  // Mesmo nome que o garçom vê (useQuemSou).
  vivo.quem = perfil?.nome || usuario?.displayName || usuario?.email?.split("@")[0] || "Equipe";
  // Só escuta coleções protegidas quando está logado (ou em modo demonstração
  // sem Firebase, onde não há autenticação — exigeLogin === false).
  // Espera saber o perfil antes de escutar: sem isso, todo celular começava
  // baixando o banco inteiro como se fosse admin.
  const logado = !exigeLogin || (!!usuario && perfilPronto);

  // Garçom e cozinha só precisam de produtos, comandas abertas e pedidos
  // recentes. Baixar o histórico inteiro em cada celular, toda vez que o app
  // abre, estourava a cota diária de leituras do banco.
  const p = permissoes;
  const enxuto =
    ehGarcom ||
    (!ehAdmin &&
      !(p.vendas || p.relatorios || p.produtos || p.clientes || p.financeiro || p.estoque || p.fornecedores));
  // Fixo por sessão (não muda a cada render, senão reabriria a escuta).
  const [recente] = useState(() => new Date(Date.now() - 36 * 3600e3).toISOString());
  const filtrosVendas: Filtro[] | undefined = enxuto
    ? [{ campo: "status", igual: "ABERTA" }, { campo: "abertaEm", aPartirDe: recente }, { maiorPor: "numero" }]
    : undefined;
  const filtrosPedidos: Filtro[] | undefined = enxuto ? [{ campo: "criadoEm", aPartirDe: recente }] : undefined;

  // Quem não é enxuto (caixa, gerente, dono) baixa só os últimos dias de
  // vendas e das saídas de estoque por venda — as duas maiores coleções. Uma
  // tela que precisa de mais (relatório de outro mês, conferência do estoque)
  // pede com useHistorico e o recorte só cresce até fechar o sistema.
  const [historicoDesde, setHistoricoDesde] = useState(() => {
    const d = new Date(Date.now() - DIAS_HISTORICO * 86_400_000);
    const p = (n: number) => String(n).padStart(2, "0");
    const dia = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return { vendas: dia, movimentos: dia };
  });
  const garantirHistorico = useCallback((desde: string, alvo: AlvoHistorico = "tudo") => {
    setHistoricoDesde((atual) => {
      const vendas = alvo === "movimentos" ? atual.vendas : maisAntigo(atual.vendas, desde);
      const movimentos = alvo === "vendas" ? atual.movimentos : maisAntigo(atual.movimentos, desde);
      return vendas === atual.vendas && movimentos === atual.movimentos ? atual : { vendas, movimentos };
    });
  }, []);
  // Um dia de folga: o dia de movimento vai até 6h do dia seguinte e as datas
  // gravadas são UTC (3h à frente).
  const corteVendas = historicoDesde.vendas && `${somarDia(historicoDesde.vendas, -1)}`;
  const filtrosVendasHistorico: Filtro[] | undefined =
    enxuto || !corteVendas
      ? filtrosVendas
      : [
          { campo: "status", igual: "ABERTA" },
          { campo: "finalizadaEm", aPartirDe: corteVendas },
          { campo: "canceladaEm", aPartirDe: corteVendas },
          // Fiado de qualquer data (contas a receber, o que o cliente deve).
          { campo: "vencimento", aPartirDe: "0" },
          { maiorPor: "numero" },
        ];
  const filtrosMovimentos: Filtro[] | undefined = historicoDesde.movimentos
    ? [
        // Compras, ajustes e perdas são poucos: vêm todos (último custo, fornecedores…).
        { campo: "origem", igual: "COMPRA" },
        { campo: "origem", igual: "AJUSTE" },
        { campo: "origem", igual: "PERDA" },
        { campo: "origem", igual: "CONSUMO" },
        { campo: "origem", igual: "ESTORNO" },
        { campo: "data", aPartirDe: somarDia(historicoDesde.movimentos, -1) },
      ]
    : undefined;

  // Coleções protegidas: só observam com login (até os produtos — não há
  // mais tabela pública de preços).
  const produtos = useColecaoProtegida<Produto>("produtos", marcarPronta, logado);
  const clientes = useColecaoProtegida<Cliente>("clientes", marcarPronta, logado && !enxuto);
  const fornecedores = useColecaoProtegida<Fornecedor>("fornecedores", marcarPronta, logado && !enxuto);
  const vendas = useColecaoProtegida<Venda>("vendas", marcarPronta, logado, filtrosVendasHistorico);
  useEffect(() => {
    vivo.vendas = new Map(vendas.map((v) => [v.id, v]));
  }, [vendas]);
  const movimentos = useColecaoProtegida<EstoqueMovimento>(
    "movimentos",
    marcarPronta,
    logado && !enxuto,
    filtrosMovimentos,
  );
  const contasPagar = useColecaoProtegida<ContaPagar>("contasPagar", marcarPronta, logado && !enxuto);
  const pedidos = useColecaoProtegida<Pedido>("pedidos", marcarPronta, logado, filtrosPedidos);
  // Só admin pode listar a coleção inteira de usuários (a regra do Firestore
  // só libera "list" pra admin — um funcionário só lê o próprio documento,
  // isso é feito à parte em auth.tsx).
  const usuarios = useColecaoProtegida<Usuario>("usuarios", marcarPronta, logado && ehAdmin);

  const valor = useMemo<Dados>(() => {
    const produtosOrdenados = [...produtos].sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR"),
    );
    const clientesOrdenados = [...clientes].sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR"),
    );
    const vendasOrdenadas = [...vendas].sort(
      (a, b) =>
        (b.finalizadaEm ?? b.abertaEm).localeCompare(a.finalizadaEm ?? a.abertaEm) ||
        b.numero - a.numero,
    );
    const produtoPorId = (id: string) => produtos.find((p) => p.id === id);

    return {
      produtos: produtosOrdenados,
      clientes: clientesOrdenados,
      fornecedores,
      vendas: vendasOrdenadas,
      movimentos,
      contasPagar: [...contasPagar].sort((a, b) =>
        a.vencimento.localeCompare(b.vencimento),
      ),
      pedidos: [...pedidos].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
      pedidosNovos: pedidos.filter((p) => p.status === "NOVO").length,
      comandasAbertas: vendas.filter((v) => v.status === "ABERTA").length,
      usuarios: [...usuarios].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      // Aguarda: login resolvido, perfil conhecido e as coleções respondidas.
      // Em modo demonstração authCarregando é sempre false.
      carregando: authCarregando || (exigeLogin && !!usuario && !perfilPronto) || pendentes.size > 0,
      modoDemonstracao,

      ...ACOES,

      proximoNumeroVenda: () =>
        vendas.reduce((max, v) => Math.max(max, v.numero || 0), 0) + 1,
      produtoPorId,
      clientePorId: (id) => clientes.find((c) => c.id === id),
      vendaPorId: (id) => vendas.find((v) => v.id === id),

      pendenciaDoCliente: (clienteId) =>
        vendas
          .filter((v) => v.clienteId === clienteId && v.status === "FINALIZADA")
          .reduce((soma, v) => soma + Math.max(0, saldoVenda(v)), 0),

      historicoDesde,
      garantirHistorico,
    };
  }, [authCarregando, produtos, clientes, fornecedores, vendas, movimentos, contasPagar, pedidos, usuarios, pendentes, exigeLogin, usuario, perfilPronto, historicoDesde, garantirHistorico]);

  return <DadosContext.Provider value={valor}>{children}</DadosContext.Provider>;
}

/**
 * Saídas de estoque de uma venda, direto do banco (a venda pode ser mais
 * antiga que o histórico carregado na tela). Usado ao cancelar.
 */
export function movimentosDaVenda(vendaId: string): Promise<EstoqueMovimento[]> {
  return new Promise((resolve, reject) => {
    let parar: (() => void) | undefined;
    let feito = false;
    parar = colecao<EstoqueMovimento>("movimentos").observar(
      (lista) => {
        if (feito) return;
        feito = true;
        resolve(lista);
        // A resposta pode chegar antes de observar() devolver o "parar".
        setTimeout(() => parar?.(), 0);
      },
      { campo: "referenciaId", igual: vendaId },
    );
    setTimeout(() => {
      if (!feito) {
        feito = true;
        parar?.();
        reject(new Error("Sem resposta do banco"));
      }
    }, 15_000);
  });
}

/** YYYY-MM-DD ± dias. */
function somarDia(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  const x = new Date(a, m - 1, d + n);
  const p = (k: number) => String(k).padStart(2, "0");
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}

/**
 * A tela precisa de vendas/movimentações desde `desde` (YYYY-MM-DD; "" =
 * tudo). Sem efeito se já estiver carregado; vazio/undefined não pede nada.
 */
export function useHistorico(desde: string | undefined | null, alvo: AlvoHistorico = "tudo") {
  const { garantirHistorico } = useDados();
  useEffect(() => {
    if (desde === undefined || desde === null) return;
    garantirHistorico(desde, alvo);
  }, [desde, alvo, garantirHistorico]);
}

export function useDados(): Dados {
  const ctx = useContext(DadosContext);
  if (!ctx) throw new Error("useDados precisa estar dentro de <DadosProvider>");
  return ctx;
}

export { novoId };
