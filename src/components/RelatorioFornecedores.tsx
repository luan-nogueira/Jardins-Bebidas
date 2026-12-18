"use client";

import { useMemo, useState } from "react";
import { FileDown, Truck } from "lucide-react";
import { Modal } from "@/components/ui";
import { useDados } from "@/lib/store";
import { brl, dataBR, hojeISO } from "@/lib/format";
import { contasPorFornecedor, diaPagamento } from "@/lib/relatorioFornecedores";
import { baixarPdfFornecedores } from "@/lib/relatorioFornecedoresPdf";

/** Botão + janela: contas em aberto e pagas, por fornecedor, com PDF. */
export function BotaoRelatorioFornecedores() {
  const { contasPagar, fornecedores } = useDados();
  const [aberto, setAberto] = useState(false);
  const hoje = hojeISO();
  const [de, setDe] = useState(() => hoje.slice(0, 8) + "01");
  const [ate, setAte] = useState(hoje);
  const [escolhido, setEscolhido] = useState("");
  const [gerando, setGerando] = useState(false);

  const todos = useMemo(() => contasPorFornecedor(contasPagar, fornecedores, de, ate, hoje), [contasPagar, fornecedores, de, ate, hoje]);
  const resumos = escolhido ? todos.filter((r) => r.nome === escolhido) : todos;
  const tot = resumos.reduce(
    (s, r) => ({ aberto: s.aberto + r.emAberto, vencido: s.vencido + r.vencido, pago: s.pago + r.pago }),
    { aberto: 0, vencido: 0, pago: 0 },
  );

  async function pdf() {
    setGerando(true);
    try {
      await baixarPdfFornecedores({ de, ate, hoje, fornecedor: escolhido || null, resumos });
    } finally {
      setGerando(false);
    }
  }

  return (
    <>
      <button className="btn-secundario shrink-0" onClick={() => setAberto(true)}>
        <Truck className="h-4 w-4" />
        Por fornecedor
      </button>
      <Modal
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo="Contas por fornecedor"
        largura="max-w-3xl"
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setAberto(false)}>
              Fechar
            </button>
            <button className="btn-primario" onClick={pdf} disabled={gerando || de > ate}>
              <FileDown className="h-4 w-4" />
              {gerando ? "Gerando…" : "Baixar PDF"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <label className="rotulo" htmlFor="rf-forn">Fornecedor</label>
              <select id="rf-forn" className="campo" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
                <option value="">Todos</option>
                {todos.map((r) => (
                  <option key={r.nome} value={r.nome}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="rotulo" htmlFor="rf-de">Pagas de</label>
              <input id="rf-de" type="date" className="campo" value={de} max={ate} onChange={(e) => setDe(e.target.value)} />
            </div>
            <div>
              <label className="rotulo" htmlFor="rf-ate">Até</label>
              <input id="rf-ate" type="date" className="campo" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-texto-suave">
            Em aberto mostra todas as contas ainda não pagas, de qualquer vencimento. Pagas mostra só as pagas no período
            escolhido. Gastos sem fornecedor ficam de fora.
          </p>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-borda p-2">
              <p className="text-[11px] font-semibold text-texto-suave uppercase">Em aberto</p>
              <p className="font-black tabular-nums">{brl(tot.aberto)}</p>
            </div>
            <div className="rounded-xl border border-borda p-2">
              <p className="text-[11px] font-semibold text-texto-suave uppercase">Já vencido</p>
              <p className={`font-black tabular-nums ${tot.vencido > 0 ? "text-red-600 dark:text-red-400" : ""}`}>
                {brl(tot.vencido)}
              </p>
            </div>
            <div className="rounded-xl border border-borda p-2">
              <p className="text-[11px] font-semibold text-texto-suave uppercase">Pago no período</p>
              <p className="font-black text-emerald-700 tabular-nums dark:text-emerald-400">{brl(tot.pago)}</p>
            </div>
          </div>

          {resumos.length === 0 ? (
            <p className="py-6 text-center text-sm text-texto-suave">Nenhuma conta em aberto nem paga no período.</p>
          ) : escolhido ? (
            resumos.map((r) => (
              <div key={r.nome} className="space-y-3">
                {r.abertas.length > 0 && (
                  <ListaContas
                    titulo={`Em aberto (${r.abertas.length})`}
                    linhas={r.abertas.map((c) => ({
                      id: c.id,
                      descricao: c.descricao,
                      detalhe: `vence ${dataBR(c.vencimento)}`,
                      vencida: c.vencimento < hoje,
                      valor: c.valor,
                    }))}
                  />
                )}
                {r.pagas.length > 0 && (
                  <ListaContas
                    titulo={`Pagas no período (${r.pagas.length})`}
                    linhas={r.pagas.map((c) => ({
                      id: c.id,
                      descricao: c.descricao,
                      detalhe: `paga em ${dataBR(diaPagamento(c))}`,
                      valor: c.valor,
                    }))}
                  />
                )}
              </div>
            ))
          ) : (
            <div className="overflow-x-auto rounded-xl border border-borda">
              <table className="w-full text-sm">
                <thead className="bg-superficie-2 text-left text-xs text-texto-suave">
                  <tr>
                    <th className="px-3 py-2">Fornecedor</th>
                    <th className="px-3 py-2 text-right">Em aberto</th>
                    <th className="px-3 py-2 text-right">Vencido</th>
                    <th className="px-3 py-2 text-right">Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borda">
                  {resumos.map((r) => (
                    <tr key={r.nome} className="cursor-pointer hover:bg-superficie-2" onClick={() => setEscolhido(r.nome)}>
                      <td className="px-3 py-2 font-semibold">{r.nome}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{brl(r.emAberto)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${r.vencido > 0 ? "font-bold text-red-600 dark:text-red-400" : "text-texto-suave"}`}>
                        {r.vencido > 0 ? brl(r.vencido) : "-"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{brl(r.pago)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!escolhido && resumos.length > 0 && (
            <p className="text-xs text-texto-suave">Toque num fornecedor para ver as contas dele.</p>
          )}
        </div>
      </Modal>
    </>
  );
}

function ListaContas({
  titulo,
  linhas,
}: {
  titulo: string;
  linhas: { id: string; descricao: string; detalhe: string; vencida?: boolean; valor: number }[];
}) {
  return (
    <div className="rounded-xl border border-borda">
      <h3 className="border-b border-borda px-3 py-2 text-sm font-bold">{titulo}</h3>
      <ul className="divide-y divide-borda">
        {linhas.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold">{l.descricao}</p>
              <p className={`text-xs ${l.vencida ? "font-bold text-red-600 dark:text-red-400" : "text-texto-suave"}`}>
                {l.detalhe}
                {l.vencida ? " · vencida" : ""}
              </p>
            </div>
            <span className="shrink-0 font-bold tabular-nums">{brl(l.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
