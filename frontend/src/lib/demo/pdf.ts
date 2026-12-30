/**
 * Minimal zero-dependency PDF-1.4 generator for client-side downloads.
 * Produces a valid single-page PDF using standard Helvetica & Helvetica-Bold fonts.
 */

function escapePdfText(input: string): string {
  return String(input ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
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

export function generateInvoicePdfBlob(data: InvoicePdfData): Blob {
  const cmds: string[] = [];

  const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    cmds.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, lw = 0.75) => {
    cmds.push(`0.82 0.85 0.89 RG ${lw} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  const text = (str: string, x: number, y: number, size = 10, bold = false, r = 0.08, g = 0.1, b = 0.14) => {
    const font = bold ? "/F2" : "/F1";
    cmds.push(`BT ${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfText(str)}) Tj ET`);
  };

  // Page dimensions: US Letter 612 x 792
  // Top banner
  rect(0, 712, 612, 80, 0.07, 0.1, 0.18);
  text("DealFlow360", 48, 750, 22, true, 1, 1, 1);
  text("INVOICE SUMMARY", 48, 730, 10, false, 0.75, 0.82, 0.94);
  text(data.invoiceNumber, 420, 750, 14, true, 1, 1, 1);
  text(`STATUS: ${data.status}`, 420, 730, 10, true, 0.52, 0.88, 0.7);

  // Metadata grid
  let y = 678;
  text("BILLED TO", 48, y, 8, true, 0.42, 0.46, 0.53);
  text("INVOICE DETAILS", 330, y, 8, true, 0.42, 0.46, 0.53);
  y -= 16;
  text(data.companyName, 48, y, 12, true);
  text(`Issue Date: ${data.issueDate}`, 330, y, 10);
  y -= 15;
  text(`Order Ref: ${data.orderNumber}`, 48, y, 10, false, 0.3, 0.34, 0.4);
  text(`Due Date: ${data.dueDate}`, 330, y, 10);
  y -= 15;
  text(`Quote Ref: ${data.quoteNumber}`, 48, y, 10, false, 0.3, 0.34, 0.4);
  text(`Billing Type: ${data.type}`, 330, y, 10);
  y -= 15;
  text(`Sales Rep: ${data.salesRep}`, 48, y, 10, false, 0.3, 0.34, 0.4);

  y -= 24;
  line(48, y, 564, y, 1);

  // Line items table (if provided)
  if (data.items && data.items.length > 0) {
    y -= 22;
    rect(48, y - 6, 516, 22, 0.95, 0.96, 0.98);
    text("ITEM", 56, y, 9, true, 0.3, 0.34, 0.4);
    text("QTY", 330, y, 9, true, 0.3, 0.34, 0.4);
    text("UNIT PRICE", 390, y, 9, true, 0.3, 0.34, 0.4);
    text("TOTAL", 495, y, 9, true, 0.3, 0.34, 0.4);
    y -= 24;
    for (const item of data.items.slice(0, 10)) {
      text(item.name.slice(0, 44), 56, y, 10);
      text(String(item.quantity), 336, y, 10);
      text(`$${Number(item.unitPrice || 0).toLocaleString()}`, 390, y, 10);
      text(`$${Number(item.total || 0).toLocaleString()}`, 495, y, 10, true);
      y -= 18;
      line(48, y + 6, 564, y + 6, 0.4);
    }
    y -= 10;
  } else {
    y -= 16;
  }

  // Financial breakdown box
  rect(330, y - 68, 234, 72, 0.96, 0.97, 0.99);
  text("Total Invoice Amount", 344, y - 16, 10, false, 0.3, 0.34, 0.4);
  text(`$${data.totalAmount.toLocaleString()}`, 490, y - 16, 10, true);
  text("Amount Paid", 344, y - 34, 10, false, 0.3, 0.34, 0.4);
  text(`$${data.amountPaid.toLocaleString()}`, 490, y - 34, 10, false, 0.08, 0.5, 0.25);
  line(344, y - 44, 550, y - 44, 0.8);
  text("Balance Due", 344, y - 59, 11, true);
  text(`$${data.balanceDue.toLocaleString()}`, 490, y - 59, 11, true, data.balanceDue > 0 ? 0.72 : 0.08, data.balanceDue > 0 ? 0.14 : 0.5, 0.14);

  // Payment history
  y -= 108;
  text("PAYMENT HISTORY", 48, y, 9, true, 0.42, 0.46, 0.53);
  y -= 16;
  if (!data.payments || data.payments.length === 0) {
    text("No payments recorded yet.", 48, y, 10, false, 0.45, 0.48, 0.55);
  } else {
    for (const p of data.payments.slice(0, 6)) {
      const dt = new Date(p.recordedAt).toLocaleString();
      text(`- Paid $${Number(p.amount).toLocaleString()} via ${p.method} on ${dt}`, 48, y, 10);
      y -= 15;
    }
  }

  // Footer
  line(48, 62, 564, 62, 0.5);
  text("Thank you for your business with DealFlow360! (Generated locally in interactive demo mode)", 48, 44, 8, false, 0.48, 0.52, 0.58);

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
