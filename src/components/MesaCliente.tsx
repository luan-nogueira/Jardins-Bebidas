"use client";

import { useState } from "react";
import { Clock, UserPen } from "lucide-react";
import { Modal } from "@/components/ui";
import { SeletorCliente, useAcoesVenda } from "@/components/Vendas";
import { useDados } from "@/lib/store";
import { brl, hojeISO, normalizar, somarDias } from "@/lib/format";
import { saldoVenda } from "@/lib/vendas";
import { nomeComanda } from "@/lib/pedidos";
import type { Cliente, Venda } from "@/lib/types";

/** Pôr ou trocar o nome de quem está na mesa (o garçom pode ter esquecido). */
export function BotaoNomeMesa({ venda, className = "btn-secundario w-full" }: { venda: Venda; className?: string }) {
  const { salvarVenda, vendaPorId } = useDados();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const atual = vendaPorId(venda.id) ?? venda;
      const novo = nome.trim();
      const { clienteNome: _n, clienteId: _i, ...resto } = atual;
      // Mudou o nome: deixa de ser o cliente cadastrado de antes.
      const manterId = atual.clienteId && novo === atual.clienteNome;
      await salvarVenda({
        ...resto,
        ...(novo && { clienteNome: novo }),
        ...(manterId && { clienteId: atual.clienteId }),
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
        type="button"
        className={className}
        onClick={() => {
          setNome(venda.clienteNome ?? "");
          setAberto(true);
        }}
      >
        <UserPen className="h-4 w-4" />
        {venda.clienteNome ? "Trocar nome" : "Pôr nome na mesa"}
      </button>
      <Modal
        aberto={aberto}
        aoFechar={() => !salvando && setAberto(false)}
        titulo={venda.clienteNome ? "Trocar nome" : "Nome de quem está na mesa"}
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setAberto(false)} disabled={salvando}>
              Voltar
            </button>
            <button className="btn-primario" onClick={salvar} disabled={salvando}>
              Salvar
            </button>
          </>
        }
      >
        <label className="rotulo" htmlFor="nome-mesa">
          Nome
        </label>
        <input
          id="nome-mesa"
          autoFocus
          className="campo"
          placeholder="Ex.: Carlos"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !salvando && salvar()}
        />
        <p className="mt-2 text-xs text-texto-suave">Aparece embaixo do valor, no quadrado da mesa.</p>
      </Modal>
    </>
  );
}

/**
 * Cliente vai pagar outro dia: fecha a mesa sem receber, a conta vai pro
 * cadastro do cliente (aba Externa → A receber) e a mesa fica livre.
 */
export function BotaoAcertarDepois({
  venda,
  aoConcluir,
  className = "btn-secundario w-full",
}: {
  venda: Venda;
  aoConcluir: () => void;
  className?: string;
}) {
  const { clientes, salvarVenda, vendaPorId } = useDados();
  const { finalizar } = useAcoesVenda();
  const [aberto, setAberto] = useState(false);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [vencimento, setVencimento] = useState("");
  const [salvando, setSalvando] = useState(false);
  const falta = Math.max(0, saldoVenda(vendaPorId(venda.id) ?? venda));

  function abrir() {
    // Já tem cliente cadastrado, ou um cadastrado com o mesmo nome digitado pelo garçom.
    const achado =
      clientes.find((c) => c.id === venda.clienteId) ??
      (venda.clienteNome
        ? clientes.find((c) => c.ativo !== false && normalizar(c.nome) === normalizar(venda.clienteNome!))
        : undefined);
    setCliente(achado ?? null);
    setVencimento(somarDias(hojeISO(), 7));
    setAberto(true);
  }

  async function confirmar() {
    if (!cliente) return;
    setSalvando(true);
    try {
      const atual = vendaPorId(venda.id) ?? venda;
      const comCliente: Venda = { ...atual, clienteId: cliente.id, clienteNome: cliente.nome };
      await salvarVenda({ ...comCliente, atualizadoEm: new Date().toISOString() });
      await finalizar(comCliente, { pagamentos: [], vencimento });
      setAberto(false);
      aoConcluir();
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={venda.itens.length === 0} onClick={abrir}>
        <Clock className="h-4 w-4" />
        Cliente vai acertar depois
      </button>
      <Modal
        aberto={aberto}
        aoFechar={() => !salvando && setAberto(false)}
        titulo="Cliente vai acertar depois"
        rodape={
          <>
            <button className="btn-secundario" onClick={() => setAberto(false)} disabled={salvando}>
              Voltar
            </button>
            <button className="btn-primario" onClick={confirmar} disabled={!cliente || !vencimento || salvando}>
              {salvando ? "Salvando…" : "Liberar a mesa"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-texto-suave">
            <strong className="text-texto">{nomeComanda(venda)}</strong> fica fechada sem receber agora. Os{" "}
            <strong className="text-texto">{brl(falta)}</strong> vão para a conta do cliente, em Comandas → Externa → A
            receber, e a mesa fica livre na hora.
          </p>
          <SeletorCliente clienteId={cliente?.id ?? ""} aoMudar={setCliente} obrigatorio />
          {!cliente && venda.clienteNome && (
            <p className="text-xs text-texto-suave">
              &quot;{venda.clienteNome}&quot; ainda não tem cadastro: toque no botão ao lado para cadastrar (nome e
              telefone).
            </p>
          )}
          <div>
            <label className="rotulo" htmlFor="venc-depois">
              Combinou de pagar até
            </label>
            <input
              id="venc-depois"
              type="date"
              className="campo"
              min={hojeISO()}
              value={vencimento}
              onChange={(e) => setVencimento(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </>
  );
}
