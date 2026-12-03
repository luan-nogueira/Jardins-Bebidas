export interface ComId {
  id: string;
}

/**
 * Contrato mínimo que as duas fontes de dados (navegador e Firestore)
 * precisam cumprir. As telas não sabem qual das duas está ativa.
 */
export interface ColecaoAdapter<T extends ComId> {
  /**
   * Escuta a coleção em tempo real. Devolve a função que cancela a escuta.
   * Com `filtro`, só traz parte dela (cada documento lido conta na cota).
   */
  observar(callback: (itens: T[]) => void, filtro?: Filtro): () => void;
  salvar(item: T): Promise<void>;
  /** Grava muitos de uma vez (importação) — uma notificação só pra tela. */
  salvarLote(itens: T[]): Promise<void>;
  /**
   * Soma `delta` a um campo numérico direto no banco (e grava `extras`
   * junto), sem partir do valor que a tela tem — duas gravações seguidas
   * não apagam uma a outra.
   */
  somar(id: string, campo: string, delta: number, extras?: Record<string, unknown>): Promise<void>;
  /** Grava só estes campos do documento (undefined apaga o campo). */
  atualizar(id: string, campos: Record<string, unknown>): Promise<void>;
  remover(id: string): Promise<void>;
}

/** Recorte simples de uma coleção — consultas de um campo só (sem índice composto). */
export type Filtro =
  | { campo: string; igual: string | number | boolean }
  | { campo: string; aPartirDe: string }
  | { maiorPor: string };

export function passaNoFiltro(item: Record<string, unknown>, f: Filtro): boolean {
  if ("igual" in f) return item[f.campo] === f.igual;
  if ("aPartirDe" in f) return typeof item[f.campo] === "string" && (item[f.campo] as string) >= f.aPartirDe;
  return true;
}

export const COLECOES = [
  "produtos",
  "clientes",
  "fornecedores",
  "vendas",
  "movimentos",
  "contasPagar",
  "usuarios",
  "pedidos",
  "caixas",
] as const;

export type NomeColecao = (typeof COLECOES)[number];

export function novoId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
