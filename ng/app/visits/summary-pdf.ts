import { jsPDF } from 'jspdf';
import type { Summary } from './summary';

/** In millimetres, on A4. */
const MARGIN = 20;
const WIDTH = 210 - 2 * MARGIN;
const BOTTOM = 297 - 25;
const FOOTER = 297 - 12;
/** The first column of a table; the others share the rest. */
const FIRST = 55;
const GAP = 4;

/** Loaded on demand, because jsPDF is large. Expects text that `printable` has gone through. */
export function summaryPdf({ title, intro, sections, footer }: Summary): jsPDF {
  const doc = new jsPDF({ format: 'a4' });
  doc.setProperties({ title });
  doc.setLanguage('en');
  let y = MARGIN;

  const need = (height: number) => {
    if (y + height <= BOTTOM) return;
    doc.addPage();
    y = MARGIN;
  };
  /** One row of cells side by side. A long one goes on over the end of the page. */
  const row = (cells: readonly string[], size: number, style: 'normal' | 'bold' = 'normal') => {
    doc.setFont('helvetica', style).setFontSize(size);
    const line = size * 0.48;
    const other = (WIDTH - FIRST) / (cells.length - 1);
    const left = (index: number) => (index === 0 ? MARGIN : MARGIN + FIRST + (index - 1) * other);
    const width = (index: number) => (cells.length === 1 ? WIDTH : (index === 0 ? FIRST : other) - GAP);
    const wrapped = cells.map((cell, index) => doc.splitTextToSize(cell, width(index)) as string[]);
    for (let at = 0; at < Math.max(...wrapped.map(({ length }) => length)); at++) {
      need(line);
      y += line;
      wrapped.forEach((lines, index) => {
        if (lines[at]) doc.text(lines[at], left(index), y);
      });
    }
  };

  row([title], 22, 'bold');
  y += 2;
  for (const text of intro) row([text], 11);

  for (const { heading, columns, rows, note } of sections) {
    y += 9;
    // Keeps a heading together with its first row.
    need(26);
    row([heading], 14, 'bold');
    y += 2;
    doc.setLineWidth(0.5).line(MARGIN, y, MARGIN + WIDTH, y);
    y += 1;
    if (columns && rows.length > 0) row(columns, 9, 'bold');
    for (const cells of rows) {
      y += 1;
      row(cells, 10.5);
    }
    if (note) {
      y += 1;
      row([note], rows.length > 0 ? 9 : 10.5);
    }
  }

  const pages = doc.getNumberOfPages();
  doc.setFont('helvetica', 'normal').setFontSize(9);
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.text(footer, MARGIN, FOOTER);
    if (pages > 1) doc.text(`Page ${page} of ${pages}`, MARGIN + WIDTH, FOOTER, { align: 'right' });
  }
  return doc;
}
