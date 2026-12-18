"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  BellRing,
  ChefHat,
  CheckCheck,
  Minus,
  Plus,
  Receipt,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Cabecalho, Modal } from "@/components/ui";
import { Protegido } from "@/components/Protegido";
import { BotaoAbaterValor, BotaoPagarSeparado, ResumoConta } from "@/components/PagarSeparado";
import { BotaoAcertarDepois, BotaoNomeMesa } from "@/components/MesaCliente";
import { ListaItens, ModalPagamento, SeletorProdutos, novaVenda, useAcoesVenda } from "@/components/Vendas";
import {
  ChipPedido,
  LinhaItemPedido,
  ModalCancelarPedido,
  useAgora,
  useNomePessoa,
  useQuemSou,
  type AlvoCancelamento,
} from "@/components/Pedidos";
import { useDados, novoId } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { brl, horaBR } from "@/lib/format";
import { adicionarItem, adicionarMaco, diaMovimento, hojeMovimento, numeroVenda, pagoVenda, saldoVenda, totalVenda, unidadesVenda } from "@/lib/vendas";
import { nomePasta, useNomesEventos } from "@/lib/eventos";
import { comStatus, minutosDesde, nomeComanda, normalizarMesa, pedidoEmAndamento, rotuloMesa } from "@/lib/pedidos";
import { ROTULO_SETOR, type Pedido, type Produto, type SetorPedido, type Venda } from "@/lib/types";

export default function GarcomPage() {
  return (
    <Protegido chave="comandas">
      <Suspense>
        <GarcomInterno />
      </Suspense>
    </Protegido>
  );
}

function GarcomInterno() {
  const id = useSearchParams().get("id");
  return id ? <MesaAberta id={id} /> : <ListaMesas />;
}

/** Ordena "Mesa 2" antes de "Mesa 10"; comanda sem mesa vai pro fim. */
function compararMesa(a: Venda, b: Venda) {
  if (!a.mesa !== !b.mesa) return a.mesa ? -1 : 1;
  return (a.mesa ?? "").localeCompare(b.mesa ?? "", "pt-BR", { numeric: true }) || a.abertaEm.localeCompare(b.abertaEm);
}

/* ---------------------------------------------------------------------------
   Grade de mesas — verde livre, amarelo ocupada, azul com pedido pronto
   --------------------------------------------------------------------------- */

const CHAVE_TOTAL_MESAS = "jardins:garcom-total-mesas";

const CHAVE_TOTAL_BISTROS = "jardins:garcom-total-bistros";
const BISTRO = "Bistrô ";

function lerTotal(chave: string, padrao: number, min: number) {
  try {
    const v = localStorage.getItem(chave);
    const n = Number(v);
    return v !== null && n >= min && n <= 500 ? n : padrao;
  } catch {
    return padrao;
  }
}

function ListaMesas() {
  const router = useRouter();
  const mesaUrl = useSearchParams().get("mesa");
  const { vendas, pedidos, salvarVenda, proximoNumeroVenda } = useDados();
  const { usuario, ehGarcom } = useAuth();
  const quem = useQuemSou();
  const agora = useAgora();
  const [totalMesas, setTotalMesas] = useState(60);
  const [totalBistros, setTotalBistros] = useState(20);
  const [configurando, setConfigurando] = useState(false);
  const [totalDigitado, setTotalDigitado] = useState("");
  const [bistrosDigitado, setBistrosDigitado] = useState("");
  const [abrindo, setAbrindo] = useState(false);
  const [mesa, setMesa] = useState("");
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setTotalMesas(lerTotal(CHAVE_TOTAL_MESAS, 60, 1));
    setTotalBistros(lerTotal(CHAVE_TOTAL_BISTROS, 20, 0));
  }, []);

  // Vindo de "Outra comanda nesta mesa": já abre a janela com a mesa preenchida.
  useEffect(() => {
    if (!mesaUrl) return;
    setMesa(mesaUrl);
    setNome("");
    setAbrindo(true);
    router.replace("/garcom");
  }, [mesaUrl, router]);

  // Cada dia é uma pasta: a grade mostra só as mesas abertas hoje (dia de
  // movimento, vira às 6h). Mesa que ficou aberta de outro dia não ocupa a
  // de hoje — fica na lista "De outros dias" até alguém fechar.
  const hoje = hojeMovimento();
  const nomes = useNomesEventos();
  const todasAbertas = useMemo(
    () => vendas.filter((v) => v.tipo === "COMANDA" && v.status === "ABERTA").sort(compararMesa),
    [vendas],
  );
  const abertas = useMemo(
    () => todasAbertas.filter((v) => !v.mesa || diaMovimento(v.abertaEm) === hoje),
    [todasAbertas, hoje],
  );
  const deOutrosDias = useMemo(
    () => todasAbertas.filter((v) => v.mesa && diaMovimento(v.abertaEm) !== hoje).sort((a, b) => b.abertaEm.localeCompare(a.abertaEm)),
    [todasAbertas, hoje],
  );
  // Uma mesa pode ter várias comandas (ex.: "Mesa 6 · Fulano" e "Mesa 6 · Ciclano").
  const porMesa = useMemo(() => {
    const m = new Map<string, Venda[]>();
    for (const v of abertas) if (v.mesa) m.set(v.mesa, [...(m.get(v.mesa) ?? []), v]);
    return m;
  }, [abertas]);
  // 1..N, mais qualquer mesa aberta fora disso (ex.: "50", "Varanda").
  // Bistrôs ("Bistrô 1".."Bistrô N") ficam numa grade à parte.
  const { numeros, bistros } = useMemo(() => {
    const base = Array.from({ length: totalMesas }, (_, i) => String(i + 1));
    const baseB = Array.from({ length: totalBistros }, (_, i) => `${BISTRO}${i + 1}`);
    const abertasK = [...porMesa.keys()];
    const extras = abertasK.filter((m) => !m.startsWith(BISTRO) && !base.includes(m));
    const extrasB = abertasK.filter((m) => m.startsWith(BISTRO) && !baseB.includes(m));
    return { numeros: [...base, ...extras], bistros: [...baseB, ...extrasB] };
  }, [totalMesas, totalBistros, porMesa]);
  const semMesa = abertas.filter((v) => !v.mesa);
  const mesaFinal = normalizarMesa(mesa);
  const jaAbertas = mesaFinal ? (porMesa.get(mesaFinal) ?? []) : [];
  const faltaNome = jaAbertas.length > 0 && !nome.trim();
  const prontosTotal = pedidos.filter((p) => p.status === "PRONTO").length;

  function tocar(numero: string) {
    const lista = porMesa.get(numero) ?? [];
    if (lista.length === 1) {
      router.push(`/garcom?id=${lista[0].id}`);
      return;
    }
    setMesa(numero);
    setNome("");
    setAbrindo(true);
  }

  async function abrir() {
    if (!mesaFinal || faltaNome) return;
    setSalvando(true);
    try {
      const comanda = novaVenda(
        {
          tipo: "COMANDA",
          itens: [],
          mesa: mesaFinal,
          clienteNome: nome.trim() || undefined,
          garcom: quem,
          operador: usuario?.email ?? undefined,
        },
        proximoNumeroVenda(),
      );
      await salvarVenda(comanda);
      setAbrindo(false);
      setMesa("");
      setNome("");
      router.push(`/garcom?id=${comanda.id}`);
    } finally {
      setSalvando(false);
    }
  }

  function salvarTotal() {
    const n = Math.round(Number(totalDigitado));
    const b = Math.round(Number(bistrosDigitado || 0));
    if (!(n >= 1 && n <= 500) || !(b >= 0 && b <= 500)) return;
    setTotalMesas(n);
    setTotalBistros(b);
    try {
      localStorage.setItem(CHAVE_TOTAL_MESAS, String(n));
      localStorage.setItem(CHAVE_TOTAL_BISTROS, String(b));
    } catch {
      // sem armazenamento: vale só até recarregar
    }
    setConfigurando(false);
  }

  function grade(lista_: string[]) {
    return (
          <ul className="mx-4 grid grid-cols-4 gap-2 sm:grid-cols-6 md:mx-6 lg:grid-cols-8 xl:grid-cols-10">
            {lista_.map((n) => {
              const lista = porMesa.get(n) ?? [];
              const curto = n.startsWith(BISTRO) ? `B${n.slice(BISTRO.length)}` : n;
              const nomeM = rotuloMesa(n);
              const v = lista[0];
              const varias = lista.length > 1;
              const ids = new Set(lista.map((x) => x.id));
              const dela = pedidos.filter((p) => ids.has(p.vendaId));
              const totalMesa = lista.reduce((t, x) => t + totalVenda(x), 0);
              const prontos = dela.filter((p) => p.status === "PRONTO").length;
              const naCozinha = dela.some((p) => p.status === "NOVO" || p.status === "PREPARANDO");
              const cor = !v
                ? "bg-emerald-500 text-white hover:bg-emerald-600"
                : prontos > 0
                  ? "animate-pulse bg-sky-500 text-white ring-4 ring-sky-400/40"
                  : "bg-amber-400 text-amber-950 hover:bg-amber-300";
              return (
                <li key={n}>
                  <button
                    onClick={() => tocar(n)}
                    className={`relative flex aspect-square w-full flex-col items-center justify-center rounded-xl px-1 shadow-sm transition active:scale-95 ${cor}`}
                    aria-label={
                      varias
                        ? `${nomeM}, ${lista.length} comandas`
                        : v
                          ? `${nomeM}, ocupada${v.clienteNome ? ` por ${v.clienteNome}` : ""}`
                          : `${nomeM}, livre`
                    }
                  >
                    <span className={`leading-none font-black tabular-nums ${curto.length > 3 ? "text-sm" : "text-2xl"}`}>{curto}</span>
                    {varias ? (
                      <>
                        <span className="mt-1 w-full truncate text-center text-[11px] leading-tight font-bold">
                          {lista.length} comandas
                        </span>
                        <span className="text-[10px] leading-tight font-semibold tabular-nums opacity-80">{brl(totalMesa)}</span>
                      </>
                    ) : v && (
                      <>
                        <span className="mt-1 w-full truncate text-center text-[11px] leading-tight font-bold">
                          {v.clienteNome ?? brl(totalVenda(v))}
                        </span>
                        {v.clienteNome && (
                          <span className="text-[10px] leading-tight font-semibold tabular-nums opacity-80">
                            {brl(totalVenda(v))}
                          </span>
                        )}
                      </>
                    )}
                    {prontos > 0 && <BellRing className="absolute top-1 right-1 h-3.5 w-3.5" />}
                    {!prontos && naCozinha && <ChefHat className="absolute top-1 right-1 h-3.5 w-3.5 opacity-70" />}
                  </button>
                </li>
              );
            })}
          </ul>
    );
  }

  return (
    <>
      <Cabecalho
        titulo={nomes[hoje] ? `Mesas · ${nomes[hoje]}` : "Mesas"}
        subtitulo={
          prontosTotal > 0 ? (
            <span className="font-bold text-sky-600 dark:text-sky-400">
              {prontosTotal} pedido(s) pronto(s) esperando pra levar
            </span>
          ) : (
            `${nomePasta(hoje, {})} · ${abertas.filter((v) => v.mesa).length} ocupada(s) · toque numa mesa`
          )
        }
        acao={
          <div className="flex gap-2">
            <button
              className="btn-secundario px-3"
              onClick={() => {
                setTotalDigitado(String(totalMesas));
                setBistrosDigitado(String(totalBistros));
                setConfigurando(true);
              }}
              aria-label="Quantidade de mesas"
              title="Quantidade de mesas"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            <button
              className="btn-primario"
              onClick={() => {
                setMesa("");
                setNome("");
                setAbrindo(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Outra
            </button>
          </div>
        }
      />

      <div className="mx-4 mb-3 flex flex-wrap gap-3 text-xs font-semibold text-texto-suave md:mx-6">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-emerald-500" /> Livre
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-amber-400" /> Ocupada
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-sky-500" /> Pedido pronto
        </span>
      </div>

      {bistros.length > 0 && <h2 className="mx-4 mb-2 text-sm font-bold md:mx-6">Mesas</h2>}
      {grade(numeros)}
      {bistros.length > 0 && (
        <>
          <h2 className="mx-4 mt-5 mb-2 text-sm font-bold md:mx-6">Bistrôs</h2>
          {grade(bistros)}
        </>
      )}

      {deOutrosDias.length > 0 && (
        <div className="mx-4 mt-6 md:mx-6">
          <h2 className="mb-2 text-sm font-bold text-amber-700 dark:text-amber-400">
            De outros dias, ainda em aberto ({deOutrosDias.length})
          </h2>
          <ul className="card divide-y divide-borda overflow-hidden">
            {deOutrosDias.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/garcom?id=${v.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition hover:bg-superficie-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{nomeComanda(v)}</span>
                    <span className="block text-xs text-texto-suave">
                      {nomePasta(diaMovimento(v.abertaEm), nomes)} · {unidadesVenda(v)} itens
                    </span>
                  </span>
                  <span className="font-bold tabular-nums">{brl(totalVenda(v))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Garçom não vê as comandas sem mesa (fiado, consumo da loja etc.). */}
      {!ehGarcom && semMesa.length > 0 && (
        <div className="mx-4 mt-6 md:mx-6">
          <h2 className="mb-2 text-sm font-bold">Comandas sem mesa</h2>
          <ul className="card divide-y divide-borda overflow-hidden">
            {semMesa.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/garcom?id=${v.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition hover:bg-superficie-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{nomeComanda(v)}</span>
                    <span className="block text-xs text-texto-suave">
                      {numeroVenda(v.numero)} · {unidadesVenda(v)} itens · há {minutosDesde(v.abertaEm, agora)} min
                    </span>
                  </span>
                  <span className="font-bold tabular-nums">{brl(totalVenda(v))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal
        aberto={abrindo}
        aoFechar={() => setAbrindo(false)}
        titulo={jaAbertas.length > 0 ? rotuloMesa(mesaFinal) : mesaFinal ? `Abrir ${rotuloMesa(mesaFinal).toLowerCase()}` : "Abrir mesa"}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setAbrindo(false)}>
              Cancelar
            </button>
            <button className="btn-primario" disabled={!mesaFinal || faltaNome || salvando} onClick={abrir}>
              {jaAbertas.length > 0 ? "Abrir outra comanda" : "Abrir mesa"}
            </button>
          </>
        }
      >
        <label className="mb-1.5 block text-xs font-bold text-texto-suave">Número da mesa / comanda</label>
        <input
          className="campo text-center text-2xl font-black"
          inputMode="numeric"
          placeholder="Ex.: 5"
          value={mesa}
          onChange={(e) => setMesa(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && abrir()}
        />
        {jaAbertas.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-bold text-texto-suave">Já aberta nesta mesa — toque pra entrar:</p>
            <ul className="space-y-1.5">
              {jaAbertas.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => router.push(`/garcom?id=${v.id}`)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-borda px-3 py-2.5 text-left text-sm hover:bg-superficie-2"
                  >
                    <span className="truncate font-semibold">{v.clienteNome ?? numeroVenda(v.numero)}</span>
                    <span className="font-bold tabular-nums">{brl(totalVenda(v))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <label className="mt-4 mb-1.5 block text-xs font-bold text-texto-suave">
          {jaAbertas.length > 0 ? "Ou abra outra comanda nesta mesa — nome da pessoa" : "Nome do cliente (opcional)"}
        </label>
        <input
          className="campo"
          placeholder="Ex.: Fábio"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && abrir()}
        />
        <p className="mt-3 text-xs text-texto-suave">
          Mesa sem cliente cadastrado paga na hora, ao fechar a conta.
        </p>
      </Modal>

      <Modal
        aberto={configurando}
        aoFechar={() => setConfigurando(false)}
        titulo="Quantidade de mesas e bistrôs"
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setConfigurando(false)}>
              Cancelar
            </button>
            <button className="btn-primario" onClick={salvarTotal}>
              Salvar
            </button>
          </>
        }
      >
        <label className="mb-1.5 block text-xs font-bold text-texto-suave">Mesas</label>
        <input
          className="campo text-center text-2xl font-black"
          inputMode="numeric"
          value={totalDigitado}
          onChange={(e) => setTotalDigitado(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && salvarTotal()}
        />
        <label className="mt-3 mb-1.5 block text-xs font-bold text-texto-suave">Bistrôs</label>
        <input
          className="campo text-center text-2xl font-black"
          inputMode="numeric"
          aria-label="Bistrôs"
          value={bistrosDigitado}
          onChange={(e) => setBistrosDigitado(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && salvarTotal()}
        />
        <p className="mt-2 text-xs text-texto-suave">
          Quantos quadradinhos aparecem em cada grade (bistrôs: 0 esconde). Vale pra este aparelho.
        </p>
      </Modal>
    </>
  );
}

/* ---------------------------------------------------------------------------
   Uma mesa: pedidos, novo pedido e conta
   --------------------------------------------------------------------------- */

interface Linha {
  chave: string;
  produto: Produto;
  qtd: number;
  obs: string;
  /** Cigarro: true = maço, false = unidade. */
  maco?: boolean;
}

function MesaAberta({ id }: { id: string }) {
  const router = useRouter();
  const { vendas, vendaPorId, pedidos, salvarPedido, salvarVenda, carregando } = useDados();
  const { finalizar, cancelar } = useAcoesVenda();
  const { permissoes, ehGarcom } = useAuth();
  const quem = useQuemSou();
  const nomePessoa = useNomePessoa();
  const agora = useAgora();
  const venda = vendaPorId(id);

  const [montando, setMontando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const [carrinho, setCarrinho] = useState<Linha[]>([]);
  const [obsGeral, setObsGeral] = useState("");
  // "CONTA" = só lança na comanda, sem mandar pedido pra cozinha/churrasqueira.
  const [setor, setSetor] = useState<SetorPedido | "CONTA">("CONTA");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [cancelandoPedido, setCancelandoPedido] = useState<AlvoCancelamento | null>(null);
  const [fechando, setFechando] = useState(false);
  const [cancelandoMesa, setCancelandoMesa] = useState(false);
  const [motivoMesa, setMotivoMesa] = useState("");
  const [vendoConta, setVendoConta] = useState(false);
  const [trocandoMesa, setTrocandoMesa] = useState(false);
  const [novaMesa, setNovaMesa] = useState("");
  const [movendo, setMovendo] = useState(false);

  const daMesa = useMemo(
    () => pedidos.filter((p) => p.vendaId === id).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    [pedidos, id],
  );

  if (carregando) return <p className="p-6 text-sm text-texto-suave">Carregando…</p>;
  if (!venda || venda.status !== "ABERTA") {
    return (
      <div className="p-6">
        <p className="font-semibold">{venda ? "Essa mesa já foi fechada." : "Mesa não encontrada."}</p>
        <Link href="/garcom" className="text-sm text-acento">
          Voltar pras mesas
        </Link>
      </div>
    );
  }

  const c: Venda = venda;
  const total = totalVenda(c);
  const pago = pagoVenda(c);
  const falta = saldoVenda(c);
  const qtdCarrinho = carrinho.reduce((s, l) => s + l.qtd, 0);
  const emAndamento = daMesa.filter((p) => p.status === "NOVO" || p.status === "PREPARANDO").length;

  function colocar(p: Produto, qtd = 1, maco = false) {
    setCarrinho((atual) => {
      const i = atual.findIndex((l) => l.produto.id === p.id && l.produto.precoUn === p.precoUn && !l.obs && !!l.maco === maco);
      if (i >= 0) return atual.map((l, j) => (j === i ? { ...l, qtd: l.qtd + qtd } : l));
      return [...atual, { chave: novoId(), produto: p, qtd, obs: "", maco }];
    });
  }

  function mudarLinha(chave: string, campos: Partial<Linha>) {
    setCarrinho((atual) =>
      atual.map((l) => (l.chave === chave ? { ...l, ...campos } : l)).filter((l) => l.qtd > 0),
    );
  }

  async function enviar() {
    if (carrinho.length === 0) return;
    setEnviando(true);
    try {
      const agoraIso = new Date().toISOString();
      const pedido: Pedido = {
        id: novoId(),
        vendaId: c.id,
        comandaNumero: c.numero,
        sequencia: daMesa.length + 1,
        mesa: c.mesa,
        clienteNome: c.clienteNome,
        garcom: quem,
        itens: carrinho.map((l) => ({
          produtoId: l.produto.id,
          nome: l.maco ? `${l.produto.nome} (maço)` : l.produto.nome,
          categoria: l.produto.categoria || "Sem categoria",
          qtd: l.qtd,
          ...(l.maco && { fator: l.produto.unPorCaixa }),
          obs: l.obs.trim() || undefined,
        })),
        obs: obsGeral.trim() || undefined,
        ...(setor === "CHURRASQUEIRA" && { setor }),
        status: "NOVO",
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      };
      let itens = (vendaPorId(c.id) ?? c).itens;
      for (const l of carrinho)
        itens = l.maco ? adicionarMaco(itens, l.produto, l.qtd) : adicionarItem(itens, l.produto, l.qtd, !!c.retirada);
      if (setor !== "CONTA") await salvarPedido(pedido);
      await salvarVenda({ ...(vendaPorId(c.id) ?? c), itens, atualizadoEm: agoraIso });
      setCarrinho([]);
      setObsGeral("");
      setSetor("CONTA");
      setRevisando(false);
      setMontando(false);
      setAviso(
        setor === "CONTA"
          ? "Itens lançados na conta"
          : `Pedido ${pedido.sequencia} enviado pra ${setor === "CHURRASQUEIRA" ? "churrasqueira" : "cozinha"}`,
      );
      setTimeout(() => setAviso(""), 3000);
    } finally {
      setEnviando(false);
    }
  }

  // Quem já está na mesa de destino (agora a mesa pode ter várias comandas).
  const destino = normalizarMesa(novaMesa);
  const noDestino = destino
    ? vendas.filter(
        (v) =>
          v.tipo === "COMANDA" &&
          v.status === "ABERTA" &&
          v.mesa === destino &&
          v.id !== c.id &&
          diaMovimento(v.abertaEm) === hojeMovimento(),
      )
    : [];

  async function trocarMesa() {
    if (!destino || destino === c.mesa) return;
    setMovendo(true);
    try {
      await salvarVenda({ ...(vendaPorId(c.id) ?? c), mesa: destino, atualizadoEm: new Date().toISOString() });
      // Pedidos ainda na cozinha passam a mostrar a mesa nova.
      for (const p of daMesa.filter(pedidoEmAndamento)) await salvarPedido({ ...p, mesa: destino });
      setTrocandoMesa(false);
      setAviso(`Comanda passou pra ${rotuloMesa(destino).toLowerCase()}`);
      setTimeout(() => setAviso(""), 3000);
    } finally {
      setMovendo(false);
    }
  }

  async function cancelarMesa() {
    if (!motivoMesa.trim()) return;
    const atual = vendaPorId(c.id) ?? c;
    for (const p of daMesa.filter(pedidoEmAndamento)) {
      await salvarPedido({
        ...comStatus(p, "CANCELADO"),
        itens: p.itens.map((it) =>
          it.cancelado
            ? it
            : { ...it, cancelado: true, motivoCancelamento: motivoMesa.trim(), canceladoEm: new Date().toISOString(), canceladoPor: quem },
        ),
        motivoCancelamento: motivoMesa.trim(),
        canceladoPor: quem,
      });
    }
    await cancelar({ ...atual, obs: [atual.obs, `Cancelada por ${quem}: ${motivoMesa.trim()}`].filter(Boolean).join(" · ") });
    router.push("/garcom");
  }

  return (
    <>
      {aviso && (
        <div className="animate-toast fixed inset-x-4 top-16 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xl md:top-6">
          <Send className="h-4 w-4" />
          {aviso}
        </div>
      )}

      <div className="flex items-center gap-3 px-4 pt-5 pb-3 md:px-6 md:pt-8">
        <button
          onClick={() => (montando ? setMontando(false) : router.push("/garcom"))}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-borda hover:bg-superficie-2"
          aria-label="Voltar"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-black md:text-2xl">{nomeComanda(c)}</h1>
          <p className="text-xs text-texto-suave">
            {numeroVenda(c.numero)} · aberta {horaBR(c.abertaEm)}
            {c.garcom ? ` · ${nomePessoa(c.garcom)}` : ""}
          </p>
        </div>
        <button className="shrink-0 text-right" onClick={() => setVendoConta(true)}>
          <p className="text-[11px] font-bold text-texto-suave uppercase">Conta</p>
          <p className="text-xl font-black text-acento tabular-nums">{brl(total)}</p>
        </button>
      </div>

      {montando ? (
        <div className="px-4 pb-24 md:px-6">
          <p className="mb-2 text-sm font-bold">Toque nos produtos do novo pedido</p>
          <SeletorProdutos
            aoEscolher={(p, qtd) => colocar(p, qtd)}
            aoEscolherMaco={(p) => colocar(p, 1, true)}
            retirada={!!c.retirada}
          />
          <div className="fixed inset-x-3 bottom-4 z-20 mx-auto flex max-w-3xl items-center gap-2 pb-[env(safe-area-inset-bottom)]">
            <button
              className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-borda bg-superficie shadow-xl"
              onClick={() => {
                setCarrinho([]);
                setMontando(false);
              }}
              aria-label="Desistir do pedido"
            >
              <X className="h-5 w-5" />
            </button>
            <button
              disabled={qtdCarrinho === 0}
              onClick={() => setRevisando(true)}
              className="flex h-14 flex-1 items-center gap-3 rounded-2xl bg-acento px-4 text-acento-texto shadow-xl transition disabled:opacity-50"
            >
              <span className="grid h-8 min-w-8 place-items-center rounded-full bg-black/20 px-2 text-sm font-black tabular-nums">
                {qtdCarrinho}
              </span>
              <span className="flex-1 text-left font-bold">Revisar e enviar</span>
              <Send className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 px-4 md:px-6 xl:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-3">
            <button className="btn-primario w-full py-4 text-base" onClick={() => setMontando(true)}>
              <Plus className="h-5 w-5" />
              Novo pedido
            </button>

            {daMesa.length === 0 ? (
              <p className="card px-4 py-10 text-center text-sm text-texto-suave">
                Nenhum pedido ainda. Toque em “Novo pedido” pra lançar.
              </p>
            ) : (
              daMesa.map((p) => {
                const min = minutosDesde(p.criadoEm, agora);
                const podeMexer = p.status !== "CANCELADO" && p.status !== "ENTREGUE";
                return (
                  <div
                    key={p.id}
                    className={`card p-4 ${p.status === "PRONTO" ? "border-emerald-400 ring-4 ring-emerald-400/20" : ""} ${
                      p.status === "CANCELADO" || p.status === "ENTREGUE" ? "opacity-70" : ""
                    }`}
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <p className="font-bold">Pedido {p.sequencia}</p>
                      <ChipPedido status={p.status} setor={p.setor} />
                      <span className="ml-auto text-xs text-texto-suave tabular-nums">
                        {horaBR(p.criadoEm)}
                        {pedidoEmAndamento(p) && ` · ${min} min`}
                      </span>
                    </div>
                    <ul className="divide-y divide-borda">
                      {p.itens.map((it, i) => (
                        <LinhaItemPedido
                          key={i}
                          item={it}
                          aoCancelar={podeMexer ? () => setCancelandoPedido({ pedido: p, indice: i }) : undefined}
                        />
                      ))}
                    </ul>
                    {p.obs && <p className="mt-2 text-xs text-texto-suave">Obs.: {p.obs}</p>}
                    {p.status === "CANCELADO" && p.motivoCancelamento && (
                      <p className="mt-2 text-xs font-semibold text-red-600 dark:text-red-400">
                        Pedido cancelado — {p.motivoCancelamento}
                      </p>
                    )}
                    {podeMexer && (p.status === "PRONTO" || !ehGarcom) && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-borda pt-3">
                        {p.status === "PRONTO" && (
                          <button className="btn-primario flex-1" onClick={() => salvarPedido(comStatus(p, "ENTREGUE"))}>
                            <CheckCheck className="h-4 w-4" />
                            Levei pra mesa
                          </button>
                        )}
                        {/* Garçom só cancela item por item; pedido inteiro é com o caixa. */}
                        {!ehGarcom && (
                          <button
                            className="btn-fantasma text-xs text-red-600 dark:text-red-400"
                            onClick={() => setCancelandoPedido({ pedido: p })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Cancelar pedido
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <aside>
            <div className="card sticky top-4 space-y-3 p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-texto-suave">
                  {pago > 0 ? "Falta pagar" : `${unidadesVenda(c)} itens na conta`}
                </span>
                <span className="text-2xl font-black text-acento tabular-nums">{brl(pago > 0 ? Math.max(0, falta) : total)}</span>
              </div>
              <ResumoConta venda={c} />
              {emAndamento > 0 && (
                <p className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                  {emAndamento} pedido(s) ainda na cozinha.
                </p>
              )}
              <button className="btn-secundario w-full" onClick={() => setVendoConta(true)}>
                <Receipt className="h-4 w-4" />
                Ver conta
              </button>
              {c.mesa && (
                <Link href={`/garcom?mesa=${encodeURIComponent(c.mesa)}`} className="btn-secundario w-full">
                  <Plus className="h-4 w-4" />
                  Outra comanda nesta mesa
                </Link>
              )}
              <button
                className="btn-secundario w-full"
                onClick={() => {
                  setNovaMesa("");
                  setTrocandoMesa(true);
                }}
              >
                <ArrowLeftRight className="h-4 w-4" />
                Trocar de mesa
              </button>
              <BotaoNomeMesa venda={c} />
              <BotaoPagarSeparado
                venda={c}
                aoPagar={(v) => {
                  setAviso(`Recebido ${brl(totalVenda(v))} separado`);
                  setTimeout(() => setAviso(""), 3000);
                }}
              />
              <BotaoAbaterValor
                venda={c}
                aoPagar={(v) => {
                  setAviso(`Abatido ${brl(v)} da conta`);
                  setTimeout(() => setAviso(""), 3000);
                }}
              />
              <button className="btn-primario w-full" disabled={c.itens.length === 0} onClick={() => setFechando(true)}>
                Fechar conta
              </button>
              {!ehGarcom && <BotaoAcertarDepois venda={c} aoConcluir={() => router.push("/garcom")} />}
              {permissoes.excluir && !ehGarcom && (
                <button
                  type="button"
                  className="flex w-full items-center justify-center gap-1.5 border-t border-borda pt-3 text-xs font-semibold text-red-600 transition hover:text-red-700 dark:text-red-400"
                  onClick={() => setCancelandoMesa(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Cancelar mesa inteira
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Revisar o pedido antes de mandar: quantidade e observação por item */}
      <Modal
        aberto={revisando}
        aoFechar={() => setRevisando(false)}
        titulo={`Novo pedido · ${nomeComanda(c)}`}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setRevisando(false)}>
              Adicionar mais
            </button>
            <button className="btn-primario" disabled={enviando || carrinho.length === 0} onClick={enviar}>
              <Send className="h-4 w-4" />
              {setor === "CONTA" ? "Salvar na conta" : setor === "CHURRASQUEIRA" ? "Enviar pra churrasqueira" : "Enviar pra cozinha"}
            </button>
          </>
        }
      >
        <p className="mb-1.5 text-xs font-bold text-texto-suave">Enviar para</p>
        <div className="mb-1 grid grid-cols-2 gap-1 rounded-xl bg-superficie-2 p-1" role="group" aria-label="Enviar para">
          {(["CONTA", "COZINHA"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={setor === s}
              onClick={() => setSetor(s)}
              className={`rounded-lg py-2 text-sm font-bold transition ${setor === s ? "bg-superficie shadow-sm" : "text-texto-suave"}`}
            >
              {s === "CONTA" ? "Só na conta" : ROTULO_SETOR[s]}
            </button>
          ))}
        </div>
        <p className="mb-4 text-xs text-texto-suave">
          {setor === "CONTA"
            ? "Os itens entram na conta da mesa, sem pedido pra cozinha (ex.: bebida pega no balcão)."
            : "\u00a0"}
        </p>
        <ul className="space-y-3">
          {carrinho.map((l) => (
            <li key={l.chave} className="rounded-xl border border-borda p-3">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate font-semibold">
                  {l.produto.nome}
                  {l.maco && <span className="text-acento"> (maço)</span>}
                </p>
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-borda"
                  onClick={() => mudarLinha(l.chave, { qtd: l.qtd - 1 })}
                  aria-label="Menos"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-7 text-center font-black tabular-nums">{l.qtd}</span>
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-borda"
                  onClick={() => mudarLinha(l.chave, { qtd: l.qtd + 1 })}
                  aria-label="Mais"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <input
                className="campo mt-2 py-2 text-sm"
                placeholder="Observação (sem gelo, bem passado…)"
                value={l.obs}
                onChange={(e) => mudarLinha(l.chave, { obs: e.target.value })}
              />
            </li>
          ))}
        </ul>
        <label className="mt-4 mb-1.5 block text-xs font-bold text-texto-suave">Observação do pedido</label>
        <input
          className="campo"
          placeholder="Ex.: servir junto com a porção"
          value={obsGeral}
          onChange={(e) => setObsGeral(e.target.value)}
        />
      </Modal>

      <Modal aberto={vendoConta} aoFechar={() => setVendoConta(false)} titulo={`Conta · ${nomeComanda(c)}`}>
        <ListaItens itens={c.itens} somenteLeitura lancamentos={c.lancamentos ?? []} />
        <div className="mt-3 flex items-baseline justify-between border-t border-borda pt-3">
          <span className="text-sm text-texto-suave">{pago > 0 ? "Falta pagar" : "Total"}</span>
          <span className="text-2xl font-black text-acento tabular-nums">{brl(pago > 0 ? Math.max(0, falta) : total)}</span>
        </div>
        <div className="mt-3">
          <ResumoConta venda={c} />
        </div>
      </Modal>

      <ModalCancelarPedido alvo={cancelandoPedido} aoFechar={() => setCancelandoPedido(null)} />

      <Modal
        aberto={trocandoMesa}
        aoFechar={() => setTrocandoMesa(false)}
        titulo={`Trocar de mesa · ${nomeComanda(c)}`}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setTrocandoMesa(false)}>
              Cancelar
            </button>
            <button className="btn-primario" disabled={!destino || destino === c.mesa || movendo} onClick={trocarMesa}>
              {movendo ? "Trocando…" : destino ? `Passar pra ${rotuloMesa(destino).toLowerCase()}` : "Trocar"}
            </button>
          </>
        }
      >
        <label className="mb-1.5 block text-xs font-bold text-texto-suave" htmlFor="nova-mesa">
          Pra qual mesa? (bistrô: B1, B2…)
        </label>
        <input
          id="nova-mesa"
          className="campo text-center text-2xl font-black"
          placeholder="Ex.: 12 ou B3"
          value={novaMesa}
          onChange={(e) => setNovaMesa(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && trocarMesa()}
        />
        <p className="mt-3 text-xs text-texto-suave">
          A conta, os pedidos e o que já foi pago vão junto. Os pedidos na cozinha passam a mostrar a mesa nova.
        </p>
        {noDestino.length > 0 && (
          <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
            {rotuloMesa(destino)} já tem comanda ({noDestino.map((v) => v.clienteNome ?? numeroVenda(v.numero)).join(", ")}). Esta vai
            pra lá como uma comanda separada.
          </p>
        )}
      </Modal>

      <ModalPagamento
        aberto={fechando}
        titulo={`Fechar conta · ${nomeComanda(c)}`}
        aPagar={Math.max(0, saldoVenda(vendaPorId(c.id) ?? c))}
        permitePrazo={!!c.clienteId}
        clienteId={c.clienteId}
        textoConfirmar="Fechar conta"
        aoFechar={() => setFechando(false)}
        aoConfirmar={async (r) => {
          await finalizar(vendaPorId(c.id) ?? c, r);
          setFechando(false);
          router.push("/garcom");
        }}
      />

      <Modal
        aberto={cancelandoMesa}
        aoFechar={() => setCancelandoMesa(false)}
        titulo="Cancelar mesa inteira"
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setCancelandoMesa(false)}>
              Voltar
            </button>
            <button className="btn-perigo" disabled={!motivoMesa.trim()} onClick={cancelarMesa}>
              <Trash2 className="h-4 w-4" />
              Cancelar mesa
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-texto-suave">
          A conta de <strong className="text-texto">{nomeComanda(c)}</strong> ({brl(total)}) é cancelada e os
          pedidos que ainda estão na cozinha também. Fica no histórico com o motivo.
          {pago > 0 && (
            <strong className="mt-2 block text-red-600 dark:text-red-400">
              Atenção: já foram recebidos {brl(pago)} nessa mesa — cancelando, esse valor sai do caixa.
            </strong>
          )}
        </p>
        <input
          className="campo"
          placeholder="Motivo do cancelamento"
          value={motivoMesa}
          onChange={(e) => setMotivoMesa(e.target.value)}
        />
      </Modal>
    </>
  );
}
