"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, PartyPopper, Plus, Search, UtensilsCrossed } from "lucide-react";
import { Cabecalho, Modal, Vazio } from "@/components/ui";
import { Protegido } from "@/components/Protegido";
import { SeletorCliente, novaVenda } from "@/components/Vendas";
import { ChipStatusVenda, DetalheVenda } from "@/components/DetalheVenda";
import { useDados } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { brl, dataBR, dataHoraBR, hojeISO, normalizar } from "@/lib/format";
import { numeroVenda, saldoVenda, totalVenda, vendaEmAberto } from "@/lib/vendas";
import { nomeComanda } from "@/lib/pedidos";
import { PastasMesas } from "@/components/PastasMesas";
import type { Cliente, Venda } from "@/lib/types";

type Aba = "abertas" | "receber" | "fechadas";
/** Interna = mesas da casa (uma pasta por dia); externa = festas, confraternizações, bares. */
type Lado = "interna" | "externa";

export default function ComandasPage() {
  return (
    <Protegido chave="comandas">
      <Suspense>
        <ComandasInterno />
      </Suspense>
    </Protegido>
  );
}

function ComandasInterno() {
  const router = useRouter();
  const params = useSearchParams();
  const { vendas, salvarVenda, proximoNumeroVenda, carregando } = useDados();
  const { usuario } = useAuth();
  const [aba, setAba] = useState<Aba>(() => (params.get("aba") === "receber" ? "receber" : "abertas"));
  const [lado, setLado] = useState<Lado>(() =>
    params.get("aba") === "receber" || params.get("nova") === "1" || params.get("lado") === "externa" ? "externa" : "interna",
  );
  const [busca, setBusca] = useState("");
  const [abrindo, setAbrindo] = useState(() => params.get("nova") === "1");
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [vendo, setVendo] = useState<Venda | null>(null);

  const comandas = useMemo(() => vendas.filter((v) => v.tipo === "COMANDA"), [vendas]);
  // Abertas em ordem de mesa (2 antes de 10); sem mesa vão pro fim, por ordem de abertura.
  // Externa: comandas sem mesa. As mesas ficam nas pastas da aba Interna.
  const abertas = comandas
    .filter((v) => v.status === "ABERTA" && !v.mesa)
    .sort((a, b) => {
      if (!a.mesa !== !b.mesa) return a.mesa ? -1 : 1;
      return (
        (a.mesa ?? "").localeCompare(b.mesa ?? "", "pt-BR", { numeric: true }) || a.abertaEm.localeCompare(b.abertaEm)
      );
    });
  // A receber inclui venda de balcão? Não — balcão sempre é pago na hora.
  const aReceber = comandas.filter(vendaEmAberto).sort((a, b) =>
    (a.vencimento ?? "9999").localeCompare(b.vencimento ?? "9999"),
  );
  const fechadas = comandas.filter((v) => v.status !== "ABERTA" && !vendaEmAberto(v) && !v.mesa);

  const lista = (aba === "abertas" ? abertas : aba === "receber" ? aReceber : fechadas).filter(
    (v) => !busca || normalizar(nomeComanda(v)).includes(normalizar(busca)),
  );

  const hoje = hojeISO();
  const totalAberto = abertas.reduce((s, v) => s + totalVenda(v), 0);
  const totalReceber = aReceber.reduce((s, v) => s + saldoVenda(v), 0);

  async function abrir() {
    if (!cliente) return;
    const comanda = novaVenda(
      {
        tipo: "COMANDA",
        itens: [],
        clienteId: cliente.id,
        clienteNome: cliente.nome,
        operador: usuario?.email ?? undefined,
      },
      proximoNumeroVenda(),
    );
    await salvarVenda(comanda);
    setAbrindo(false);
    setCliente(null);
    router.push(`/admin/comandas/ver?id=${comanda.id}`);
  }

  function clicar(v: Venda) {
    if (v.status === "ABERTA") router.push(`/admin/comandas/ver?id=${v.id}`);
    else setVendo(v);
  }

  return (
    <>
      <Cabecalho
        titulo="Comandas"
        subtitulo={
          lado === "interna"
            ? "Mesas da casa — uma pasta por dia, todo dia começa com as mesas livres"
            : "Festas, confraternizações e bares — o estoque só baixa quando a comanda é finalizada"
        }
        acao={
          lado === "externa" && (
            <button className="btn-primario" onClick={() => setAbrindo(true)}>
              <Plus className="h-4 w-4" />
              Nova comanda
            </button>
          )
        }
      />

      <div className="px-4 md:px-6">
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(
            [
              ["interna", "Interna (mesas)", UtensilsCrossed],
              ["externa", "Externa", PartyPopper],
            ] as const
          ).map(([chave, rotulo, Icone]) => (
            <button
              key={chave}
              onClick={() => setLado(chave)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                lado === chave ? "border-acento bg-acento/10 text-texto" : "border-borda text-texto-suave hover:text-texto"
              }`}
            >
              <Icone className="h-4 w-4" />
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {lado === "interna" ? (
        <>
          <div className="relative mx-4 mb-4 md:mx-6">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-texto-suave" />
            <input
              className="campo pl-9"
              placeholder="Buscar evento, dia ou cliente…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <PastasMesas busca={busca} />
        </>
      ) : (
      <>
      <div className="px-4 md:px-6">
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-superficie-2 p-1">
          {(
            [
              ["abertas", `Abertas (${abertas.length})`],
              ["receber", `A receber (${aReceber.length})`],
              ["fechadas", "Quitadas"],
            ] as [Aba, string][]
          ).map(([chave, rotulo]) => (
            <button
              key={chave}
              onClick={() => setAba(chave)}
              className={`rounded-lg py-2 text-xs font-bold transition sm:text-sm ${
                aba === chave ? "bg-superficie shadow-sm" : "text-texto-suave"
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {aba !== "fechadas" && (
          <p className="mb-3 text-sm text-texto-suave">
            {aba === "abertas" ? (
              <>Em aberto: <strong className="text-texto tabular-nums">{brl(totalAberto)}</strong></>
            ) : (
              <>Falta receber: <strong className="text-acento tabular-nums">{brl(totalReceber)}</strong></>
            )}
          </p>
        )}

        <div className="relative mb-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-texto-suave" />
          <input
            className="campo pl-9"
            placeholder="Buscar cliente…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      </div>

      {!carregando && lista.length === 0 ? (
        <Vazio
          Icone={ClipboardList}
          titulo={aba === "abertas" ? "Nenhuma comanda aberta" : aba === "receber" ? "Nada a receber 🎉" : "Nenhuma comanda quitada"}
          descricao={aba === "abertas" ? "Abra uma comanda pro cliente ir pegando e pagar depois." : undefined}
        />
      ) : (
        <ul className="mx-4 space-y-2 md:mx-6">
          {lista.map((v) => {
            const vencida = !!v.vencimento && v.vencimento < hoje && vendaEmAberto(v);
            return (
              <li key={v.id}>
                <button
                  onClick={() => clicar(v)}
                  className={`card flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-superficie-2 ${
                    vencida ? "border-red-300 dark:border-red-900" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-bold">{nomeComanda(v)}</p>
                      <ChipStatusVenda venda={v} />
                    </div>
                    <p className="mt-0.5 text-xs text-texto-suave">
                      {numeroVenda(v.numero)} · {v.itens.reduce((s, i) => s + i.qtd, 0)} itens ·{" "}
                      {v.status === "ABERTA"
                        ? `aberta ${dataHoraBR(v.abertaEm)}`
                        : v.vencimento && vendaEmAberto(v)
                          ? `vence ${dataBR(v.vencimento)}`
                          : `fechada ${dataHoraBR(v.finalizadaEm ?? v.atualizadoEm)}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-black tabular-nums">{brl(aba === "receber" ? saldoVenda(v) : totalVenda(v))}</p>
                    {aba === "receber" && (
                      <p className="text-[11px] text-texto-suave tabular-nums">de {brl(totalVenda(v))}</p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </>
      )}

      <Modal
        aberto={abrindo}
        aoFechar={() => setAbrindo(false)}
        titulo="Nova comanda"
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setAbrindo(false)}>
              Cancelar
            </button>
            <button className="btn-primario" disabled={!cliente} onClick={abrir}>
              Abrir comanda
            </button>
          </>
        }
      >
        <SeletorCliente clienteId={cliente?.id ?? ""} aoMudar={setCliente} obrigatorio />
        <p className="mt-3 text-xs text-texto-suave">
          A comanda precisa de um cliente cadastrado — é com ele que fica a conta a receber.
        </p>
      </Modal>

      {vendo && (
        <DetalheVenda venda={vendas.find((v) => v.id === vendo.id) ?? vendo} aoFechar={() => setVendo(null)} />
      )}
    </>
  );
}
