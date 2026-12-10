import { EMPRESA } from "./empresa";
import type { Barra, LinhaSintetica, ProdutoVendido, Resumo } from "./relatorios";

/*
 * PDF do relatório de vendas (tela Relatórios). Gerado direto em arquivo:
 * no celular a impressão do navegador (window.print) muitas vezes não abre.
 */

const brl = (n: number) =>
  `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dataBR = (dia: string) => dia.split("-").reverse().join("/");

interface Coluna {
  titulo: string;
  largura: number;
  direita?: boolean;
}

export async function baixarPdfVendas(d: {
  de: string;
  ate: string;
  verCusto: boolean;
  geral: Resumo;
  linhas: LinhaSintetica[];
  formas: Barra[];
  categorias: Barra[];
  produtos: ProdutoVendido[];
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

  function titulo(t: string) {
    quebra(16);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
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
      doc.setFont("helvetica", "normal");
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

  // ---------- Cabeçalho ----------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(EMPRESA.nome.toUpperCase(), M, y + 2);
  doc.setFontSize(12);
  doc.text("RELATÓRIO DE VENDAS", M + L, y + 2, { align: "right" });
  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${EMPRESA.endereco} - ${EMPRESA.cidade}`, M, y);
  doc.text(d.de === d.ate ? dataBR(d.de) : `${dataBR(d.de)} a ${dataBR(d.ate)}`, M + L, y, { align: "right" });
  y += 4.5;
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, M, y);
  y += 6;

  // ---------- Resumo ----------
  const g = d.geral;
  titulo("Resumo");
  const resumo: [string, string][] = [
    ["Vendas", String(g.vendas)],
    ["Total vendido", brl(g.total)],
    ["Ticket médio", brl(g.ticketMedio)],
    ["Descontos", brl(g.descontos)],
    ["Unidades", num(g.unidades)],
    ...(d.verCusto
      ? ([
          ["Custo", brl(g.custo)],
          ["Lucro", `${brl(g.lucro)} (${num(Math.round(g.margem * 10) / 10)}%)`],
        ] as [string, string][])
      : []),
  ];
  doc.setFontSize(9.5);
  for (const [r, v] of resumo) {
    doc.setFont("helvetica", "normal");
    doc.text(r, M, y);
    doc.setFont("helvetica", "bold");
    doc.text(v, M + 70, y, { align: "right" });
    y += 5;
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  if (g.qtdCancelados > 0) {
    doc.text(`${g.qtdCancelados} venda(s) cancelada(s) somando ${brl(g.cancelados)} (fora do total).`, M, y);
    y += 4.5;
  }
  if (g.aReceber > 0) {
    doc.text(`${brl(g.aReceber)} do total ficou a prazo (fiado).`, M, y);
    y += 4.5;
  }
  doc.text("Comandas ainda abertas não entram: só vendas finalizadas.", M, y);
  y += 3;

  // ---------- Sintético (só quando tem mais de um período) ----------
  if (d.linhas.length > 1) {
    titulo("Vendas sintético");
    const cols: Coluna[] = d.verCusto
      ? [
          { titulo: "Período", largura: 42 },
          { titulo: "Vendas", largura: 18, direita: true },
          { titulo: "Total", largura: 32, direita: true },
          { titulo: "Ticket", largura: 26, direita: true },
          { titulo: "Desc.", largura: 22, direita: true },
          { titulo: "Lucro", largura: L - 140, direita: true },
        ]
      : [
          { titulo: "Período", largura: 60 },
          { titulo: "Vendas", largura: 22, direita: true },
          { titulo: "Total", largura: 40, direita: true },
          { titulo: "Ticket", largura: 30, direita: true },
          { titulo: "Desc.", largura: L - 152, direita: true },
        ];
    const lin = (l: Resumo & { rotulo: string }) => [
      l.rotulo,
      String(l.vendas),
      brl(l.total),
      brl(l.ticketMedio),
      brl(l.descontos),
      ...(d.verCusto ? [brl(l.lucro)] : []),
    ];
    tabela(cols, d.linhas.map(lin), lin({ ...g, rotulo: "Total" }));
  }

  // ---------- Formas e categorias ----------
  const barras = (t: string, lista: Barra[]) => {
    if (lista.length === 0) return;
    titulo(t);
    const total = lista.reduce((s, b) => s + b.valor, 0);
    tabela(
      [
        { titulo: "", largura: L - 70 },
        { titulo: "%", largura: 25, direita: true },
        { titulo: "Valor", largura: 45, direita: true },
      ],
      lista.map((b) => [b.rotulo, total ? `${num(Math.round((b.valor / total) * 1000) / 10)}%` : "", brl(b.valor)]),
    );
  };
  barras("Por forma de pagamento", d.formas);
  barras("Por categoria", d.categorias);

  // ---------- Produtos ----------
  titulo(`Produtos vendidos (${d.produtos.length})`);
  if (d.produtos.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.text("Nenhum produto vendido no período.", M, y);
  } else {
    const cols: Coluna[] = [
      { titulo: "#", largura: 10 },
      { titulo: "Produto", largura: d.verCusto ? L - 102 : L - 72 },
      { titulo: "Qtd", largura: 22, direita: true },
      { titulo: "Vendido", largura: 40, direita: true },
      ...(d.verCusto ? [{ titulo: "Lucro", largura: 30, direita: true }] : []),
    ];
    tabela(
      cols,
      d.produtos.map((p, i) => [
        String(i + 1),
        p.nome,
        num(p.qtd),
        brl(p.valor),
        ...(d.verCusto ? [brl(p.valor - p.custo)] : []),
      ]),
    );
  }

  doc.save(`vendas-${d.de}${d.de === d.ate ? "" : `-a-${d.ate}`}.pdf`);
}
