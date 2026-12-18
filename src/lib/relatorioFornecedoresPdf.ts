import { EMPRESA } from "./empresa";
import { diaPagamento, type ResumoFornecedor } from "./relatorioFornecedores";

/* PDF das contas por fornecedor (em aberto + pagas no período), em A4. */

const brl = (n: number) =>
  `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (dia: string) => dia.slice(0, 10).split("-").reverse().join("/");

interface Coluna {
  titulo: string;
  largura: number;
  direita?: boolean;
}

export async function baixarPdfFornecedores(d: {
  de: string;
  ate: string;
  hoje: string;
  fornecedor: string | null;
  resumos: ResumoFornecedor[];
}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const M = 14;
  const L = 210 - M * 2;
  const FIM = 297 - 14;
  let y = M;

  const quebra = (altura: number) => {
    if (y + altura > FIM) {
      doc.addPage();
      y = M + 4;
      return true;
    }
    return false;
  };

  function titulo(t: string, tamanho = 11) {
    quebra(18);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(tamanho);
    doc.text(t, M, y);
    y += 6;
  }

  function tabela(colunas: Coluna[], linhas: string[][], rodape?: string[]) {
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
      y += 5.5;
    };
    const linha = (celulas: string[], negrito = false) => {
      doc.setFont("helvetica", negrito ? "bold" : "normal");
      doc.setFontSize(8.5);
      const partes = celulas.map((t, j) => doc.splitTextToSize(t, colunas[j].largura - 3) as string[]);
      const altura = Math.max(...partes.map((x) => x.length)) * 4 + 1.2;
      if (quebra(altura + 2)) cabecalho();
      let x = M + 1.5;
      partes.forEach((t, j) => {
        const c = colunas[j];
        doc.text(t, c.direita ? x + c.largura - 3 : x, y, c.direita ? { align: "right" } : undefined);
        x += c.largura;
      });
      y += altura;
      doc.setDrawColor(230);
      doc.line(M, y - 3.2, M + L, y - 3.2);
    };
    cabecalho();
    for (const l of linhas) linha(l);
    if (rodape) linha(rodape, true);
    y += 2;
  }

  const periodo = d.de === d.ate ? dataBR(d.de) : `${dataBR(d.de)} a ${dataBR(d.ate)}`;

  // ---------- Cabeçalho ----------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(EMPRESA.nome.toUpperCase(), M, y + 2);
  doc.setFontSize(12);
  doc.text("CONTAS POR FORNECEDOR", M + L, y + 2, { align: "right" });
  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(d.fornecedor ?? "Todos os fornecedores", M, y);
  doc.text(`Pagas de ${periodo}`, M + L, y, { align: "right" });
  y += 4.5;
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, M, y);
  doc.text("Em aberto: todas, de qualquer vencimento", M + L, y, { align: "right" });
  y += 4;

  const tot = d.resumos.reduce(
    (s, r) => ({ aberto: s.aberto + r.emAberto, vencido: s.vencido + r.vencido, pago: s.pago + r.pago }),
    { aberto: 0, vencido: 0, pago: 0 },
  );

  // ---------- Resumo por fornecedor ----------
  if (d.resumos.length > 1) {
    titulo("Resumo");
    tabela(
      [
        { titulo: "Fornecedor", largura: 76 },
        { titulo: "Em aberto", largura: 36, direita: true },
        { titulo: "Já vencido", largura: 34, direita: true },
        { titulo: "Pago no período", largura: L - 146, direita: true },
      ],
      d.resumos.map((r) => [r.nome, brl(r.emAberto), r.vencido > 0 ? brl(r.vencido) : "-", brl(r.pago)]),
      ["Total", brl(tot.aberto), tot.vencido > 0 ? brl(tot.vencido) : "-", brl(tot.pago)],
    );
  }

  // ---------- Detalhe de cada fornecedor ----------
  const cols: Coluna[] = [
    { titulo: "Descrição", largura: 92 },
    { titulo: "Vencimento", largura: 28 },
    { titulo: "Situação", largura: 32 },
    { titulo: "Valor", largura: L - 152, direita: true },
  ];
  for (const r of d.resumos) {
    titulo(r.nome, 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
      `Em aberto ${brl(r.emAberto)}${r.vencido > 0 ? ` (vencido ${brl(r.vencido)})` : ""} · Pago no período ${brl(r.pago)}`,
      M,
      y,
    );
    y += 5;
    if (r.abertas.length > 0) {
      tabela(
        cols,
        r.abertas.map((c) => [
          c.descricao,
          dataBR(c.vencimento),
          c.vencimento < d.hoje ? "VENCIDA" : "Em aberto",
          brl(c.valor),
        ]),
        ["Total em aberto", "", "", brl(r.emAberto)],
      );
    }
    if (r.pagas.length > 0) {
      tabela(
        cols,
        r.pagas.map((c) => [c.descricao, dataBR(c.vencimento), `Paga ${dataBR(diaPagamento(c))}`, brl(c.valor)]),
        ["Total pago no período", "", "", brl(r.pago)],
      );
    }
  }
  if (d.resumos.length === 0) {
    y += 4;
    doc.setFontSize(10);
    doc.text("Nenhuma conta em aberto nem paga no período.", M, y);
  }

  const nome = (d.fornecedor ?? "todos").normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase();
  doc.save(`contas-${nome}-${d.de}-a-${d.ate}.pdf`);
}
