"use client";

import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui";
import { useQuemSou } from "@/components/Pedidos";
import { useAuth } from "@/lib/auth";
import { useCaixas, numeroCaixa } from "@/lib/caixa";
import { useDados, novoId } from "@/lib/store";
import { brl, hojeISO, num, paraNumero } from "@/lib/format";
import { CAIXA_DA_LOJA, CATEGORIA_DEVOLUCAO } from "@/lib/gastos";
import { FORMAS, ROTULO_FORMA, diaLocal, numeroVenda, restanteParaDevolver, subtotalItens } from "@/lib/vendas";
import type { ContaPagar, DestinoDevolucao, Devolucao, Venda, VendaItem } from "@/lib/types";

/**
 * Devolução de itens de uma venda já fechada (de outro dia, caixa já fechado).
 * A venda antiga fica como estava; a devolução entra no dia de hoje:
 * - os itens voltam pro estoque hoje;
 * - o valor sai hoje (gasto "Devolução a cliente"; em dinheiro, também sai
 *   da gaveta do caixa aberto) ou vira crédito do cliente pra usar na loja.
 */
export function ModalDevolucao({
  venda,
  aoFechar,
  aoConcluir,
}: {
  venda: Venda;
  aoFechar: () => void;
  aoConcluir: (texto: string) => void;
}) {
  const d = useDados();
  const { permissoes } = useAuth();
  const quem = useQuemSou();
  const { aberto: caixaAberto, salvar: salvarCaixa } = useCaixas();
  const restante = useMemo(() => restanteParaDevolver(venda), [venda]);
  const [qtds, setQtds] = useState<number[]>(() => venda.itens.map(() => 0));
  const [destino, setDestino] = useState<DestinoDevolucao>(venda.clienteId ? "CREDITO_LOJA" : "DINHEIRO");
  const [clienteId, setClienteId] = useState(venda.clienteId ?? "");
  const [valorDigitado, setValorDigitado] = useState("");
  const [salvando, setSalvando] = useState(false);

  // O desconto da venda vale também pro item devolvido (devolve o que foi pago por ele).
  const sub = subtotalItens(venda.itens);
  const fator = sub > 0 ? Math.max(0, sub - (venda.desconto || 0)) / sub : 1;
  const sugerido = Math.round(venda.itens.reduce((s, it, i) => s + qtds[i] * it.precoUn, 0) * fator * 100) / 100;
  const valor = valorDigitado.trim() ? Math.max(0, paraNumero(valorDigitado)) : sugerido;
  const algum = qtds.some((q) => q > 0);
  const cliente = clienteId ? d.clientePorId(clienteId) : undefined;
  const faltaCliente = destino === "CREDITO_LOJA" && !cliente;
  const podeGasto = permissoes.financeiro || permissoes.estoque;
  const clientes = useMemo(
    () => d.clientes.filter((c) => c.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [d.clientes],
  );

  function mudarQtd(i: number, delta: number) {
    setQtds((qs) => qs.map((q, j) => (j === i ? Math.min(restante[i], Math.max(0, q + delta)) : q)));
    setValorDigitado("");
  }

  async function confirmar() {
    if (!algum || faltaCliente || salvando || valor <= 0) return;
    setSalvando(true);
    try {
      const agora = new Date().toISOString();
      const itens: VendaItem[] = venda.itens
        .map((it, i) => ({ ...it, qtd: qtds[i] }))
        .filter((it) => it.qtd > 0);

      // 1. Itens de volta pro estoque, hoje.
      for (const it of itens) {
        const un = it.qtd * (it.fator ?? 1);
        const produto = d.produtoPorId(it.produtoId);
        if (!produto || produto.semEstoque) continue;
        await d.salvarMovimento({
          id: novoId(),
          produtoId: it.produtoId,
          produtoNome: produto.nome,
          tipo: "ENTRADA",
          origem: "ESTORNO",
          quantidadeUn: un,
          custoUn: it.custoUn,
          referenciaId: venda.id,
          data: diaLocal(agora),
          obs: `Devolução da venda ${numeroVenda(venda.numero)}`,
          criadoEm: agora,
        });
        await d.somarEstoque(it.produtoId, un);
      }

      // 2. O valor: crédito do cliente ou saída de hoje.
      let gastoId: string | undefined;
      const motivo = `Devolução da venda ${numeroVenda(venda.numero)}`;
      if (destino === "CREDITO_LOJA") {
        await d.somarCredito(clienteId, valor);
      } else {
        if (podeGasto) {
          gastoId = novoId();
          const gasto: ContaPagar = {
            id: gastoId,
            descricao: `${motivo}${venda.clienteNome ? ` (${venda.clienteNome})` : ""}`,
            valor,
            vencimento: hojeISO(),
            pago: true,
            pagoEm: agora,
            categoria: CATEGORIA_DEVOLUCAO,
            forma: destino,
            pagoPor: CAIXA_DA_LOJA,
            lancadoPor: quem,
            criadoEm: agora,
          };
          await d.salvarContaPagar(gasto);
        }
        // Dinheiro sai da gaveta: entra como sangria no caixa aberto.
        if (destino === "DINHEIRO" && caixaAberto) {
          await salvarCaixa({
            ...caixaAberto,
            movimentos: [
              ...caixaAberto.movimentos,
              {
                id: novoId(),
                tipo: "SANGRIA",
                valor,
                motivo,
                categoria: CATEGORIA_DEVOLUCAO,
                quem,
                registradoPor: quem,
                data: agora,
                ...(gastoId && { gastoId }),
              },
            ],
          });
        }
      }

      // 3. Registro na venda (que continua com os mesmos valores).
      const dev: Devolucao = {
        id: novoId(),
        em: agora,
        por: quem,
        itens,
        valor,
        destino,
        ...(destino === "CREDITO_LOJA" && cliente && { clienteId: cliente.id, clienteNome: cliente.nome }),
        ...(gastoId && { gastoId }),
      };
      const atual = d.vendaPorId(venda.id) ?? venda;
      await d.salvarVenda({ ...atual, devolucoes: [...(atual.devolucoes ?? []), dev], atualizadoEm: agora });

      aoConcluir(
        destino === "CREDITO_LOJA"
          ? `Devolução feita. ${brl(valor)} de crédito pra ${cliente?.nome}.`
          : destino === "DINHEIRO"
            ? caixaAberto
              ? `Devolução feita. Entregue ${brl(valor)} em dinheiro (saiu do ${numeroCaixa(caixaAberto.numero)}).`
              : `Devolução feita. Entregue ${brl(valor)} em dinheiro. Sem caixa aberto neste computador: lance a sangria quando abrir.`
            : `Devolução feita. Devolva ${brl(valor)} no ${ROTULO_FORMA[destino]}.`,
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={`Devolver itens · ${numeroVenda(venda.numero)}`}
      rodape={
        <>
          <button className="btn-secundario" onClick={aoFechar} disabled={salvando}>
            Cancelar
          </button>
          <button
            className="btn-primario"
            onClick={confirmar}
            disabled={!algum || faltaCliente || salvando || valor <= 0}
          >
            {salvando ? "Salvando…" : `Devolver ${brl(valor)}`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-texto-suave">
          A venda de outro dia fica como está. A devolução entra hoje: os itens voltam pro estoque e o valor sai hoje
          ou vira crédito do cliente.
        </p>

        <div>
          <span className="rotulo">O que voltou?</span>
          <ul className="card divide-y divide-borda overflow-hidden">
            {venda.itens.map((it, i) => (
              <li key={i} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{it.nome}</p>
                  <p className="text-[11px] text-texto-suave">
                    {brl(it.precoUn)} · comprou {num(it.qtd)}
                    {restante[i] < it.qtd && ` · já devolveu ${num(it.qtd - restante[i])}`}
                  </p>
                </div>
                {restante[i] > 0 ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn-fantasma h-8 w-8 p-0"
                      onClick={() => mudarQtd(i, -1)}
                      aria-label={`Menos ${it.nome}`}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-6 text-center font-black tabular-nums">{qtds[i]}</span>
                    <button
                      type="button"
                      className="btn-fantasma h-8 w-8 p-0"
                      onClick={() => mudarQtd(i, 1)}
                      aria-label={`Mais ${it.nome}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-texto-suave">devolvido</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <span className="rotulo">Como devolver o valor?</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(["CREDITO_LOJA", ...FORMAS] as DestinoDevolucao[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDestino(f)}
                className={`h-10 rounded-xl border text-xs font-bold transition ${
                  f === "CREDITO_LOJA" ? "col-span-2" : ""
                } ${destino === f ? "border-acento bg-acento/10 text-acento" : "border-borda text-texto-suave"}`}
              >
                {f === "CREDITO_LOJA" ? "Crédito pra consumir na loja" : ROTULO_FORMA[f]}
              </button>
            ))}
          </div>
        </div>

        {destino === "CREDITO_LOJA" && (
          <div>
            <label className="rotulo" htmlFor="dev-cliente">
              Crédito pra quem?
            </label>
            <select
              id="dev-cliente"
              className="campo"
              value={clienteId}
              onChange={(e) => setClienteId(e.target.value)}
            >
              <option value="">Escolha o cliente…</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                  {(c.credito ?? 0) > 0.005 ? ` (já tem ${brl(c.credito ?? 0)})` : ""}
                </option>
              ))}
            </select>
            {faltaCliente && (
              <p className="mt-1 text-xs text-texto-suave">
                O crédito fica no cadastro do cliente. Se ele não tem cadastro, cadastre em Clientes antes.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="rotulo" htmlFor="dev-valor">
            Valor da devolução
          </label>
          <input
            id="dev-valor"
            className="campo text-lg font-bold tabular-nums"
            inputMode="decimal"
            placeholder={sugerido.toFixed(2).replace(".", ",")}
            value={valorDigitado}
            onChange={(e) => setValorDigitado(e.target.value)}
          />
          <p className="mt-1 text-xs text-texto-suave">
            {venda.desconto > 0
              ? "Já com o desconto que a venda teve. Dá pra mudar o valor."
              : "O preço que foi pago. Dá pra mudar o valor."}
            {destino === "DINHEIRO" && !caixaAberto && " Não há caixa aberto neste computador."}
          </p>
        </div>
      </div>
    </Modal>
  );
}
