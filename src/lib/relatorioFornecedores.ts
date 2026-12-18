import { diaLocal } from "./vendas";
import type { ContaPagar, Fornecedor } from "./types";

/*
 * Contas a pagar por fornecedor: o que está em aberto (hoje, qualquer
 * vencimento) e o que foi pago dentro do período escolhido. Conta sem
 * fornecedor fica de fora.
 */

export const SEM_FORNECEDOR = "Sem fornecedor";

export interface ResumoFornecedor {
  nome: string;
  abertas: ContaPagar[];
  pagas: ContaPagar[];
  emAberto: number;
  vencido: number;
  pago: number;
}

export const diaPagamento = (c: ContaPagar) => (c.pagoEm ? diaLocal(c.pagoEm) : c.vencimento);

export function nomeFornecedor(c: ContaPagar, fornecedores: Fornecedor[]): string {
  return (
    fornecedores.find((f) => f.id === c.fornecedorId)?.nome ?? c.fornecedorNome?.trim() ?? SEM_FORNECEDOR
  );
}

export function contasPorFornecedor(
  contas: ContaPagar[],
  fornecedores: Fornecedor[],
  de: string,
  ate: string,
  hoje: string,
): ResumoFornecedor[] {
  const mapa = new Map<string, ResumoFornecedor>();
  for (const c of contas) {
    const pagaNoPeriodo = c.pago && diaPagamento(c) >= de && diaPagamento(c) <= ate;
    if (c.pago && !pagaNoPeriodo) continue;
    const nome = nomeFornecedor(c, fornecedores);
    // Gasto do dia a dia sem fornecedor (gelo, luz…) não entra.
    if (nome === SEM_FORNECEDOR) continue;
    const r = mapa.get(nome) ?? { nome, abertas: [], pagas: [], emAberto: 0, vencido: 0, pago: 0 };
    if (c.pago) {
      r.pagas.push(c);
      r.pago += c.valor;
    } else {
      r.abertas.push(c);
      r.emAberto += c.valor;
      if (c.vencimento < hoje) r.vencido += c.valor;
    }
    mapa.set(nome, r);
  }
  for (const r of mapa.values()) {
    r.abertas.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    r.pagas.sort((a, b) => diaPagamento(a).localeCompare(diaPagamento(b)));
  }
  // Quem tem mais em aberto primeiro.
  return [...mapa.values()].sort((a, b) => b.emAberto - a.emAberto || b.pago - a.pago || a.nome.localeCompare(b.nome));
}
