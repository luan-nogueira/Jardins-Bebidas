"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui";
import { novaVenda } from "@/components/Vendas";
import { useDados } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { brl } from "@/lib/format";
import { numeroVenda } from "@/lib/vendas";
import { nomeComanda } from "@/lib/pedidos";
import type { Venda, VendaItem } from "@/lib/types";

const NOVA = "__nova__";

const mesmoItem = (a: VendaItem, b: VendaItem) =>
  a.produtoId === b.produtoId &&
  a.nome === b.nome &&
  a.precoUn === b.precoUn &&
  !!a.retirada === !!b.retirada &&
  (a.fator ?? 1) === (b.fator ?? 1);

/** Passa parte dos itens de uma comanda aberta pra outra (ou pra uma nova numa mesa). */
export function BotaoTransferirItens({ venda }: { venda: Venda }) {
  const { vendas, vendaPorId, salvarVenda, proximoNumeroVenda } = useDados();
  const { usuario } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [destino, setDestino] = useState("");
  const [mesa, setMesa] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const outras = useMemo(
    () =>
      vendas
        .filter((v) => v.status === "ABERTA" && v.tipo === "COMANDA" && v.id !== venda.id)
        .sort((a, b) =>
          a.mesa && b.mesa
            ? a.mesa.localeCompare(b.mesa, "pt-BR", { numeric: true })
            : a.mesa ? -1 : b.mesa ? 1 : nomeComanda(a).localeCompare(nomeComanda(b), "pt-BR"),
        ),
    [vendas, venda.id],
  );

  function abrir() {
    setSel(venda.itens.map(() => 0));
    setDestino("");
    setMesa("");
    setErro("");
    setAberto(true);
  }

  const mudar = (i: number, valor: number) =>
    setSel((s) => s.map((q, j) => (j === i ? Math.max(0, Math.min(venda.itens[i].qtd, valor)) : q)));

  const qtdMovida = sel.reduce((s, q) => s + q, 0);
  const valorMovido = sel.reduce((s, q, i) => s + q * (venda.itens[i]?.precoUn ?? 0), 0);
  const mesaDestino = mesa.trim();
  const pronto = qtdMovida > 0 && (destino === NOVA ? !!mesaDestino : !!destino);

  async function transferir() {
    if (!pronto) return;
    setSalvando(true);
    setErro("");
    try {
      // Sempre parte da versão mais nova das duas comandas.
      const origem = vendaPorId(venda.id) ?? venda;
      const movidos: VendaItem[] = [];
      const restantes: VendaItem[] = [];
      venda.itens.forEach((item, i) => {
        const q = sel[i] ?? 0;
        const atual = origem.itens.find((x) => mesmoItem(x, item));
        if (!atual) return;
        const mover = Math.min(q, atual.qtd);
        if (mover > 0) movidos.push({ ...atual, qtd: mover });
      });
      for (const item of origem.itens) {
        const m = movidos.find((x) => mesmoItem(x, item));
        const sobra = item.qtd - (m?.qtd ?? 0);
        if (sobra > 0) restantes.push({ ...item, qtd: sobra });
      }

      const agora = new Date().toISOString();
      let alvo: Venda;
      if (destino === NOVA) {
        alvo = novaVenda(
          { tipo: "COMANDA", itens: [], mesa: mesaDestino, operador: usuario?.email ?? undefined },
          proximoNumeroVenda(),
        );
      } else {
        const v = vendaPorId(destino);
        if (!v || v.status !== "ABERTA") {
          setErro("Essa comanda não está mais aberta. Escolha outra.");
          return;
        }
        alvo = v;
      }
      const itensAlvo = [...alvo.itens];
      for (const m of movidos) {
        const i = itensAlvo.findIndex((x) => mesmoItem(x, m));
        if (i >= 0) itensAlvo[i] = { ...itensAlvo[i], qtd: itensAlvo[i].qtd + m.qtd };
        else itensAlvo.push(m);
      }
      await salvarVenda({ ...alvo, itens: itensAlvo, atualizadoEm: agora });
      await salvarVenda({ ...origem, itens: restantes, atualizadoEm: agora });
      setAberto(false);
    } catch {
      setErro("Não deu pra transferir. Confira a internet e tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  if (venda.itens.length === 0) return null;

  return (
    <>
      <button type="button" className="btn-secundario w-full" onClick={abrir}>
        <ArrowRightLeft className="h-4 w-4" />
        Transferir itens
      </button>

      <Modal aberto={aberto} aoFechar={() => setAberto(false)} titulo="Transferir itens pra outra mesa">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm text-texto-suave">Escolha o que vai sair de {nomeComanda(venda)}:</p>
            <ul className="divide-y divide-borda rounded-xl border border-borda">
              {venda.itens.map((item, i) => (
                <li key={i} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.nome}</p>
                    <p className="text-xs text-texto-suave">
                      {item.qtd} na conta · {brl(item.precoUn)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-borda disabled:opacity-40"
                    onClick={() => mudar(i, (sel[i] ?? 0) - 1)}
                    disabled={!sel[i]}
                    aria-label={`Tirar 1 ${item.nome} da transferência`}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center font-bold tabular-nums">{sel[i] ?? 0}</span>
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-borda disabled:opacity-40"
                    onClick={() => mudar(i, (sel[i] ?? 0) + 1)}
                    disabled={(sel[i] ?? 0) >= item.qtd}
                    aria-label={`Transferir mais 1 ${item.nome}`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="text-xs font-semibold text-acento"
                    onClick={() => mudar(i, item.qtd)}
                  >
                    Tudo
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label className="rotulo" htmlFor="transferir-destino">
              Pra qual comanda?
            </label>
            <select
              id="transferir-destino"
              className="campo"
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
            >
              <option value="">Escolha…</option>
              {outras.map((v) => (
                <option key={v.id} value={v.id}>
                  {nomeComanda(v)} · {numeroVenda(v.numero)}
                </option>
              ))}
              <option value={NOVA}>Abrir comanda nova numa mesa…</option>
            </select>
            {destino === NOVA && (
              <input
                id="transferir-mesa"
                className="campo mt-2"
                inputMode="numeric"
                placeholder="Número da mesa"
                value={mesa}
                onChange={(e) => setMesa(e.target.value)}
              />
            )}
          </div>

          {erro && <p className="text-sm text-red-600">{erro}</p>}

          <button type="button" className="btn-primario w-full" disabled={!pronto || salvando} onClick={transferir}>
            {salvando
              ? "Transferindo…"
              : qtdMovida > 0
                ? `Transferir ${qtdMovida} ${qtdMovida === 1 ? "item" : "itens"} (${brl(valorMovido)})`
                : "Escolha os itens"}
          </button>
        </div>
      </Modal>
    </>
  );
}
