import { EMPRESA } from "./empresa";
import { ROTULO_FORMA, diaMovimento, numeroVenda } from "./vendas";
import { nomeComanda } from "./pedidos";
import { nomeMes } from "./gastos";
import type { FormaPagamento, Venda } from "./types";

/*
 * PDF de tudo que entrou numa forma de pagamento no mês (ex.: todo o Pix),
 * pra conferir com o extrato do banco. Mesmo estilo do relatório do caixa.
 */

const brl = (n: number) =>
  `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (dia: string) => dia.split("-").reverse().join("/");
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export async function baixarPdfForma(mes: string, forma: FormaPagamento, vendas: Venda[]) {
  const linhas = vendas
    .filter((v) => v.status !== "CANCELADA")
    .flatMap((v) =>
      v.pagamentos.filter((p) => p.forma === forma).map((p) => ({ v, p, dia: diaMovimento(p.data) })),
    )
    .filter((x) => x.dia.startsWith(mes))
    .sort((a, b) => a.p.data.localeCompare(b.p.data));
  const total = linhas.reduce((s, x) => s + x.p.valor, 0);

  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const M = 14;
  const L = 210 - M * 2;
  const FIM = 297 - 16;
  let y = M;

  // ---------- Cabeçalho ----------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(EMPRESA.nome.toUpperCase(), M, y + 2);
  doc.setFontSize(12);
  doc.text(`RECEBIDO EM ${ROTULO_FORMA[forma].toUpperCase()}`, M + L, y + 2, { align: "right" });
  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${EMPRESA.endereco} - ${EMPRESA.cidade}`, M, y);
  doc.text(nomeMes(mes), M + L, y, { align: "right" });
  y += 4.5;
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, M, y);
  y += 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`Total: ${brl(total)}`, M, y);
  doc.text(`${linhas.length} recebimento(s)`, M + L, y, { align: "right" });
  y += 8;

  // ---------- Tabela ----------
  const colunas = [
    { titulo: "Data", largura: 22 },
    { titulo: "Hora", largura: 16 },
    { titulo: "Nº", largura: 20 },
    { titulo: "Cliente / produtos", largura: L - 98 },
    { titulo: "Valor", largura: 40, direita: true },
  ];
  const cabecalho = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setFillColor(240, 240, 240);
    doc.rect(M, y - 4, L, 6, "F");
    let x = M + 1.5;
    for (const c of colunas) {
      doc.text(c.titulo, c.direita ? x + c.largura - 3 : x, y, c.direita ? { align: "right" } : undefined);
      x += c.largura;
    }
    y += 5;
    doc.setFont("helvetica", "normal");
  };

  if (linhas.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.text("Nada recebido nessa forma no mês.", M, y);
  } else {
    cabecalho();
    let diaAnterior = "";
    let somaDia = 0;
    const subtotal = () => {
      doc.setFont("helvetica", "bold");
      doc.text(`Total do dia ${dataBR(diaAnterior)}: ${brl(somaDia)}`, M + L - 1.5, y, { align: "right" });
      doc.setFont("helvetica", "normal");
      y += 6;
    };
    for (const [i, { v, p, dia }] of linhas.entries()) {
      // Entrada importada da planilha: é o total do dia, sem venda nem hora.
      const planilha = v.vendaSistema !== undefined;
      const celulas = [
        dataBR(dia),
        planilha ? "-" : hora(p.data),
        planilha ? "-" : numeroVenda(v.numero),
        planilha
          ? "Total do dia (planilha de fechamento, sem os produtos)"
          : `${v.mesa || v.clienteNome ? nomeComanda(v) : "Consumidor final"}
${v.itens
              .map((i) => `${i.qtd}x ${i.nome}`)
              .join(", ")}`,
        brl(p.valor),
      ];
      const partes = celulas.map((t, j) => doc.splitTextToSize(t, colunas[j].largura - 3) as string[]);
      const altura = Math.max(...partes.map((x) => x.length)) * 4 + 1.2;
      if (y + altura + 6 > FIM) {
        doc.addPage();
        y = M + 4;
        cabecalho();
      }
      doc.setFontSize(8.5);
      let x = M + 1.5;
      partes.forEach((t, j) => {
        const c = colunas[j];
        doc.text(t, c.direita ? x + c.largura - 3 : x, y, c.direita ? { align: "right" } : undefined);
        x += c.largura;
      });
      y += altura;
      doc.setDrawColor(230);
      doc.line(M, y - 3.2, M + L, y - 3.2);

      diaAnterior = dia;
      somaDia += p.valor;
      if (linhas[i + 1]?.dia !== dia) {
        subtotal();
        somaDia = 0;
      }
    }
  }

  doc.save(`${ROTULO_FORMA[forma].toLowerCase().replace(/\s+/g, "-")}-${mes}.pdf`);
}
