import { createInitialDemoDb, type DemoDatabase } from "./mock-data";

const DEMO_DB_STORAGE_KEY = "dealflow360_demo_db_v1";

let memoryDb: DemoDatabase | null = null;

export function getDemoDb(): DemoDatabase {
  if (typeof window === "undefined") {
    if (!memoryDb) memoryDb = createInitialDemoDb();
    return memoryDb;
  }
  if (memoryDb) return memoryDb;
  try {
    const raw = window.localStorage.getItem(DEMO_DB_STORAGE_KEY);
    if (raw) {
      memoryDb = JSON.parse(raw) as DemoDatabase;
      return memoryDb;
    }
  } catch {
    // fall through to seed
  }
  memoryDb = createInitialDemoDb();
  saveDemoDb(memoryDb);
  return memoryDb;
}

export function saveDemoDb(db: DemoDatabase): void {
  memoryDb = db;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota errors
  }
}

export function resetDemoDb(): DemoDatabase {
  const fresh = createInitialDemoDb();
  saveDemoDb(fresh);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dealflow360-db-reset"));
  }
  return fresh;
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function recalcQuoteTotals(quote: any) {
  const items = Array.isArray(quote.items) ? quote.items : [];
  let subtotal = 0;
  let totalAfterDiscount = 0;

  quote.items = items.map((item: any) => {
    const qty = Number(item.quantity || 1);
    const price = Number(item.unitPrice ?? item.price ?? 0);
    const discPct = Number(item.discountPct ?? quote.discountPct ?? 0);
    const lineGross = qty * price;
    const lineNet = lineGross * (1 - discPct / 100);
    subtotal += lineGross;
    totalAfterDiscount += lineNet;
    return {
      ...item,
      quantity: qty,
      unitPrice: price,
      discountPct: discPct,
      total: Math.round(lineNet * 100) / 100,
    };
  });

  const discountAmount = Math.max(0, subtotal - totalAfterDiscount);
  const effectiveDiscountPct =
    subtotal > 0 ? Math.round((discountAmount / subtotal) * 1000) / 10 : Number(quote.discountPct || 0);
  const taxAmount = Math.round(totalAfterDiscount * 0.08 * 100) / 100;
  const total = Math.round((totalAfterDiscount + taxAmount) * 100) / 100;
  const marginPct = Math.max(18, Math.round(74 - effectiveDiscountPct * 1.1));
  const riskScore = Math.min(
    98,
    Math.max(10, Math.round(effectiveDiscountPct * 2.8 + (quote.status === "DRAFT" ? 20 : 0)))
  );
  const riskLevel =
    riskScore >= 75 ? "CRITICAL" : riskScore >= 55 ? "HIGH" : riskScore >= 35 ? "MEDIUM" : "LOW";
  const healthLevel =
    riskScore >= 75 ? "CRITICAL" : riskScore >= 55 ? "AT_RISK" : riskScore >= 35 ? "WATCH" : "HEALTHY";

  quote.subtotal = Math.round(subtotal * 100) / 100;
  quote.discountPct = effectiveDiscountPct;
  quote.discountAmount = Math.round(discountAmount * 100) / 100;
  quote.taxAmount = taxAmount;
  quote.total = total;
  quote.marginPct = marginPct;
  quote.riskScore = riskScore;
  quote.riskLevel = riskLevel;
  quote.healthLevel = healthLevel;
  quote.updatedAt = new Date().toISOString();
  return quote;
}
