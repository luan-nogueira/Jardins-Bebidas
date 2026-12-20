"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Pencil } from "lucide-react";
import { Modal } from "@/components/ui";
import { DetalheVenda } from "@/components/DetalheVenda";
import { useDados } from "@/lib/store";
import { brl } from "@/lib/format";
import { diaMovimento, hojeMovimento, numeroVenda, totalVenda, vendaEmAberto } from "@/lib/vendas";
import { rotuloMesa } from "@/lib/pedidos";
import { nomePasta, salvarNomeEvento, useNomesEventos } from "@/lib/eventos";
import type { Venda } from "@/lib/types";

/** Mesma configuração da tela do garçom (engrenagem). */
const CHAVE_TOTAL_MESAS = "jardins:garcom-total-mesas";
const BISTRO = "Bistrô ";
/** Quantos dias pra trás aparecem como pasta. */
const DIAS_PASTAS = 15;

function lerTotalMesas() {
  try {
    const n = Number(localStorage.getItem(CHAVE_TOTAL_MESAS));
    return n >= 1 && n <= 500 ? n : 60;
  } catch {
    return 60;
  }
}

interface Pasta {
  dia: string;
  porMesa: Map<string, Venda[]>;
  abertas: number;
  fechadas: number;
  totalAberto: number;
  totalFechado: number;
}

/**
 * Mesas (venda interna) separadas por dia: cada dia é uma pasta com as
 * mesas 1..N. Mesa que não fechou fica "em aberto" na pasta do dia dela;
 * a pasta de hoje começa com todas livres.
 */
export function PastasMesas({ busca }: { busca: string }) {
  const router = useRouter();
  const { vendas } = useDados();
  const nomes = useNomesEventos();
  const hoje = hojeMovimento();
  const [totalMesas, setTotalMesas] = useState(60);
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set([hoje]));
  const [escolhendo, setEscolhendo] = useState<Venda[] | null>(null);
  const [vendo, setVendo] = useState<Venda | null>(null);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [nomeDigitado, setNomeDigitado] = useState("");

  useEffect(() => setTotalMesas(lerTotalMesas()), []);
  // Relógio pro "há quanto tempo a mesa está aberta" andar sozinho.
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const pastas = useMemo(() => {
    const mapa = new Map<string, Pasta>();
    const nova = (dia: string): Pasta => ({ dia, porMesa: new Map(), abertas: 0, fechadas: 0, totalAberto: 0, totalFechado: 0 });
    mapa.set(hoje, nova(hoje));
    for (const v of vendas) {
      if (v.tipo !== "COMANDA" || !v.mesa || v.status === "CANCELADA") continue;
      const dia = diaMovimento(v.abertaEm);
      const p = mapa.get(dia) ?? nova(dia);
      p.porMesa.set(v.mesa, [...(p.porMesa.get(v.mesa) ?? []), v]);
      if (v.status === "ABERTA") {
        p.abertas++;
        p.totalAberto += totalVenda(v);
      } else {
        p.fechadas++;
        p.totalFechado += totalVenda(v);
      }
      mapa.set(dia, p);
    }
    const limite = [...mapa.keys()].sort().reverse()[DIAS_PASTAS - 1] ?? "";
    return [...mapa.values()]
      // Pasta antiga só some se não tiver mesa em aberto.
      .filter((p) => p.dia >= limite || p.abertas > 0)
      .sort((a, b) => b.dia.localeCompare(a.dia));
  }, [vendas, hoje]);

  const termo = busca.trim().toLowerCase();
  const visiveis = termo
    ? pastas.filter(
        (p) =>
          nomePasta(p.dia, nomes).toLowerCase().includes(termo) ||
          [...p.porMesa.values()].some((l) => l.some((v) => v.clienteNome?.toLowerCase().includes(termo))),
      )
    : pastas;

  function alternar(dia: string) {
    setAbertas((s) => {
      const n = new Set(s);
      if (n.has(dia)) n.delete(dia);
      else n.add(dia);
      return n;
    });
  }

  function abrirComanda(v: Venda) {
    if (v.status === "ABERTA") router.push(`/admin/comandas/ver?id=${v.id}`);
    else setVendo(v);
  }

  function tocar(p: Pasta, mesa: string) {
    const lista = p.porMesa.get(mesa) ?? [];
    if (lista.length === 0) {
      // Mesa livre: só dá pra abrir na pasta de hoje (pelo app do garçom).
      if (p.dia === hoje) router.push(`/garcom?mesa=${encodeURIComponent(mesa)}`);
      return;
    }
    if (lista.length === 1) abrirComanda(lista[0]);
    else setEscolhendo(lista);
  }

  async function salvarNome() {
    if (!renomeando) return;
    await salvarNomeEvento(renomeando, nomeDigitado);
    setRenomeando(null);
  }

  return (
    <div className="mx-4 space-y-3 md:mx-6">
      {visiveis.map((p) => {
        const aberta = abertas.has(p.dia);
        const base = Array.from({ length: totalMesas }, (_, i) => String(i + 1));
        const usadas = [...p.porMesa.keys()];
        const extras = usadas
          .filter((m) => !m.startsWith(BISTRO) && !base.includes(m))
          .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
        const bistros = usadas
          .filter((m) => m.startsWith(BISTRO))
          .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
        const mesas = [...base, ...extras, ...bistros];
        return (
          <section key={p.dia} className="card overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => alternar(p.dia)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                aria-expanded={aberta}
              >
                <ChevronDown className={`h-4 w-4 shrink-0 transition ${aberta ? "" : "-rotate-90"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {nomePasta(p.dia, nomes)}
                    {p.dia === hoje && (
                      <span className="ml-2 rounded-full bg-acento/15 px-2 py-0.5 text-[11px] font-bold text-acento">
                        hoje
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-texto-suave">
                    {p.abertas > 0 && (
                      <strong className="text-amber-700 dark:text-amber-400">
                        Em aberto ({p.abertas}): {brl(p.totalAberto)} ·{" "}
                      </strong>
                    )}
                    Fechado ({p.fechadas}): {brl(p.totalFechado)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNomeDigitado(nomes[p.dia] ?? "");
                  setRenomeando(p.dia);
                }}
                className="btn-secundario px-2.5 py-1.5 text-xs"
                aria-label={`Nome do evento de ${nomePasta(p.dia, {})}`}
              >
                <Pencil className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{nomes[p.dia] ? "Renomear" : "Nome do evento"}</span>
              </button>
            </div>
            {aberta && (
              <ul className="grid grid-cols-5 gap-1.5 border-t border-borda p-3 sm:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12">
                {mesas.map((m) => {
                  const lista = p.porMesa.get(m) ?? [];
                  const emAberto = lista.some((v) => v.status === "ABERTA");
                  const aReceber = !emAberto && lista.some(vendaEmAberto);
                  const total = lista.reduce((s, v) => s + totalVenda(v), 0);
                  const clientes = [...new Set(lista.map((v) => v.clienteNome?.trim()).filter(Boolean))] as string[];
                  const primeiro = clientes[0]?.split(/\s+/)[0] ?? "";
                  const quem = clientes.length <= 1 ? primeiro : `${primeiro} +${clientes.length - 1}`;
                  const desde = lista.filter((v) => v.status === "ABERTA").reduce((min, v) => (v.abertaEm < min ? v.abertaEm : min), "~");
                  const horas = desde === "~" ? 0 : Math.floor((agora - new Date(desde).getTime()) / 3_600_000);
                  const tempo = horas < 1 ? "" : horas < 24 ? `${horas}h` : `${Math.floor(horas / 24)}d`;
                  const curto = m.startsWith(BISTRO) ? `B${m.slice(BISTRO.length)}` : m;
                  const cor = lista.length === 0
                    ? "bg-superficie-2 text-texto-suave"
                    : emAberto
                      ? "bg-amber-400 text-amber-950"
                      : aReceber
                        ? "bg-orange-200 text-orange-950 dark:bg-orange-900/50 dark:text-orange-100"
                        : "bg-emerald-500 text-white";
                  return (
                    <li key={m}>
                      <button
                        type="button"
                        onClick={() => tocar(p, m)}
                        disabled={lista.length === 0 && p.dia !== hoje}
                        className={`relative flex aspect-square w-full flex-col items-center justify-center rounded-lg px-0.5 transition active:scale-95 disabled:active:scale-100 ${cor}`}
                        aria-label={`${rotuloMesa(m)}: ${
                          lista.length === 0 ? "sem consumo" : emAberto ? "em aberto" : aReceber ? "fechada a receber" : "fechada"
                        }${quem ? `, ${clientes.join(", ")}` : ""}${tempo ? `, aberta há ${tempo}` : ""}`}
                        title={clientes.join(", ") || undefined}
                      >
                        <span className={`leading-none font-black tabular-nums ${curto.length > 3 ? "text-xs" : "text-lg"}`}>
                          {curto}
                        </span>
                        <span className="mt-0.5 w-full truncate text-center text-[10px] leading-tight font-semibold tabular-nums">
                          {lista.length === 0 ? "0" : brl(total).replace("R$", "").trim()}
                        </span>
                        {quem && (
                          <span className="w-full truncate text-center text-[10px] leading-tight font-medium opacity-90">{quem}</span>
                        )}
                        {tempo && (
                          <span
                            className={`absolute top-0.5 left-0.5 rounded px-1 text-[9px] leading-tight font-bold tabular-nums ${
                              horas >= 4 ? "bg-red-600 text-white" : "bg-black/15"
                            }`}
                          >
                            {tempo}
                          </span>
                        )}
                        {lista.length > 0 && !emAberto && !aReceber && <Check className="absolute top-0.5 right-0.5 h-3 w-3" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <div className="flex flex-wrap gap-3 px-1 pt-1 text-xs font-semibold text-texto-suave">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-superficie-2 ring-1 ring-borda" /> Sem consumo</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-400" /> Em aberto</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-500" /> Fechada</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-orange-200" /> Fechada a receber</span>
        <span className="flex items-center gap-1.5"><span className="rounded bg-red-600 px-1 text-[9px] font-bold text-white">4h</span> Aberta há 4 horas ou mais</span>
      </div>

      <Modal
        aberto={!!escolhendo}
        aoFechar={() => setEscolhendo(null)}
        titulo={escolhendo?.[0]?.mesa ? rotuloMesa(escolhendo[0].mesa) : "Comandas"}
      >
        <ul className="space-y-1.5">
          {escolhendo?.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => {
                  setEscolhendo(null);
                  abrirComanda(v);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-borda px-3 py-2.5 text-left text-sm hover:bg-superficie-2"
              >
                <span className="truncate font-semibold">
                  {v.clienteNome ?? numeroVenda(v.numero)}
                  <span className="ml-2 text-xs font-normal text-texto-suave">
                    {v.status === "ABERTA" ? "em aberto" : vendaEmAberto(v) ? "a receber" : "fechada"}
                  </span>
                </span>
                <span className="font-bold tabular-nums">{brl(totalVenda(v))}</span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>

      <Modal
        aberto={!!renomeando}
        aoFechar={() => setRenomeando(null)}
        titulo={renomeando ? `Evento de ${nomePasta(renomeando, {})}` : ""}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setRenomeando(null)}>
              Cancelar
            </button>
            <button className="btn-primario" onClick={salvarNome}>
              Salvar
            </button>
          </>
        }
      >
        <label className="mb-1.5 block text-xs font-bold text-texto-suave">Nome do evento (aparece na pasta e no app do garçom)</label>
        <input
          className="campo"
          placeholder="Ex.: Rick Rock"
          value={nomeDigitado}
          onChange={(e) => setNomeDigitado(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && salvarNome()}
          autoFocus
        />
      </Modal>

      {vendo && (
        <DetalheVenda venda={vendas.find((v) => v.id === vendo.id) ?? vendo} aoFechar={() => setVendo(null)} />
      )}
    </div>
  );
}
