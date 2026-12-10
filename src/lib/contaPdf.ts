import { EMPRESA } from "./empresa";
import { ROTULO_FORMA, numeroVenda, pagoVenda, saldoVenda, subtotalItens, totalVenda } from "./vendas";
import { nomeComanda } from "./pedidos";
import type { Venda } from "./types";

/*
 * Conta da comanda (ou comprovante da venda) em PDF A4, pra mandar pro
 * cliente pelo WhatsApp. No celular abre o "compartilhar" com o arquivo;
 * onde não dá, baixa o arquivo.
 */

const brl = (n: number) =>
  `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export async function gerarContaPdf(v: Venda): Promise<File> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const M = 16;
  const L = 210 - M * 2;
  const FIM = 297 - 18;
  let y = M + 2;
  const aberta = v.status === "ABERTA";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(EMPRESA.nome.toUpperCase(), M, y);
  doc.setFontSize(12);
  doc.text(aberta ? "CONTA" : "COMPROVANTE", M + L, y, { align: "right" });
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${EMPRESA.endereco} - ${EMPRESA.cidade}`, M, y);
  doc.text(`${v.tipo === "COMANDA" ? "Comanda" : "Venda"} ${numeroVenda(v.numero)}`, M + L, y, { align: "right" });
  y += 4.5;
  if (EMPRESA.telefone) doc.text(`Tel ${EMPRESA.telefone}`, M, y);
  doc.text(dataHora(v.finalizadaEm ?? new Date().toISOString()), M + L, y, { align: "right" });
  y += 9;

  if (v.mesa || v.clienteNome) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(nomeComanda(v), M, y);
    y += 8;
  }

  // Itens
  const cabecalho = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setFillColor(240, 240, 240);
    doc.rect(M, y - 4.2, L, 6.2, "F");
    doc.text("Produto", M + 2, y);
    doc.text("Qtd", M + 118, y, { align: "right" });
    doc.text("Preço", M + 148, y, { align: "right" });
    doc.text("Total", M + L - 2, y, { align: "right" });
    y += 6;
    doc.setFont("helvetica", "normal");
  };
  cabecalho();
  doc.setFontSize(10);
  for (const it of v.itens) {
    const nome = doc.splitTextToSize(`${it.nome}${it.retirada ? " (retirada)" : ""}`, 100) as string[];
    const altura = nome.length * 4.6 + 1.4;
    if (y + altura > FIM) {
      doc.addPage();
      y = M + 4;
      cabecalho();
      doc.setFontSize(10);
    }
    doc.text(nome, M + 2, y);
    doc.text(String(it.qtd), M + 118, y, { align: "right" });
    doc.text(brl(it.precoUn), M + 148, y, { align: "right" });
    doc.text(brl(it.qtd * it.precoUn), M + L - 2, y, { align: "right" });
    y += altura;
    doc.setDrawColor(230);
    doc.line(M, y - 3.6, M + L, y - 3.6);
  }

  // Totais
  if (y + 40 > FIM) {
    doc.addPage();
    y = M + 4;
  }
  y += 3;
  const par = (rotulo: string, valor: string, forte = false) => {
    doc.setFont("helvetica", forte ? "bold" : "normal");
    doc.setFontSize(forte ? 13 : 10);
    doc.text(rotulo, M + L - 50, y, { align: "right" });
    doc.text(valor, M + L - 2, y, { align: "right" });
    y += forte ? 7 : 5.5;
  };
  par("Itens", String(v.itens.reduce((s, i) => s + i.qtd, 0)));
  if (v.desconto > 0 || (v.acrescimo ?? 0) > 0) par("Subtotal", brl(subtotalItens(v.itens)));
  if (v.desconto > 0) par("Desconto", `- ${brl(v.desconto)}`);
  if ((v.acrescimo ?? 0) > 0) par("Acréscimo", `+ ${brl(v.acrescimo ?? 0)}`);
  par("TOTAL", brl(totalVenda(v)), true);
  if ((v.creditoUsado ?? 0) > 0) par("Crédito do cliente", brl(v.creditoUsado ?? 0));
  for (const p of v.pagamentos) par(`${p.obs ? `${p.obs} - ` : ""}${ROTULO_FORMA[p.forma]}`, brl(p.valor));
  const falta = Math.max(0, saldoVenda(v));
  if (falta > 0.005) {
    if (pagoVenda(v) > 0) par("Já pago", brl(pagoVenda(v)));
    par(aberta ? "A PAGAR" : "EM ABERTO", brl(falta), true);
  }

  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(120);
  doc.text("Não é documento fiscal. Obrigado pela preferência!", M + L / 2, y, { align: "center" });

  const quem = (v.mesa || v.clienteNome ? nomeComanda(v) : "venda")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  const nome = `conta-${quem}-${numeroVenda(v.numero).replace(/\D/g, "")}.pdf`;
  return new File([doc.output("blob")], nome, { type: "application/pdf" });
}

/** Celular: abre o compartilhar (WhatsApp etc.). Computador: baixa o arquivo. */
export async function enviarContaPdf(v: Venda) {
  const arquivo = await gerarContaPdf(v);
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: `Conta - ${EMPRESA.nome}` });
      return;
    } catch (e) {
      // Fechou o compartilhar: não é erro.
      if ((e as Error).name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
