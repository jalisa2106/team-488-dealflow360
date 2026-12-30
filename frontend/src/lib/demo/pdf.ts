/**
 * Polished zero-dependency PDF-1.4 generator for client-side invoice downloads.
 * Uses standard Helvetica / Helvetica-Bold with right-aligned numeric columns.
 */

function escapePdfText(input: string): string {
  return String(input ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
}

/** Approximate glyph width in Helvetica (points) for clean right-alignment. */
function estimateTextWidth(str: string, fontSize: number, bold = false): number {
  const scale = bold ? 1.05 : 1.0;
  let units = 0;
  for (const ch of str) {
    if ("ilIj.,:;|!' ".includes(ch)) units += 0.27;
    else if ("mwMW".includes(ch)) units += 0.82;
    else if ("ABCDEFGHIJKLMNOPQRSTUVWXYZ".includes(ch)) units += 0.64;
    else if ("0123456789$".includes(ch)) units += 0.56;
    else units += 0.51;
  }
  return units * fontSize * scale;
}

export interface InvoicePdfData {
  invoiceNumber: string;
  status: string;
  type: string;
  issueDate: string;
  dueDate: string;
  companyName: string;
  orderNumber: string;
  quoteNumber: string;
  salesRep: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  payments: Array<{ amount: number; method: string; recordedAt: string }>;
  items?: Array<{ name: string; quantity: number; unitPrice: number; total: number }>;
}

const fmtCurrency = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function generateInvoicePdfBlob(data: InvoicePdfData): Blob {
  const cmds: string[] = [];
  const PAGE_W = 612;
  const LEFT = 48;
  const RIGHT = 564;

  const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    cmds.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
  };
  const strokeRect = (x: number, y: number, w: number, h: number, r = 0.84, g = 0.87, b = 0.91, lw = 0.75) => {
    cmds.push(`${r} ${g} ${b} RG ${lw} w ${x} ${y} ${w} ${h} re S`);
  };
  const hLine = (x1: number, x2: number, y: number, lw = 0.75, r = 0.84, g = 0.87, b = 0.91) => {
    cmds.push(`${r} ${g} ${b} RG ${lw} w ${x1} ${y} m ${x2} ${y} l S`);
  };
  const text = (str: string, x: number, y: number, size = 10, bold = false, r = 0.09, g = 0.12, b = 0.17) => {
    const font = bold ? "/F2" : "/F1";
    cmds.push(`BT ${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(str)}) Tj ET`);
  };
  const textRight = (str: string, rightX: number, y: number, size = 10, bold = false, r = 0.09, g = 0.12, b = 0.17) => {
    const w = estimateTextWidth(str, size, bold);
    text(str, rightX - w, y, size, bold, r, g, b);
  };

  // ── Header Banner ──────────────────────────────────────────────────────────
  rect(0, 706, PAGE_W, 86, 0.06, 0.09, 0.16);
  rect(0, 702, PAGE_W, 4, 0.15, 0.39, 0.92); // accent bar
  text("DealFlow360", LEFT, 750, 22, true, 1, 1, 1);
  text("COMMERCIAL INVOICE SUMMARY", LEFT, 728, 9, false, 0.72, 0.79, 0.91);

  textRight(data.invoiceNumber, RIGHT, 750, 15, true, 1, 1, 1);
  const statusColor: [number, number, number] =
    data.status === "PAID"
      ? [0.43, 0.9, 0.68]
      : data.status === "OVERDUE"
      ? [0.98, 0.55, 0.55]
      : [0.98, 0.82, 0.43];
  textRight(`STATUS: ${data.status}`, RIGHT, 728, 9.5, true, statusColor[0], statusColor[1], statusColor[2]);

  // ── Metadata Section ───────────────────────────────────────────────────────
  let y = 668;
  text("BILLED TO", LEFT, y, 8, true, 0.43, 0.48, 0.56);
  text("INVOICE DETAILS", 340, y, 8, true, 0.43, 0.48, 0.56);
  y -= 17;
  text(data.companyName, LEFT, y, 13, true);
  text("Issue Date", 340, y, 9.5, false, 0.43, 0.48, 0.56);
  textRight(data.issueDate, RIGHT, y, 9.5, true);
  y -= 15;
  text(`Order Ref: ${data.orderNumber}`, LEFT, y, 9.5, false, 0.32, 0.37, 0.45);
  text("Due Date", 340, y, 9.5, false, 0.43, 0.48, 0.56);
  textRight(data.dueDate, RIGHT, y, 9.5, true);
  y -= 15;
  text(`Quote Ref: ${data.quoteNumber}`, LEFT, y, 9.5, false, 0.32, 0.37, 0.45);
  text("Billing Type", 340, y, 9.5, false, 0.43, 0.48, 0.56);
  textRight(data.type, RIGHT, y, 9.5, true);
  y -= 15;
  text(`Account Exec: ${data.salesRep}`, LEFT, y, 9.5, false, 0.32, 0.37, 0.45);

  y -= 26;

  // ── Line Items Table ───────────────────────────────────────────────────────
  const items = data.items && data.items.length > 0 ? data.items.slice(0, 10) : [];
  let lineSubtotal = 0;

  if (items.length > 0) {
    const headerH = 26;
    const rowH = 24;
    rect(LEFT, y - headerH + 6, RIGHT - LEFT, headerH, 0.94, 0.96, 0.98);
    hLine(LEFT, RIGHT, y + 6, 0.75, 0.8, 0.84, 0.89);
    hLine(LEFT, RIGHT, y - headerH + 6, 0.75, 0.8, 0.84, 0.89);

    const headerBaseline = y - 10;
    text("DESCRIPTION", LEFT + 10, headerBaseline, 8.5, true, 0.32, 0.37, 0.45);
    textRight("QTY", 358, headerBaseline, 8.5, true, 0.32, 0.37, 0.45);
    textRight("UNIT PRICE", 448, headerBaseline, 8.5, true, 0.32, 0.37, 0.45);
    textRight("LINE TOTAL", RIGHT - 10, headerBaseline, 8.5, true, 0.32, 0.37, 0.45);

    y -= headerH;
    items.forEach((item, idx) => {
      const rowTop = y + 6;
      const rowBottom = rowTop - rowH;
      if (idx % 2 === 1) {
        rect(LEFT, rowBottom, RIGHT - LEFT, rowH, 0.985, 0.99, 0.995);
      }
      const baseline = rowBottom + 8.5;
      const lineTotal = Number(item.total ?? item.quantity * item.unitPrice);
      lineSubtotal += lineTotal;

      text(item.name.slice(0, 46), LEFT + 10, baseline, 9.5, false, 0.12, 0.16, 0.22);
      textRight(String(item.quantity), 358, baseline, 9.5, false, 0.25, 0.3, 0.38);
      textRight(fmtCurrency(item.unitPrice), 448, baseline, 9.5, false, 0.25, 0.3, 0.38);
      textRight(fmtCurrency(lineTotal), RIGHT - 10, baseline, 9.5, true, 0.09, 0.12, 0.17);

      hLine(LEFT, RIGHT, rowBottom, 0.5, 0.88, 0.9, 0.93);
      y -= rowH;
    });
    y -= 18;
  } else {
    hLine(LEFT, RIGHT, y, 0.75);
    y -= 24;
  }

  // ── Totals Summary Box (flush right) ───────────────────────────────────────
  const boxX = 326;
  const boxW = RIGHT - boxX;
  const hasTaxDiff = lineSubtotal > 0 && Math.abs(data.totalAmount - lineSubtotal) >= 1;
  const boxH = hasTaxDiff ? 116 : 94;
  const boxTop = y;
  const boxBottom = boxTop - boxH;

  rect(boxX, boxBottom, boxW, boxH, 0.96, 0.97, 0.99);
  strokeRect(boxX, boxBottom, boxW, boxH, 0.84, 0.87, 0.91, 0.75);

  let ty = boxTop - 20;
  if (hasTaxDiff) {
    text("Subtotal", boxX + 14, ty, 9.5, false, 0.35, 0.4, 0.48);
    textRight(fmtCurrency(lineSubtotal), RIGHT - 14, ty, 9.5, false, 0.2, 0.24, 0.31);
    ty -= 18;
    const adj = data.totalAmount - lineSubtotal;
    text(adj >= 0 ? "Tax & Fees" : "Discount Adjustment", boxX + 14, ty, 9.5, false, 0.35, 0.4, 0.48);
    textRight(fmtCurrency(adj), RIGHT - 14, ty, 9.5, false, 0.2, 0.24, 0.31);
    ty -= 18;
  }

  text("Total Invoice Amount", boxX + 14, ty, 9.5, false, 0.25, 0.3, 0.38);
  textRight(fmtCurrency(data.totalAmount), RIGHT - 14, ty, 9.5, true, 0.09, 0.12, 0.17);
  ty -= 18;

  text("Amount Paid", boxX + 14, ty, 9.5, false, 0.25, 0.3, 0.38);
  textRight(fmtCurrency(data.amountPaid), RIGHT - 14, ty, 9.5, true, 0.06, 0.52, 0.27);
  ty -= 11;

  hLine(boxX + 14, RIGHT - 14, ty, 0.8, 0.76, 0.8, 0.86);
  ty -= 16;

  text("Balance Due", boxX + 14, ty, 11, true, 0.09, 0.12, 0.17);
  textRight(
    fmtCurrency(data.balanceDue),
    RIGHT - 14,
    ty,
    11,
    true,
    data.balanceDue > 0 ? 0.75 : 0.06,
    data.balanceDue > 0 ? 0.14 : 0.52,
    data.balanceDue > 0 ? 0.14 : 0.27
  );

  // ── Payment History ────────────────────────────────────────────────────────
  let py = boxBottom - 36;
  text("PAYMENT HISTORY", LEFT, py, 8.5, true, 0.43, 0.48, 0.56);
  hLine(LEFT, RIGHT, py - 6, 0.6, 0.86, 0.88, 0.92);
  py -= 22;

  if (!data.payments || data.payments.length === 0) {
    text("No payments recorded yet.", LEFT, py, 9.5, false, 0.45, 0.5, 0.58);
  } else {
    for (const p of data.payments.slice(0, 6)) {
      const dt = new Date(p.recordedAt).toLocaleString();
      text(`Paid ${fmtCurrency(p.amount)} via ${p.method.replace(/_/g, " ")}`, LEFT, py, 9.5, true, 0.15, 0.2, 0.27);
      textRight(dt, RIGHT, py, 9, false, 0.43, 0.48, 0.56);
      py -= 16;
    }
  }

  // ── Footer ─────────────────────────────────────────────────────────────────
  hLine(LEFT, RIGHT, 58, 0.6, 0.84, 0.87, 0.91);
  text("Thank you for your business with DealFlow360!", LEFT, 40, 8.5, true, 0.28, 0.33, 0.41);
  textRight("Generated locally in interactive portfolio demo mode", RIGHT, 40, 8, false, 0.5, 0.55, 0.62);

  const stream = cmds.join("\n");
  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj",
    `6 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}
