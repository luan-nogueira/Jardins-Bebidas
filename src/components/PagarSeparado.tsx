"use client";

import { useState } from "react";
import { ArrowLeftRight, HandCoins, Minus, Percent, Plus, Users } from "lucide-react";
import { Modal } from "@/components/ui";
import { ModalPagamento, novaVenda, useAcoesVenda } from "@/components/Vendas";
import { useDados } from "@/lib/store";
import { brl, horaBR, paraNumero } from "@/lib/format";
import { FORMAS, ROTULO_FORMA, saldoVenda, subtotalItens, totalVenda } from "@/lib/vendas";
import { nomeComanda } from "@/lib/pedidos";
import type { Venda, VendaItem, VendaPagamento } from "@/lib/types";

/*
 * Pagar separado: um cliente da mesa escolhe só o que consumiu e paga.
 * Esses itens viram uma venda própria (finalizada, baixa o estoque e entra
 * no caixa) e saem da conta da mesa, que continua aberta pros outros.
 */

/** Total, o que já foi pago por conta e quanto falta — some se ninguém pagou nada ainda. */
export function ResumoConta({ venda }: { venda: Venda }) {
  const { salvarVenda, vendaPorId } = useDados();
  const [trocando, setTrocando] = useState<VendaPagamento | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (venda.pagamentos.length === 0) return null;
  const falta = saldoVenda(venda);

  async function trocarForma(p: VendaPagamento, forma: VendaPagamento["forma"]) {
    setOcupado(true);
    try {
      const atual = vendaPorId(venda.id) ?? venda;
      await salvarVenda({
        ...atual,
        pagamentos: atual.pagamentos.map((x) => (x.id === p.id ? { ...x, forma } : x)),
        atualizadoEm: new Date().toISOString(),
      });
      setTrocando(null);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-1 rounded-xl border border-borda p-3 text-sm">
      <div className="flex justify-between">
        <span className="text-texto-suave">Total da conta</span>
        <span className="font-semibold tabular-nums">{brl(totalVenda(venda))}</span>
      </div>
      {venda.pagamentos.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400">
          <span className="min-w-0">
            {p.obs ? `${p.obs} pagou` : "Pago"} · {horaBR(p.data)} · {ROTULO_FORMA[p.forma]}
          </span>
          <span className="ml-auto shrink-0 tabular-nums">− {brl(p.valor)}</span>
          {venda.status === "ABERTA" && (
            <button
              type="button"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-borda px-1.5 py-0.5 text-[11px] font-semibold text-texto-suave transition hover:border-acento hover:text-acento"
              onClick={() => setTrocando(p)}
              aria-label={`Trocar forma de pagamento de ${brl(p.valor)}`}
              title="Trocar forma de pagamento"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Trocar
            </button>
          )}
        </div>
      ))}
      <div className="flex justify-between border-t border-borda pt-1 font-black">
        <span>Falta pagar</span>
        <span className="text-acento tabular-nums">{brl(Math.max(0, falta))}</span>
      </div>

      <Modal aberto={!!trocando} aoFechar={() => !ocupado && setTrocando(null)} titulo="Corrigir forma de pagamento">
        {trocando && (
          <div className="space-y-3">
            <p className="text-sm text-texto-suave">
              {brl(trocando.valor)} lançado como <strong className="text-texto">{ROTULO_FORMA[trocando.forma]}</strong> às{" "}
              {horaBR(trocando.data)}. Foi pago em:
            </p>
            <div className="grid grid-cols-2 gap-2">
              {FORMAS.filter((f) => f !== trocando.forma).map((f) => (
                <button key={f} type="button" disabled={ocupado} className="btn-secundario" onClick={() => trocarForma(trocando, f)}>
                  {ROTULO_FORMA[f]}
                </button>
              ))}
            </div>
            <p className="text-xs text-texto-suave">O valor e a hora continuam iguais; o caixa passa a contar na forma certa.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/*
 * Abater valor: alguém da mesa paga uma parte (R$ 50, por exemplo) sem
 * escolher itens. O pagamento fica na conta (já entra no caixa) e o
 * "Fechar conta" cobra só o que falta.
 */
export function BotaoAbaterValor({ venda, aoPagar }: { venda: Venda; aoPagar?: (valor: number) => void }) {
  const { vendaPorId } = useDados();
  const { receber } = useAcoesVenda();
  const [digitando, setDigitando] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [texto, setTexto] = useState("");
  const [nome, setNome] = useState("");
  const falta = saldoVenda(venda);
  const valor = Math.round(paraNumero(texto) * 100) / 100;
  const valido = valor > 0 && valor < falta - 0.005;

  return (
    <>
      <button
        className="btn-secundario w-full"
        disabled={falta <= 0.005}
        onClick={() => {
          setTexto("");
          setNome("");
          setDigitando(true);
        }}
      >
        <HandCoins className="h-4 w-4" />
        Abater valor
      </button>

      <Modal
        aberto={digitando}
        aoFechar={() => setDigitando(false)}
        titulo={`Abater valor · ${nomeComanda(venda)}`}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setDigitando(false)}>
              Voltar
            </button>
            <button
              className="btn-primario"
              disabled={!valido}
              onClick={() => {
                setDigitando(false);
                setPagando(true);
              }}
            >
              Receber {brl(valor)}
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-texto-suave">
          Quanto a pessoa vai pagar agora? O valor sai do total e a mesa continua aberta.
        </p>
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-sm text-texto-suave">Falta na conta</span>
          <span className="text-xl font-black tabular-nums">{brl(falta)}</span>
        </div>
        <input
          className="campo text-2xl font-black tabular-nums"
          inputMode="decimal"
          placeholder="0,00"
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Valor a abater"
        />
        <label className="rotulo mt-3" htmlFor="abater-nome">
          Quem está pagando? <span className="font-normal normal-case">(opcional)</span>
        </label>
        <input
          id="abater-nome"
          className="campo"
          placeholder="Ex.: João"
          autoCapitalize="words"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        {valor > 0 && !valido && (
          <p className="mt-2 text-xs font-semibold text-amber-600">
            É o valor todo (ou mais) — pra isso use &quot;Fechar conta&quot;.
          </p>
        )}
        {valido && (
          <p className="mt-2 text-sm">
            Depois disso ainda faltam <strong className="tabular-nums">{brl(falta - valor)}</strong>.
          </p>
        )}
      </Modal>

      <ModalPagamento
        aberto={pagando}
        titulo={`${nome.trim() || "Abater"} · ${brl(valor)} · ${nomeComanda(venda)}`}
        aPagar={valor}
        permitePrazo={false}
        textoConfirmar="Receber"
        aoFechar={() => setPagando(false)}
        aoConfirmar={async (r) => {
          const quem = nome.trim();
          await receber(vendaPorId(venda.id) ?? venda, {
            ...r,
            pagamentos: r.pagamentos.map((pg) => (quem ? { ...pg, obs: quem } : pg)),
          });
          setPagando(false);
          aoPagar?.(r.pagamentos.reduce((s, p) => s + p.valor, 0));
        }}
      />
    </>
  );
}

export function BotaoPagarSeparado({ venda, aoPagar }: { venda: Venda; aoPagar?: (v: Venda) => void }) {
  const { vendaPorId, salvarVenda, proximoNumeroVenda } = useDados();
  const { finalizar } = useAcoesVenda();
  const [escolhendo, setEscolhendo] = useState(false);
  const [pagando, setPagando] = useState(false);
  /** Quantas unidades de cada linha da conta (pelo índice) essa pessoa vai pagar. */
  const [sel, setSel] = useState<number[]>([]);
  const [nome, setNome] = useState("");

  const itens = venda.itens;
  const escolhidos: VendaItem[] = itens
    .map((it, i) => ({ ...it, qtd: Math.min(sel[i] ?? 0, it.qtd) }))
    .filter((it) => it.qtd > 0);
  const valor = escolhidos.reduce((s, i) => s + i.qtd * i.precoUn, 0);
  const unidades = escolhidos.reduce((s, i) => s + i.qtd, 0);
  const totalUnidades = itens.reduce((s, i) => s + i.qtd, 0);
  const tudo = unidades > 0 && unidades === totalUnidades;
  // Se já abateram valor, os itens separados não podem passar do que falta.
  const passou = valor > saldoVenda(venda) + 0.005;

  function mudar(i: number, qtd: number) {
    setSel((s) => {
      const novo = [...s];
      novo[i] = Math.max(0, Math.min(itens[i].qtd, qtd));
      return novo;
    });
  }

  function abrir() {
    setSel([]);
    setNome("");
    setEscolhendo(true);
  }

  return (
    <>
      <button className="btn-secundario w-full" disabled={itens.length < 1 || totalUnidades < 2} onClick={abrir}>
        <Users className="h-4 w-4" />
        Pagar separado
      </button>

      <Modal
        aberto={escolhendo}
        aoFechar={() => setEscolhendo(false)}
        titulo={`Pagar separado · ${nomeComanda(venda)}`}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setEscolhendo(false)}>
              Voltar
            </button>
            <button
              className="btn-primario"
              disabled={unidades === 0 || tudo || passou}
              onClick={() => {
                setEscolhendo(false);
                setPagando(true);
              }}
            >
              Pagar {brl(valor)}
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-texto-suave">
          Marque só o que essa pessoa consumiu. O resto continua na conta da mesa.
        </p>
        <label className="rotulo" htmlFor="separado-nome">
          Quem está pagando? <span className="font-normal normal-case">(opcional)</span>
        </label>
        <input
          id="separado-nome"
          className="campo"
          placeholder="Ex.: João"
          autoCapitalize="words"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <ul className="mt-2 divide-y divide-borda">
          {itens.map((it, i) => {
            const q = sel[i] ?? 0;
            return (
              <li key={i} className="flex items-center gap-2 py-2.5">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => mudar(i, q > 0 ? 0 : it.qtd)}
                >
                  <span className={`block truncate font-semibold ${q > 0 ? "text-acento" : ""}`}>{it.nome}</span>
                  <span className="text-xs text-texto-suave tabular-nums">
                    {it.qtd}× {brl(it.precoUn)}
                  </span>
                </button>
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-borda disabled:opacity-40"
                  onClick={() => mudar(i, q - 1)}
                  disabled={q === 0}
                  aria-label="Menos"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-10 text-center font-black tabular-nums">
                  {q}
                  <span className="text-xs font-normal text-texto-suave">/{it.qtd}</span>
                </span>
                <button
                  className="grid h-9 w-9 place-items-center rounded-lg border border-borda disabled:opacity-40"
                  onClick={() => mudar(i, q + 1)}
                  disabled={q >= it.qtd}
                  aria-label="Mais"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-baseline justify-between border-t border-borda pt-3">
          <span className="text-sm text-texto-suave">{unidades} item(ns) dessa pessoa</span>
          <span className="text-2xl font-black text-acento tabular-nums">{brl(valor)}</span>
        </div>
        {tudo && (
          <p className="mt-2 text-xs font-semibold text-amber-600">
            Marcou a conta toda — pra isso use &quot;Fechar conta&quot;.
          </p>
        )}
        {passou && !tudo && (
          <p className="mt-2 text-xs font-semibold text-amber-600">
            Passa do que falta na conta ({brl(saldoVenda(venda))}) — parte já foi abatida.
          </p>
        )}
      </Modal>

      <ModalPagamento
        aberto={pagando}
        titulo={`Pagar separado · ${nomeComanda(venda)}`}
        aPagar={valor}
        permitePrazo={false}
        textoConfirmar="Receber"
        aoFechar={() => setPagando(false)}
        aoConfirmar={async (r) => {
          const atual = vendaPorId(venda.id) ?? venda;
          // Tira da mesa só o que ainda está lá (alguém pode ter mexido na conta).
          const restantes = atual.itens.map((it) => ({ ...it }));
          const pagos: VendaItem[] = [];
          for (const e of escolhidos) {
            let falta = e.qtd;
            for (const it of restantes) {
              if (falta <= 0) break;
              if (it.produtoId !== e.produtoId || it.precoUn !== e.precoUn || it.qtd <= 0) continue;
              const tira = Math.min(falta, it.qtd);
              it.qtd -= tira;
              falta -= tira;
            }
            if (e.qtd - falta > 0) pagos.push({ ...e, qtd: e.qtd - falta });
          }
          if (pagos.length === 0) {
            setPagando(false);
            return;
          }
          const separada = novaVenda(
            {
              tipo: atual.tipo,
              itens: pagos,
              mesa: atual.mesa,
              garcom: atual.garcom,
              // Aparece como "Mesa 5 · Pago separado".
              clienteNome: [nome.trim() || (atual.mesa ? "" : nomeComanda(atual)), "pago separado"]
                .filter(Boolean)
                .join(" · "),
              retirada: atual.retirada,
              obs: `Pago separado da comanda ${atual.numero}`,
            },
            proximoNumeroVenda(),
          );
          // Fica na pasta do dia da mesa (mesa de ontem paga hoje continua em ontem).
          if (atual.mesa) separada.abertaEm = atual.abertaEm;
          const quem = nome.trim();
          const final = await finalizar(separada, {
            ...r,
            pagamentos: r.pagamentos.map((pg) => (quem ? { ...pg, obs: quem } : pg)),
          });
          await salvarVenda({
            ...atual,
            itens: restantes.filter((it) => it.qtd > 0),
            atualizadoEm: new Date().toISOString(),
          });
          setPagando(false);
          aoPagar?.(final);
        }}
      />
    </>
  );
}

/**
 * Desconto na comanda aberta, sem finalizar: a conta impressa/enviada já sai
 * com ele. Na hora de finalizar ainda dá pra dar mais (soma com este).
 */
export function BotaoDesconto({ venda }: { venda: Venda }) {
  return <BotaoAjusteConta venda={venda} tipo="desconto" />;
}

/** Acréscimo na conta aberta (ex.: comanda que o cliente paga depois). */
export function BotaoAcrescimo({ venda }: { venda: Venda }) {
  return <BotaoAjusteConta venda={venda} tipo="acrescimo" />;
}

function BotaoAjusteConta({ venda, tipo }: { venda: Venda; tipo: "desconto" | "acrescimo" }) {
  const { vendaPorId, salvarVenda } = useDados();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [porcento, setPorcento] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const ehDesconto = tipo === "desconto";
  const nome = ehDesconto ? "Desconto" : "Acréscimo";
  const atualValor = ehDesconto ? venda.desconto || 0 : venda.acrescimo ?? 0;
  const subtotal = subtotalItens(venda.itens);
  const n = Math.max(0, paraNumero(texto));
  const valor = Math.round((porcento ? (subtotal * n) / 100 : n) * 100) / 100;
  const pago = venda.pagamentos.reduce((s, p) => s + p.valor, 0);
  const desconto = ehDesconto ? valor : venda.desconto || 0;
  const acrescimo = ehDesconto ? venda.acrescimo ?? 0 : valor;
  const totalNovo = Math.max(0, subtotal - desconto) + acrescimo;
  // Não deixa o total ficar abaixo do que já foi pago.
  const valido = totalNovo >= pago - 0.005;

  async function salvar() {
    const atual = vendaPorId(venda.id) ?? venda;
    setSalvando(true);
    try {
      await salvarVenda({
        ...atual,
        ...(ehDesconto ? { desconto: valor } : { acrescimo: valor || undefined }),
        atualizadoEm: new Date().toISOString(),
      });
      setAberto(false);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <button
        className="btn-secundario w-full"
        onClick={() => {
          setTexto(atualValor ? String(atualValor).replace(".", ",") : "");
          setPorcento(false);
          setAberto(true);
        }}
      >
        {ehDesconto ? <Percent className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        {atualValor > 0 ? `${nome}: ${brl(atualValor)}` : ehDesconto ? "Dar desconto" : "Dar acréscimo"}
      </button>

      <Modal
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={`${nome} · ${nomeComanda(venda)}`}
        rodape={
          <>
            {atualValor > 0 && (
              <button className="btn-secundario mr-auto" disabled={salvando} onClick={() => { setTexto("0"); setPorcento(false); }}>
                Tirar {nome.toLowerCase()}
              </button>
            )}
            <button className="btn-secundario" onClick={() => setAberto(false)}>
              Voltar
            </button>
            <button className="btn-primario" disabled={!valido || salvando} onClick={salvar}>
              {salvando ? "Salvando…" : "Aplicar"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-superficie-2 p-1">
            {[
              [false, "Em R$"],
              [true, "Em %"],
            ].map(([p, rotulo]) => (
              <button
                key={String(p)}
                type="button"
                onClick={() => setPorcento(p as boolean)}
                className={`rounded-lg py-2 text-sm font-bold transition ${porcento === p ? "bg-superficie shadow-sm" : "text-texto-suave"}`}
              >
                {rotulo as string}
              </button>
            ))}
          </div>
          <input
            id={`ajuste-${tipo}`}
            className="campo text-lg"
            inputMode="decimal"
            autoFocus
            placeholder={porcento ? "Ex.: 10" : "Ex.: 20,00"}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="space-y-1 text-sm">
            <p className="flex justify-between">
              <span className="text-texto-suave">Subtotal</span>
              <span className="tabular-nums">{brl(subtotal)}</span>
            </p>
            {desconto > 0 && (
              <p className="flex justify-between">
                <span className="text-texto-suave">Desconto</span>
                <span className="tabular-nums">− {brl(desconto)}</span>
              </p>
            )}
            {acrescimo > 0 && (
              <p className="flex justify-between">
                <span className="text-texto-suave">Acréscimo</span>
                <span className="tabular-nums">+ {brl(acrescimo)}</span>
              </p>
            )}
            <p className="flex justify-between font-bold">
              <span>Total da conta</span>
              <span className="tabular-nums">{brl(totalNovo)}</span>
            </p>
            {!valido && <p className="text-xs text-red-600">O desconto não pode deixar a conta abaixo do que já foi pago.</p>}
          </div>
        </div>
      </Modal>
    </>
  );
}
