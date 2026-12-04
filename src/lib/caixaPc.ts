/**
 * Cada computador do balcão tem o seu caixa (dois caixas abertos ao mesmo
 * tempo, um por computador). O caixa deste aparelho fica guardado no
 * navegador; todo pagamento recebido aqui é anotado nele.
 */
const CHAVE = "jardins-caixa-deste-pc";

export function caixaDestePc(): string | null {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

export function definirCaixaDestePc(id: string | null) {
  try {
    if (id) localStorage.setItem(CHAVE, id);
    else localStorage.removeItem(CHAVE);
  } catch {}
  window.dispatchEvent(new Event(CHAVE));
}

export const EVENTO_CAIXA_PC = CHAVE;
