"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Search, X } from "lucide-react";
import { Modal } from "@/components/ui";
import { useQuemSou } from "@/components/Pedidos";
import { useDados, novoId } from "@/lib/store";
import { hojeISO, normalizar, num } from "@/lib/format";
import { imprimirCupom } from "@/lib/imprimirCupom";
import type { EstoqueMovimento, MotivoConsumo, Produto } from "@/lib/types";

export const ROTULO_MOTIVO: Record<MotivoConsumo, string> = {
  EQUIPE: "Consumo da equipe",
  CORTESIA: "Cortesia",
};

/** Espetinhos aparecem já na tela; o resto se acha pela busca. */
const ESPETINHO = /espet|salsich|kafta|cofril/;
function ehEspetinho(p: Produto) {
  return ESPETINHO.test(normalizar(p.nome)) || ESPETINHO.test(normalizar(p.categoria ?? ""));
}

/** Uma ficha impressa: o que a pessoa pegou (agora) ou o resumo do período. */
export interface Ficha {
  chave: string;
  motivo: MotivoConsumo;
  pessoa: string;
  /** Linhas da ficha. Com `data`, sai a data na frente (resumo do período). */
  linhas: { nome: string; qtd: number; data?: string }[];
  /** Texto de baixo: "Lançado por X em 16/12 18:10" ou "Período: 01/12 a 16/12". */
  rodape: string;
}

const LINHA = "- - - - - - - - - - - - - - - - - - - - -";

function FichaUnica({ ficha }: { ficha: Ficha }) {
  const total = ficha.linhas.reduce((s, l) => s + l.qtd, 0);
  return (
    <div
      style={{
        width: "72mm",
        padding: "3mm 3mm 8mm",
        fontFamily: "'Courier New', Courier, monospace",
        fontWeight: 700,
        color: "#000",
        background: "#fff",
        breakAfter: "page",
        lineHeight: 1.25,
      }}
    >
      <p style={{ textAlign: "center", fontSize: "11pt" }}>JARDINS BEBIDAS</p>
      <p style={{ textAlign: "center", fontSize: "12pt", background: "#000", color: "#fff", padding: "1mm 0" }}>
        {ROTULO_MOTIVO[ficha.motivo].toUpperCase()}
      </p>
      <p style={{ fontSize: "8pt", overflow: "hidden", whiteSpace: "nowrap" }}>{LINHA}</p>
      <p style={{ textAlign: "center", fontSize: "20pt", fontWeight: 900, lineHeight: 1.1 }}>
        {ficha.pessoa.toUpperCase()}
      </p>
      <p style={{ fontSize: "8pt", overflow: "hidden", whiteSpace: "nowrap" }}>{LINHA}</p>
      {ficha.linhas.map((l, i) => (
        <div key={i} style={{ display: "flex", gap: "2mm", fontSize: l.data ? "11pt" : "14pt", fontWeight: 900 }}>
          {l.data && <span style={{ minWidth: "12mm" }}>{l.data}</span>}
          <span style={{ minWidth: "10mm" }}>{num(l.qtd)}x</span>
          <span style={{ textTransform: "uppercase" }}>{l.nome}</span>
        </div>
      ))}
      <p style={{ fontSize: "8pt", overflow: "hidden", whiteSpace: "nowrap" }}>{LINHA}</p>
      <p style={{ fontSize: "10pt" }}>Total de itens: {num(total)}</p>
      <p style={{ fontSize: "10pt" }}>{ficha.rodape}</p>
      <p style={{ fontSize: "10pt", marginTop: "10mm", textAlign: "center" }}>______________________________</p>
      <p style={{ fontSize: "10pt", textAlign: "center" }}>Assinatura</p>
    </div>
  );
}

/** Fila de impressão das fichas (mesmo jeito do cupom da cozinha). */
export function useImprimirFicha() {
  const [fila, setFila] = useState<Ficha[]>([]);
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);

  useEffect(() => {
    if (fila.length === 0) return;
    const t = setTimeout(() => {
      imprimirCupom();
      setFila([]);
    }, 120);
    return () => clearTimeout(t);
  }, [fila]);

  const imprimir = useCallback((fichas: Ficha | Ficha[]) => {
    const lista = Array.isArray(fichas) ? fichas : [fichas];
    if (lista.length) setFila((f) => [...f, ...lista]);
  }, []);

  const area =
    montado && fila.length > 0
      ? createPortal(
          <div className="so-impressao">
            {fila.map((f) => (
              <FichaUnica key={f.chave} ficha={f} />
            ))}
          </div>,
          document.body,
        )
      : null;

  return { imprimir, area };
}

function dataHoraCurta(d = new Date()) {
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Lança consumo da equipe ou cortesia: escolhe a pessoa e os itens, o
 * estoque baixa e sai a ficha impressa com o nome de quem consumiu.
 */
export function ModalConsumo({ aoFechar, aoConcluir }: { aoFechar: () => void; aoConcluir: (texto: string) => void }) {
  const { produtos, movimentos, usuarios, salvarMovimento, somarEstoque } = useDados();
  const quem = useQuemSou();
  const { imprimir, area } = useImprimirFicha();
  const [motivo, setMotivo] = useState<MotivoConsumo>("EQUIPE");
  const [pessoa, setPessoa] = useState("");
  const [qtds, setQtds] = useState<Record<string, number>>({});
  const [extras, setExtras] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [imprimirFicha, setImprimirFicha] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const ativos = useMemo(() => produtos.filter((p) => p.ativo), [produtos]);
  // Espetinhos + o que a equipe já consumiu antes (mesmo com outro nome).
  const espetinhos = useMemo(() => {
    const jaConsumidos = new Set(movimentos.filter((m) => m.origem === "CONSUMO").map((m) => m.produtoId));
    return ativos
      .filter((p) => ehEspetinho(p) || jaConsumidos.has(p.id))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [ativos, movimentos]);
  const lista = useMemo(
    () => [...espetinhos, ...extras.map((id) => ativos.find((p) => p.id === id)).filter((p): p is Produto => !!p)],
    [espetinhos, extras, ativos],
  );
  const resultados = useMemo(() => {
    const b = normalizar(busca.trim());
    if (!b) return [];
    return ativos
      .filter((p) => !lista.some((l) => l.id === p.id) && normalizar(p.nome).includes(b))
      .slice(0, 8);
  }, [busca, ativos, lista]);

  // Nomes já usados (equipe cadastrada + quem já consumiu), pra sugerir.
  const nomes = useMemo(() => {
    const s = new Set<string>();
    for (const u of usuarios) if (u.ativo) s.add(u.nome);
    for (const m of movimentos) if (m.origem === "CONSUMO" && m.consumidor) s.add(m.consumidor);
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [usuarios, movimentos]);

  const escolhidos = lista.filter((p) => (qtds[p.id] ?? 0) > 0);
  const totalItens = escolhidos.reduce((s, p) => s + qtds[p.id], 0);
  const podeSalvar = !salvando && pessoa.trim() !== "" && totalItens > 0;

  function mudar(id: string, delta: number) {
    setQtds((q) => ({ ...q, [id]: Math.max(0, (q[id] ?? 0) + delta) }));
  }

  async function salvar() {
    if (!podeSalvar) return;
    setSalvando(true);
    try {
      const nome = pessoa.trim();
      const agora = new Date().toISOString();
      for (const p of escolhidos) {
        const qtd = qtds[p.id];
        const mov: EstoqueMovimento = {
          id: novoId(),
          produtoId: p.id,
          produtoNome: p.nome,
          tipo: "SAIDA",
          origem: "CONSUMO",
          quantidadeUn: qtd,
          custoUn: p.precoCusto || undefined,
          consumidor: nome,
          motivoConsumo: motivo,
          lancadoPor: quem,
          data: hojeISO(),
          obs: `${ROTULO_MOTIVO[motivo]}: ${nome}`,
          criadoEm: agora,
        };
        await salvarMovimento(mov);
        if (!p.semEstoque) await somarEstoque(p.id, -qtd);
      }
      if (imprimirFicha) {
        imprimir({
          chave: agora,
          motivo,
          pessoa: nome,
          linhas: escolhidos.map((p) => ({ nome: p.nome, qtd: qtds[p.id] })),
          rodape: `Lançado por ${quem} em ${dataHoraCurta()}`,
        });
      }
      aoConcluir(`${ROTULO_MOTIVO[motivo]} de ${nome} lançado: ${num(totalItens)} ${totalItens === 1 ? "item" : "itens"}.`);
      // Espera a impressão pegar a ficha antes de fechar.
      setTimeout(aoFechar, imprimirFicha ? 600 : 0);
    } catch {
      setSalvando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={() => !salvando && aoFechar()}
      titulo="Consumo da equipe / cortesia"
      rodape={
        <>
          <button type="button" disabled={salvando} onClick={aoFechar} className="btn-secundario px-4 py-2">
            Cancelar
          </button>
          <button type="button" disabled={!podeSalvar} onClick={salvar} className="btn-primario px-6 py-2">
            {salvando ? "Salvando..." : imprimirFicha ? "Lançar e imprimir ficha" : "Lançar"}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(ROTULO_MOTIVO) as MotivoConsumo[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMotivo(m)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                motivo === m ? "border-acento bg-acento/10 text-texto" : "border-borda text-texto-suave hover:text-texto"
              }`}
            >
              {ROTULO_MOTIVO[m]}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">
            {motivo === "EQUIPE" ? "Funcionário" : "Pra quem foi a cortesia"}
          </label>
          <input
            type="text"
            list="consumo-nomes"
            value={pessoa}
            onChange={(e) => setPessoa(e.target.value)}
            placeholder={motivo === "EQUIPE" ? "Nome do funcionário" : "Nome do cliente"}
            className="campo block w-full"
          />
          <datalist id="consumo-nomes">
            {nomes.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">O que consumiu</label>
          {lista.length === 0 && (
            <p className="mb-2 text-xs text-texto-suave">Busque o produto abaixo.</p>
          )}
          <ul className="divide-y divide-borda rounded-xl border border-borda">
            {lista.map((p) => {
              const q = qtds[p.id] ?? 0;
              return (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <span className={`min-w-0 flex-1 truncate text-sm ${q ? "font-bold" : ""}`}>{p.nome}</span>
                  <button
                    type="button"
                    aria-label={`Menos ${p.nome}`}
                    disabled={q === 0}
                    onClick={() => mudar(p.id, -1)}
                    className="btn-secundario h-9 w-9 p-0 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center font-bold tabular-nums">{q}</span>
                  <button
                    type="button"
                    aria-label={`Mais ${p.nome}`}
                    onClick={() => mudar(p.id, 1)}
                    className="btn-secundario h-9 w-9 p-0"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  {extras.includes(p.id) && (
                    <button
                      type="button"
                      aria-label={`Tirar ${p.nome}`}
                      onClick={() => {
                        setExtras((e) => e.filter((x) => x !== p.id));
                        setQtds((qs) => ({ ...qs, [p.id]: 0 }));
                      }}
                      className="text-texto-suave hover:text-texto"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-texto-suave" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Outro produto..."
              className="campo block w-full pl-9"
            />
            {resultados.length > 0 && (
              <ul className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-borda bg-superficie shadow-xl">
                {resultados.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setExtras((e) => [...e, p.id]);
                        setQtds((q) => ({ ...q, [p.id]: 1 }));
                        setBusca("");
                      }}
                      className="w-full border-b border-borda px-4 py-3 text-left text-sm last:border-0 hover:bg-superficie-2"
                    >
                      {p.nome}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={imprimirFicha} onChange={(e) => setImprimirFicha(e.target.checked)} />
          Imprimir a ficha com o nome
        </label>
        <p className="text-xs text-texto-suave">
          Sai do estoque e não entra no caixa. O resumo de cada pessoa fica em Relatórios.
        </p>
      </div>
      {area}
    </Modal>
  );
}
