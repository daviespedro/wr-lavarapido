import { jsPDF } from 'jspdf';

export interface DocumentTable {
  after: number;
  headers: string[];
  widths: number[];
  rows: string[][];
}

export async function buildDocument(title: string, lines: string[], table?: DocumentTable) {
  const logo = new Image();
  logo.src = '/brand-reference.png';
  await logo.decode();
  const crop = document.createElement('canvas');
  crop.width = 456; crop.height = 188;
  crop.getContext('2d')!.drawImage(logo, 77 * logo.width / 1952, 173 * logo.height / 1270,
    228 * logo.width / 1952, 94 * logo.height / 1270, 0, 0, crop.width, crop.height);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setProperties({ title });
  let y = 0;
  function header() {
    pdf.addImage(crop, 'PNG', 16, 13, 52, 21);
    pdf.setFont('helvetica', 'bold').setFontSize(18).text(title, 16, 44);
    pdf.setDrawColor(190, 0, 28).line(16, 48, 194, 48);
    pdf.setFont('helvetica', 'normal').setFontSize(11);
    y = 55;
  }
  header();
  function drawTable(data: DocumentTable) {
    function renderRow(cells: string[], headerRow: boolean) {
      let x = 16;
      if (headerRow) {
        pdf.setFillColor(245, 245, 245).rect(16, y - 4, 178, 7, 'F');
        pdf.setFont('helvetica', 'bold');
      }
      cells.forEach((cell, i) => {
        pdf.text(cell, x + 2, y);
        x += data.widths[i];
      });
      pdf.setFont('helvetica', 'normal');
      y += 5;
    }
    function tableHeader() {
      renderRow(data.headers, true);
      y += 2;
    }
    if (y > 265) { pdf.addPage(); header(); }
    tableHeader();
    for (const row of data.rows) {
      const cells = row.map((cell, i) => pdf.splitTextToSize(cell, data.widths[i] - 4) as string[]);
      const height = Math.max(...cells.map(cell => cell.length));
      for (let i = 0; i < height; i++) {
        if (y > 272) { pdf.addPage(); header(); tableHeader(); }
        renderRow(cells.map(cell => cell[i] ?? ''), false);
      }
      pdf.setDrawColor(215, 215, 215).line(16, y - 2, 194, y - 2);
      y += 3;
    }
  }
  for (const [index, line] of lines.entries()) {
    const emphasis = line.startsWith('TOTAL') || line.startsWith('SERVIÇOS');
    pdf.setFont('helvetica', emphasis ? 'bold' : 'normal');
    for (const segment of pdf.splitTextToSize(line, 178) as string[]) {
      if (y > 276) {
        pdf.addPage(); header();
        pdf.setFont('helvetica', emphasis ? 'bold' : 'normal');
      }
      pdf.text(segment, 16, y);
      y += 5;
    }
    y += 2;
    if (table?.after === index) drawTable(table);
  }
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
    pdf.setPage(i).setFont('helvetica', 'normal').setFontSize(9);
    pdf.text('WR Lava Rápido · ' + i + ' / ' + pdf.getNumberOfPages(), 16, 287);
  }
  async function image() {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '25px Arial';
    const wrapped = lines.flatMap(line => line.split('\n').flatMap(paragraph => {
      const result: string[] = [];
      let current = '';
      for (const word of paragraph.split(' ')) {
        if (ctx.measureText(current + ' ' + word).width > 880 && current) { result.push(current); current = word; }
        else current = current ? current + ' ' + word : word;
      }
      return [...result, current];
    }));
    canvas.height = 245 + wrapped.length * 38;
    ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(crop, 55, 34, 250, 103);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 38px Arial'; ctx.fillText(title, 55, 187, 890);
    ctx.font = '25px Arial';
    wrapped.forEach((line, i) => ctx.fillText(line, 55, 237 + i * 38, 890));
    return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Falha ao criar imagem.'))));
  }
  return { blob: pdf.output('blob'), image };
}
