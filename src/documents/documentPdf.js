// Client-side PDF bytes for structured documents (same shape as renderDocumentHtml).
// Download uses this so the button saves a file instead of opening the print dialog.

import { DOCUMENT_COLUMNS, INVOICE_COLUMNS, INVOICE_WIDTHS } from './documentHtml';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 28;
const CONTENT_W = PAGE_W - MARGIN * 2;
const LINE = 0.7;

/** Helvetica StandardEncoding only has ASCII — normalize fancy separators first. */
const toPdfAscii = (value) =>
  String(value ?? '')
    .replace(/\u20b9/g, 'Rs.')
    .replace(/[\u00B7\u2022\u2023\u2219\u25CF\u25E6]/g, '-') // · • etc.
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u00A0/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');

const pdfEscape = (value) =>
  toPdfAscii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const text = (value) => {
  if (value == null || value === '') return '-';
  return toPdfAscii(value);
};

/** Split an unbroken token so long IDs fit the column width. */
const chunkToken = (token, maxChars) => {
  if (token.length <= maxChars) return [token];
  const parts = [];
  for (let i = 0; i < token.length; i += maxChars) {
    parts.push(token.slice(i, i + maxChars));
  }
  return parts;
};

const wrapParagraph = (paragraph, limit) => {
  const words = paragraph.split(/[ \t]+/).filter(Boolean);
  const lines = [];
  let current = '';
  const pushCurrent = () => {
    if (current) lines.push(current);
    current = '';
  };
  for (const word of words) {
    for (const piece of chunkToken(word, limit)) {
      const candidate = current ? `${current} ${piece}` : piece;
      if (candidate.length > limit && current) {
        pushCurrent();
        current = piece;
      } else {
        current = candidate;
      }
    }
  }
  pushCurrent();
  return lines;
};

const wrapLines = (value, maxChars) => {
  const limit = Math.max(4, maxChars);
  const raw = text(value);
  if (!raw.trim()) return ['-'];
  const lines = raw
    .split(/\r?\n/)
    .flatMap((paragraph) => (paragraph.trim() ? wrapParagraph(paragraph, limit) : []));
  return lines.length ? lines : ['-'];
};

const charWidth = (size) => size * 0.5;

const buildPdf = (draw) => {
  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontReg = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const stream = draw({ fontReg, fontBold }).join('\n');
  const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  const pageId = add(
    `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontReg} 0 R /F2 ${fontBold} 0 R >> >> >>`,
  );
  const pagesId = add(`<< /Type /Pages /Kids [${pageId} 0 R] /Count 1 >>`);
  objects[pageId - 1] = objects[pageId - 1].replace('/Parent 0 0 R', `/Parent ${pagesId} 0 R`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let offset = 0;
  const header = '%PDF-1.4\n';
  offset += header.length;
  const xref = [0];
  const body = objects
    .map((object, index) => {
      const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
      xref.push(offset);
      offset += chunk.length;
      return chunk;
    })
    .join('');
  const xrefStart = offset;
  const xrefTable = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...xref.slice(1).map((pos) => `${String(pos).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF',
  ].join('\n');
  return new TextEncoder().encode(header + body + xrefTable);
};

/** @param {import('./documentData').StructuredDocumentInput} input */
export const createDocumentPdfBytes = (input) => {
  const invoice = input?.variant === 'invoice';
  const customColumns = Array.isArray(input?.columns) && input.columns.length ? input.columns : null;
  const columns = customColumns
    ? customColumns.map((column) => column.label)
    : invoice
      ? INVOICE_COLUMNS
      : DOCUMENT_COLUMNS;
  const colWeights = customColumns
    ? customColumns.map((column) => column.width || Math.floor(100 / customColumns.length))
    : invoice
      ? INVOICE_WIDTHS
      : [6, 31, 7, 10, 16, 14, 16];
  const weightSum = colWeights.reduce((sum, value) => sum + value, 0) || 1;
  const colWidths = colWeights.map((weight) => (CONTENT_W * weight) / weightSum);
  const items = input?.lineItems?.length
    ? input.lineItems
    : [{ sno: 1, description: '-', qty: '-', rate: '-', taxableValue: '-', tax: '-', total: '-' }];

  return buildPdf(() => {
    const cmds = [];
    let y = PAGE_H - MARGIN;

    const strokeRect = (x, top, w, h) => {
      cmds.push(`${LINE} w`, `${x.toFixed(2)} ${(top - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    };
    const fillText = (str, x, baseline, size = 9, bold = false) => {
      cmds.push(
        'BT',
        `/${bold ? 'F2' : 'F1'} ${size} Tf`,
        `${x.toFixed(2)} ${baseline.toFixed(2)} Td`,
        `(${pdfEscape(str)}) Tj`,
        'ET',
      );
    };
    const writeWrapped = (str, x, baseline, maxW, size = 9, bold = false, leading = size + 2) => {
      const lines = wrapLines(str, Math.max(8, Math.floor(maxW / charWidth(size))));
      lines.forEach((line, index) => {
        fillText(line, x, baseline - index * leading, size, bold);
      });
      return lines.length * leading;
    };

    const brand = String(input?.brand || (invoice ? 'AyurMuni' : '')).trim();
    const heading = String(input?.documentHeading || (invoice ? 'INVOICE' : '')).trim();
    if (invoice && (brand || heading)) {
      if (brand) {
        const brandSize = 14;
        const brandWidth = text(brand).length * charWidth(brandSize);
        fillText(text(brand), MARGIN + Math.max(0, (CONTENT_W - brandWidth) / 2), y - brandSize, brandSize, true);
        y -= brandSize + 6;
      }
      if (heading) {
        const headSize = 11;
        const headWidth = text(heading).length * charWidth(headSize);
        fillText(text(heading), MARGIN + Math.max(0, (CONTENT_W - headWidth) / 2), y - headSize, headSize, true);
        y -= headSize + 10;
      }
    } else if (heading) {
      fillText(text(heading), MARGIN, y - 12, 12, true);
      y -= 22;
    }

    const parties = [input?.from, input?.billTo, input?.shipTo].filter(
      (block) => block && (block.title || (block.lines || []).some(Boolean)),
    );
    if (parties.length) {
      const boxW = CONTENT_W / parties.length;
      const pad = 6;
      const titleSize = 10;
      const bodySize = 9;
      const lineH = bodySize + 2;
      const heights = parties.map((block) => {
        const title = invoice
          ? (() => {
              const t = String(block.title || '').trim();
              if (/^from$/i.test(t)) return 'Sender:';
              return t.endsWith(':') ? t : `${t}:`;
            })()
          : block.title || '';
        const lines = (block.lines || []).filter(Boolean);
        const wrapped = lines.flatMap((line, index) =>
          wrapLines(line, Math.max(8, Math.floor((boxW - pad * 2) / charWidth(index === 0 ? bodySize : bodySize)))),
        );
        return pad * 2 + titleSize + 4 + Math.max(1, wrapped.length) * lineH;
      });
      const boxH = Math.max(72, ...heights);
      parties.forEach((block, index) => {
        const x = MARGIN + index * boxW;
        strokeRect(x, y, boxW, boxH);
        let cursor = y - pad - titleSize;
        const title = invoice
          ? (() => {
              const t = String(block.title || '').trim();
              if (/^from$/i.test(t)) return 'Sender:';
              return t.endsWith(':') ? t : `${t}:`;
            })()
          : block.title || '';
        fillText(text(title), x + pad, cursor, titleSize, true);
        cursor -= 4;
        const lines = (block.lines || []).filter(Boolean);
        lines.forEach((line, lineIndex) => {
          const used = writeWrapped(
            line,
            x + pad,
            cursor - bodySize,
            boxW - pad * 2,
            bodySize,
            lineIndex === 0,
            lineH,
          );
          cursor -= used;
        });
      });
      y -= boxH;
    }

    const leftMeta = input?.leftMeta || [];
    const rightMeta = input?.rightMeta || [];
    const metaCols = [
      { heading: invoice ? input?.leftMetaTitle || 'Invoice Details-' : '', fields: leftMeta },
      { heading: '', fields: rightMeta },
    ];
    const metaW = CONTENT_W / metaCols.length;
    const metaPad = 6;
    const metaSize = 8;
    const metaLeading = metaSize + 3;
    const metaFieldGap = 4;
    const metaInnerW = metaW - metaPad * 2;
    const metaMaxChars = Math.max(8, Math.floor(metaInnerW / charWidth(metaSize)));
    const fieldLines = (field) =>
      wrapLines(`${text(field.label)}: ${text(field.value)}`, metaMaxChars);
    const metaHeights = metaCols.map((col) => {
      const headingH = col.heading ? metaSize + 6 : 0;
      const fieldsH = col.fields.length
        ? col.fields.reduce((sum, field, index) => {
            const lines = fieldLines(field).length;
            return sum + lines * metaLeading + (index > 0 ? metaFieldGap : 0);
          }, 0)
        : metaLeading;
      return metaPad * 2 + headingH + fieldsH;
    });
    const metaH = Math.max(56, ...metaHeights);
    metaCols.forEach((col, index) => {
      const x = MARGIN + index * metaW;
      strokeRect(x, y, metaW, metaH);
      let cursor = y - metaPad - metaSize;
      if (col.heading) {
        fillText(text(col.heading), x + metaPad, cursor, 9, true);
        cursor -= metaSize + 6;
      }
      col.fields.forEach((field, fieldIndex) => {
        if (fieldIndex > 0) cursor -= metaFieldGap;
        const used = writeWrapped(
          `${text(field.label)}: ${text(field.value)}`,
          x + metaPad,
          cursor,
          metaInnerW,
          metaSize,
          false,
          metaLeading,
        );
        cursor -= used;
      });
    });
    y -= metaH;

    const headerH = 28;
    const rowPad = 5;
    const rowSize = 8;
    const rowLeading = rowSize + 2;
    const cellValues = (item) =>
      customColumns
        ? customColumns.map((column) => item[column.key])
        : invoice
          ? [item.sno, item.description, item.qty, item.rate, item.taxableValue, item.total]
          : [item.sno, item.description, item.qty, item.rate, item.taxableValue, item.tax, item.total];

    const rowHeights = items.map((item) => {
      const values = cellValues(item);
      const lines = values.map((value, index) =>
        wrapLines(value, Math.max(4, Math.floor((colWidths[index] - 8) / charWidth(rowSize)))),
      );
      return Math.max(22, Math.max(...lines.map((line) => line.length)) * rowLeading + rowPad * 2);
    });

    const drawTableRow = (values, top, height, bold = false) => {
      strokeRect(MARGIN, top, CONTENT_W, height);
      let x = MARGIN;
      values.forEach((value, index) => {
        if (index > 0) {
          cmds.push(
            `${LINE} w`,
            `${x.toFixed(2)} ${(top - height).toFixed(2)} m`,
            `${x.toFixed(2)} ${top.toFixed(2)} l S`,
          );
        }
        const numeric = customColumns ? Boolean(customColumns[index]?.numeric) : index >= 2;
        const lines = numeric
          ? [text(value).replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim() || '-']
          : wrapLines(value, Math.max(4, Math.floor((colWidths[index] - 8) / charWidth(rowSize))));
        lines.forEach((line, lineIndex) => {
          const baseline = top - rowPad - rowSize - lineIndex * rowLeading;
          if (numeric) {
            const tw = line.length * rowSize * 0.62;
            const left = x + 6;
            const preferred = x + colWidths[index] - 8 - tw;
            fillText(line, Math.max(left, preferred), baseline, rowSize, bold);
          } else {
            fillText(line, x + 4, baseline, rowSize, bold);
          }
        });
        x += colWidths[index];
      });
    };

    drawTableRow(columns, y, headerH, true);
    y -= headerH;
    items.forEach((item, index) => {
      drawTableRow(cellValues(item), y, rowHeights[index], false);
      y -= rowHeights[index];
    });

    if (!input?.hideTotals) {
      const totals = input?.totals || [];
      const totalValues = ['', invoice ? 'Total:' : 'Total', ...totals.map((entry) => entry?.value ?? '-')];
      while (totalValues.length < columns.length) totalValues.push('-');
      const totalRow = totalValues.slice(0, columns.length);
      // Merge first two cells visually by blanking sno and putting label in description.
      if (!customColumns) {
        totalRow[0] = '';
        totalRow[1] = invoice ? 'Total:' : 'Total';
        for (let i = 2; i < columns.length; i += 1) {
          totalRow[i] = totals[i - 2]?.value ?? '-';
        }
      }
      drawTableRow(totalRow, y, 24, true);
      y -= 24;
      const taxes = invoice && Array.isArray(input?.taxBreakdown) ? input.taxBreakdown : [];
      const taxTableW = CONTENT_W - 16;
      if (taxes.length) {
        y -= 16;
        fillText('Tax Breakdown', MARGIN, y, 9, true);
        y -= 6;
        const taxHeads = ['Tax Type', 'Tax Rate', 'Tax Amount'];
        const taxWidths = [taxTableW * 0.34, taxTableW * 0.3, taxTableW * 0.36];
        const textWidth = (value, size) => String(value).length * size * 0.62;
        const drawTaxRow = (values, bold) => {
          const height = 22;
          strokeRect(MARGIN, y, taxTableW, height);
          let cellX = MARGIN;
          values.forEach((value, index) => {
            if (index > 0) {
              cmds.push(
                `${LINE} w`,
                `${cellX.toFixed(2)} ${(y - height).toFixed(2)} m`,
                `${cellX.toFixed(2)} ${y.toFixed(2)} l S`,
              );
            }
            const line = text(value);
            const baseline = y - 5 - 8;
            const pad = 8;
            const tw = textWidth(line, 8);
            const right = cellX + taxWidths[index] - pad - tw;
            const left = cellX + pad;
            fillText(line, index === 0 ? left : Math.max(left, right), baseline, 8, bold);
            cellX += taxWidths[index];
          });
          y -= height;
        };
        drawTaxRow(taxHeads, true);
        taxes.forEach((row) => drawTaxRow([row?.type || 'IGST', row?.rate || '-', row?.amount || '0.00'], false));
      }
      if (invoice && input?.grandTotal != null && input.grandTotal !== '') {
        y -= 16;
        const label = `Grand Total: ${text(input.grandTotal)}`;
        const grandX = MARGIN + taxTableW - label.length * 10 * 0.62;
        fillText(label, Math.max(MARGIN, grandX), y, 10, true);
      }
      if (invoice && input?.amountDue != null && String(input.amountDue) !== '') {
        y -= 14;
        const label = `Amount due: ${text(input.amountDue)}`;
        const dueX = MARGIN + (CONTENT_W - 16) - label.length * 9 * 0.62;
        fillText(label, Math.max(MARGIN, dueX), y, 9, true);
      }
      (input?.afterTotals || []).forEach((row) => {
        const values = Array.isArray(row?.values) ? row.values.slice(0, columns.length) : [];
        while (values.length < columns.length) values.push('');
        if (!customColumns) {
          values[0] = '';
          values[1] = row?.label || '';
        }
        drawTableRow(values, y, 24, true);
        y -= 24;
      });
    }

    if (invoice) {
      y -= 10;
      fillText('E. & OE.', PAGE_W - MARGIN - 40, y, 8, false);
      y -= 12;
      fillText(
        `Tax Payable on reverse charge basis: ${text(input?.reverseCharge || 'No')}`,
        PAGE_W - MARGIN - 220,
        y,
        8,
        false,
      );
      y -= 8;
    }

    const declarationLines = input?.hideDeclaration
      ? []
      : input?.declaration || [
          '1. This is a computer-generated document and does not require a physical signature.',
          '2. For support, contact Ayurmuni customer care through the app or website.',
        ];
    const signatory = String(input?.signatoryFor || '').trim();
    const showSign = Boolean(input?.showSignature && signatory);

    if (declarationLines.length || showSign) {
      y -= 10;
      const closeH = 78;
      if (invoice && declarationLines.length && showSign) {
        const leftW = CONTENT_W * 0.62;
        const rightW = CONTENT_W - leftW;
        strokeRect(MARGIN, y, leftW, closeH);
        strokeRect(MARGIN + leftW, y, rightW, closeH);
        fillText('Declaration-', MARGIN + 6, y - 14, 9, true);
        let cursor = y - 28;
        declarationLines.forEach((line) => {
          cursor -= writeWrapped(line, MARGIN + 6, cursor, leftW - 12, 8, false, 10);
        });
        fillText(`For ${text(signatory)}`, MARGIN + leftW + 6, y - 14, 9, true);
        fillText('Authorized Signatory', MARGIN + leftW + 6, y - closeH + 12, 8, false);
      } else {
        if (declarationLines.length) {
          strokeRect(MARGIN, y, CONTENT_W, closeH);
          fillText('Declaration-', MARGIN + 6, y - 14, 9, true);
          let cursor = y - 28;
          declarationLines.forEach((line) => {
            cursor -= writeWrapped(line, MARGIN + 6, cursor, CONTENT_W - 12, 8, false, 10);
          });
        }
        if (showSign) {
          const signW = CONTENT_W * 0.42;
          const signX = PAGE_W - MARGIN - signW;
          strokeRect(signX, y - (declarationLines.length ? 0 : 0), signW, closeH);
          fillText(`For ${text(signatory)}`, signX + 6, y - 14, 9, true);
          fillText('Authorized Signatory', signX + 6, y - closeH + 12, 8, false);
        }
      }
      y -= closeH + 10;
    }

    const footer = text(
      input?.footerNote ||
        (invoice ? 'This is a computer generated Invoice' : 'This is a computer generated document.'),
    );
    strokeRect(MARGIN, y, CONTENT_W, 22);
    const footerWidth = footer.length * charWidth(8);
    fillText(footer, MARGIN + (CONTENT_W - footerWidth) / 2, y - 14, 8, false);

    return cmds;
  });
};
