import { DEMO_USERS, type UserRole } from "@/lib/types";
import { getAllDemoUsers, getDemoUser, registerDemoUser, setDemoUser } from "./demo-auth";
import { getDemoDb, makeId, recalcQuoteTotals, saveDemoDb } from "./mock-store";

const delay = (ms?: number) =>
  new Promise((resolve) => setTimeout(resolve, ms ?? 100 + Math.floor(Math.random() * 120)));

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseBody(init?: RequestInit): any {
  if (!init?.body) return {};
  if (typeof init.body === "string") {
    try {
      return JSON.parse(init.body);
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeApiPath(rawUrl: string): URL | null {
  if (typeof window === "undefined") return null;
  let url: URL;
  try {
    url = new URL(rawUrl, window.location.origin);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;

  const idx = url.pathname.indexOf("/api/");
  if (idx === -1) return null;
  const clean = new URL(url.toString());
  clean.pathname = url.pathname.slice(idx);
  return clean;
}

// ── Hydrators (guarantee exact Prisma-compatible shapes even for old cached localStorage) ──

function hydrateProduct(p: any, db: ReturnType<typeof getDemoDb>) {
  if (!p) return p;
  const categoryObj =
    p.category && typeof p.category === "object"
      ? p.category
      : db.productCategories.find((c) => c.name === p.category || c.id === p.categoryId) || {
          id: p.categoryId || "cat_saas",
          name: typeof p.category === "string" ? p.category : "Uncategorized",
        };
  const inventories = Array.isArray(p.inventories)
    ? p.inventories
    : db.warehouses
        .flatMap((w) => (w.inventory || []).filter((i: any) => i.productId === p.id).map((i: any) => ({ ...i, warehouse: { id: w.id, name: w.name } })));
  const variants = (p.variants || []).map((v: any) => ({
    id: v.id,
    attributeName: v.attributeName || "Edition",
    value: v.value || v.name || "Standard",
    extraPrice: Number(v.extraPrice ?? v.priceDelta ?? 0),
    priceDelta: Number(v.priceDelta ?? v.extraPrice ?? 0),
    sku: v.sku || null,
    name: v.name || v.value || "Standard",
  }));

  return {
    ...p,
    categoryId: categoryObj.id,
    category: categoryObj,
    basePrice: Number(p.basePrice ?? p.unitPrice ?? 0),
    unitPrice: Number(p.unitPrice ?? p.basePrice ?? 0),
    costPrice: Number(p.costPrice ?? p.cost ?? 0),
    unit: p.unit || (categoryObj.name === "Edge Hardware" ? "unit" : categoryObj.name === "SaaS Platform" ? "seat" : "pack"),
    taxPercent: Number(p.taxPercent ?? 8),
    type: p.type || (categoryObj.name === "SaaS Platform" ? "SUBSCRIPTION" : "ONE_TIME"),
    active: p.active !== false,
    inventories,
    variants,
  };
}

function hydrateQuote(q: any, db: ReturnType<typeof getDemoDb>) {
  if (!q) return q;
  const rawLines = Array.isArray(q.quoteLines) && q.quoteLines.length > 0 ? q.quoteLines : q.items || [];
  const quoteLines = rawLines.map((l: any, idx: number) => {
    const prod = hydrateProduct(db.products.find((p) => p.id === l.productId) || l.product || db.products[0], db);
    const qty = Number(l.quantity ?? l.qty ?? 1);
    const unitPrice = Number(l.unitPrice ?? l.price ?? prod?.basePrice ?? 0);
    const discountPercent = Number(l.discountPercent ?? l.discountPct ?? q.discountPct ?? 0);
    return {
      ...l,
      id: l.id || `ql_${idx + 1}`,
      productId: l.productId || prod?.id,
      product: prod,
      name: l.name || prod?.name || "Line Item",
      sku: l.sku || prod?.sku || "SKU",
      quantity: qty,
      unitPrice,
      discountPercent,
      discountPct: discountPercent,
      total: Number(l.total ?? Math.round(qty * unitPrice * (1 - discountPercent / 100) * 100) / 100),
    };
  });

  const cust = q.customer || db.customers.find((c) => c.id === q.customerId) || db.customers[0];
  const tierObj =
    cust?.tier && typeof cust.tier === "object"
      ? cust.tier
      : { id: "tier_std", name: typeof cust?.tier === "string" ? cust.tier : "ENTERPRISE" };

  const approvalRequests = db.approvals
    .filter((a) => a.quoteId === q.id)
    .map((a) => ({
      ...a,
      role: a.role || a.approverRole || "SALES_MANAGER",
      approverRole: a.approverRole || a.role || "SALES_MANAGER",
    }));

  return {
    ...q,
    customer: { ...cust, tier: tierObj },
    salesRep: q.salesRep || db.users.find((u) => u.id === q.salesRepId) || DEMO_USERS.SALES_REP,
    quoteLines,
    items: quoteLines,
    approvalRequests,
    subtotal: Number(q.subtotal ?? 0),
    total: Number(q.total ?? 0),
    discountPct: Number(q.discountPct ?? 0),
    taxAmount: Number(q.taxAmount ?? 0),
    marginPct: Number(q.marginPct ?? 62),
    riskScore: Number(q.riskScore ?? 25),
    riskLevel: q.riskLevel || "LOW",
  };
}

function hydrateOrder(o: any, db: ReturnType<typeof getDemoDb>) {
  if (!o) return o;
  const quote = hydrateQuote(db.quotes.find((q) => q.id === o.quoteId) || o.quote || db.quotes[0], db);
  const totalQty = (quote?.quoteLines || []).reduce((s: number, l: any) => s + Number(l.quantity || 0), 0) || 1;
  const wh0 = db.warehouses[0] || { id: "wh_west", name: "San Jose West Hub" };
  const wh1 = db.warehouses[1] || wh0;

  const fulfillmentAllocations =
    Array.isArray(o.fulfillmentAllocations) && o.fulfillmentAllocations.length > 0
      ? o.fulfillmentAllocations.map((a: any) => ({
          ...a,
          warehouse: a.warehouse || db.warehouses.find((w) => w.id === a.warehouseId) || wh0,
          quantity: Number(a.quantity ?? 0),
          shippingCost: Number(a.shippingCost ?? 0),
        }))
      : [
          {
            id: `alloc_${o.id}_1`,
            warehouseId: wh0.id,
            warehouse: { id: wh0.id, name: wh0.name },
            quantity: Math.max(1, Math.ceil(totalQty * 0.6)),
            shippingCost: 145,
          },
          ...(totalQty > 1
            ? [
                {
                  id: `alloc_${o.id}_2`,
                  warehouseId: wh1.id,
                  warehouse: { id: wh1.id, name: wh1.name },
                  quantity: Math.max(0, totalQty - Math.ceil(totalQty * 0.6)),
                  shippingCost: 190,
                },
              ]
            : []),
        ];

  const invoices = db.invoices
    .filter((i) => i.orderId === o.id || i.quoteId === o.quoteId)
    .map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, amount: Number(i.amount ?? i.total ?? 0), status: i.status }));

  return {
    ...o,
    quote,
    customer: quote?.customer || o.customer,
    fulfillmentAllocations,
    invoices,
  };
}

function hydrateApproval(a: any, db: ReturnType<typeof getDemoDb>) {
  if (!a) return a;
  const quote = hydrateQuote(db.quotes.find((q) => q.id === a.quoteId) || a.quote, db);
  return {
    ...a,
    role: a.role || a.approverRole || "SALES_MANAGER",
    approverRole: a.approverRole || a.role || "SALES_MANAGER",
    quote,
  };
}

function hydrateInvoice(inv: any, db: ReturnType<typeof getDemoDb>) {
  if (!inv) return inv;
  const linkedOrder = db.orders.find((o) => o.id === inv.orderId || o.quoteId === inv.quoteId);
  const quote = hydrateQuote(db.quotes.find((q) => q.id === inv.quoteId) || linkedOrder?.quote || db.quotes[0], db);
  const amount = Number(inv.amount ?? inv.total ?? 0);
  const payments = Array.isArray(inv.payments)
    ? inv.payments
    : inv.status === "PAID"
    ? [{ id: `pay_${inv.id}`, amount, method: "BANK_TRANSFER", recordedAt: inv.paidAt || inv.createdAt }]
    : [];

  return {
    ...inv,
    amount,
    total: amount,
    type: inv.type || "STANDARD",
    createdAt: inv.createdAt || inv.issuedAt || new Date().toISOString(),
    payments,
    order: {
      id: linkedOrder?.id || "ord_demo",
      orderNumber: linkedOrder?.orderNumber || "SO-2026-2001",
      quote,
    },
    items: inv.items || quote?.quoteLines || [],
  };
}

function hydrateSubscription(sub: any, db: ReturnType<typeof getDemoDb>) {
  if (!sub) return sub;
  const plan = sub.subscriptionPlan || sub.plan || db.subscriptionPlans[0];
  const price = Number(plan?.price ?? sub.amount ?? 0);
  const linkedOrder = db.orders[0];
  const invoices = db.invoices.slice(0, 2).map((i) => ({
    id: i.id,
    invoiceNumber: i.invoiceNumber,
    amount: Number(i.amount ?? i.total ?? 0),
    status: i.status,
  }));

  return {
    ...sub,
    quantity: Number(sub.quantity ?? 1),
    startedAt: sub.startedAt || sub.startDate || new Date().toISOString(),
    subscriptionPlan: {
      id: plan?.id || "plan_growth",
      name: plan?.name || "Growth Annual",
      frequency: plan?.frequency || plan?.billingCycle || sub.billingCycle || "ANNUAL",
      price,
    },
    order: sub.order || {
      orderNumber: linkedOrder?.orderNumber || "SO-2026-2001",
      invoices,
    },
    billingSchedules:
      Array.isArray(sub.billingSchedules) && sub.billingSchedules.length > 0
        ? sub.billingSchedules
        : [
            {
              billingDate: sub.nextBillingDate || new Date(Date.now() + 30 * 86400000).toISOString(),
              amount: price,
              status: sub.status === "CANCELLED" ? "CANCELLED" : "PENDING",
            },
            {
              billingDate: sub.startDate || new Date(Date.now() - 30 * 86400000).toISOString(),
              amount: price,
              status: "PAID",
            },
          ],
  };
}

function hydrateCustomer(c: any, db: ReturnType<typeof getDemoDb>) {
  if (!c) return c;
  const tierObj =
    c.tier && typeof c.tier === "object"
      ? c.tier
      : db.customerTiers.find((t) => t.name === c.tier || t.id === c.tierId) || {
          id: c.tierId || "tier_enterprise",
          name: typeof c.tier === "string" ? c.tier : "ENTERPRISE",
        };
  return {
    ...c,
    active: c.active !== false,
    tierId: tierObj.id,
    tier: tierObj,
    contactName: c.contactName || "Primary Contact",
  };
}

function hydrateDiscountRule(r: any, db: ReturnType<typeof getDemoDb>) {
  const customerTier =
    r.customerTier && typeof r.customerTier === "object"
      ? r.customerTier
      : r.customerTierId
      ? db.customerTiers.find((t) => t.id === r.customerTierId) || null
      : r.tier && r.tier !== "ALL"
      ? db.customerTiers.find((t) => t.name === r.tier) || { id: `tier_${r.tier.toLowerCase()}`, name: r.tier }
      : null;

  const category =
    r.category && typeof r.category === "object"
      ? r.category
      : r.categoryId
      ? db.productCategories.find((c) => c.id === r.categoryId) || null
      : r.category && r.category !== "ALL"
      ? db.productCategories.find((c) => c.name === r.category) || { id: "cat_custom", name: r.category }
      : null;

  return {
    ...r,
    customerTierId: customerTier?.id || null,
    customerTier,
    categoryId: category?.id || null,
    category,
    maxDiscountPercent: Number(r.maxDiscountPercent ?? r.maxDiscountPct ?? 10),
    priority: Number(r.priority ?? 1),
    active: r.active !== false,
  };
}

function hydrateApprovalRule(r: any) {
  const minRiskScore =
    r.minRiskScore !== undefined
      ? Number(r.minRiskScore)
      : r.approverRole === "ADMIN"
      ? 75
      : r.approverRole === "FINANCE"
      ? 55
      : 30;
  const maxRiskScore =
    r.maxRiskScore !== undefined
      ? r.maxRiskScore === null
        ? null
        : Number(r.maxRiskScore)
      : r.approverRole === "ADMIN"
      ? null
      : r.approverRole === "FINANCE"
      ? 74
      : 54;
  const requiredRoles =
    typeof r.requiredRoles === "string" && r.requiredRoles.trim().length > 0
      ? r.requiredRoles
      : r.approverRole || "SALES_MANAGER";

  return {
    ...r,
    minRiskScore,
    maxRiskScore,
    requiredRoles,
    active: r.active !== false,
  };
}

function hydrateUpsellRule(r: any, db: ReturnType<typeof getDemoDb>) {
  const primaryId = r.productId || r.triggerProductId;
  const suggestedId = r.suggestedProductId;
  const primary = hydrateProduct(
    r.product || db.products.find((p) => p.id === primaryId) || db.products[0],
    db
  );
  const suggested = hydrateProduct(
    r.suggestedProduct || db.products.find((p) => p.id === suggestedId) || db.products[1] || db.products[0],
    db
  );

  return {
    ...r,
    productId: primary?.id || primaryId,
    suggestedProductId: suggested?.id || suggestedId,
    product: primary ? { id: primary.id, name: primary.name, sku: primary.sku } : { id: "", name: "Product", sku: "SKU" },
    suggestedProduct: suggested
      ? { id: suggested.id, name: suggested.name, sku: suggested.sku }
      : { id: "", name: "Suggested Product", sku: "SKU" },
    promotion: Boolean(r.promotion ?? r.isPromoted ?? (r.discountOfferPct ? r.discountOfferPct >= 10 : false)),
    minMarginPercent: Number(r.minMarginPercent ?? r.minMarginPct ?? 0),
    active: r.active !== false,
  };
}

function hydrateWarehouse(w: any, db: ReturnType<typeof getDemoDb>) {
  const rawInv = Array.isArray(w.inventories) && w.inventories.length > 0 ? w.inventories : w.inventory || [];
  const inventories = rawInv.map((inv: any) => {
    const prod = inv.product || db.products.find((p) => p.id === inv.productId) || db.products[0];
    return {
      product: prod
        ? { id: prod.id, name: prod.name || inv.productName || "Product", sku: prod.sku || inv.sku || "SKU" }
        : { id: inv.productId || "prod", name: inv.productName || "Product", sku: inv.sku || "SKU" },
      quantityAvailable: Number(inv.quantityAvailable ?? inv.quantity ?? 0),
    };
  });
  return {
    ...w,
    code: w.code || "WH-01",
    shippingBaseCost: Number(w.shippingBaseCost ?? (w.id === "wh_east" ? 185 : 145)),
    active: w.active !== false,
    inventories,
  };
}

function buildDealHealthResults(db: ReturnType<typeof getDemoDb>) {
  return db.quotes.map((rawQ: any) => {
    const q = hydrateQuote(rawQ, db);
    const reasons: Array<{ signal: string; severity: string; message: string; points: number; code: string }> = [];
    const daysSinceUpdate = Math.floor((Date.now() - new Date(q.updatedAt).getTime()) / 86400000);

    if (daysSinceUpdate >= 7 && q.status !== "CONFIRMED") {
      reasons.push({
        signal: "STALL",
        code: "STALL",
        severity: daysSinceUpdate >= 10 ? "HIGH" : "MEDIUM",
        message: `No activity for ${daysSinceUpdate} days in ${q.status.replace(/_/g, " ")} stage`,
        points: 28,
      });
    }
    if ((q.discountPct || 0) >= 14) {
      reasons.push({
        signal: "DISCOUNT_ANOMALY",
        code: "DISCOUNT_ANOMALY",
        severity: q.discountPct >= 18 ? "HIGH" : "MEDIUM",
        message: `Requested discount (${q.discountPct}%) is above peer median (10%)`,
        points: 24,
      });
    }
    if ((q.marginPct || 100) < 55) {
      reasons.push({
        signal: "MARGIN_EROSION",
        code: "MARGIN_EROSION",
        severity: "HIGH",
        message: `Gross margin (${q.marginPct}%) dipped below target 55% floor`,
        points: 22,
      });
    }

    const healthScore = Math.max(12, Math.min(100, 100 - (q.riskScore || 20)));
    const healthLevel =
      healthScore < 40 ? "CRITICAL" : healthScore < 60 ? "AT_RISK" : healthScore < 78 ? "WATCH" : "HEALTHY";

    return {
      quoteId: q.id,
      healthLevel,
      healthScore,
      reasons,
      quote: q,
    };
  });
}

export async function handleMockApiRequest(rawUrl: string, init?: RequestInit): Promise<Response | null> {
  const url = normalizeApiPath(rawUrl);
  if (!url) return null;

  await delay();

  const method = (init?.method || "GET").toUpperCase();
  const path = url.pathname.replace(/\/+$/, "");
  const params = url.searchParams;
  const body = parseBody(init);
  const db = getDemoDb();

  // ── AUTH ───────────────────────────────────────────────────────────────────
  if (path === "/api/auth/me" && method === "GET") {
    const user = getDemoUser();
    if (!user) return jsonRes({ success: false, error: { code: "UNAUTHORIZED", message: "Not signed in" } }, 401);
    return jsonRes({ success: true, user, data: { user } });
  }

  if (path === "/api/auth/login" && method === "POST") {
    const email = String(body.email || "").trim().toLowerCase();
    const roleMatch = Object.values(DEMO_USERS).find((u) => u.email.toLowerCase() === email);
    const registered = getAllDemoUsers().find((u) => u.email.toLowerCase() === email);
    const user =
      roleMatch ||
      registered || {
        ...DEMO_USERS.ADMIN,
        id: makeId("usr"),
        email: email || DEMO_USERS.ADMIN.email,
        name: email ? email.split("@")[0] : DEMO_USERS.ADMIN.name,
      };
    setDemoUser(user);
    return jsonRes({ success: true, user, data: { user, message: "Signed in (demo mode)" }, message: "Signed in (demo mode)" });
  }

  if (path === "/api/auth/register" && method === "POST") {
    const user = registerDemoUser(body.name || "Demo User", body.email || "demo@dealflow360.com");
    return jsonRes({ success: true, user, data: { user, message: "Account created (demo mode)" }, message: "Account created (demo mode)" }, 201);
  }

  if (path === "/api/auth/logout" && method === "POST") {
    setDemoUser(null);
    return jsonRes({ success: true, message: "Signed out" });
  }

  // ── USERS / TIERS / CATEGORIES / PRICE LISTS ──────────────────────────────
  if (path === "/api/users" && method === "GET") {
    return jsonRes({ success: true, data: db.users, users: db.users });
  }
  if (path === "/api/customer-tiers" && method === "GET") {
    return jsonRes({ success: true, data: db.customerTiers });
  }
  if (path === "/api/product-categories" && method === "GET") {
    return jsonRes({ success: true, data: db.productCategories });
  }
  if (path === "/api/price-lists" && method === "GET") {
    return jsonRes({ success: true, data: db.priceLists, priceLists: db.priceLists });
  }
  if (path === "/api/price-lists" && method === "POST") {
    const created = {
      id: makeId("pl"),
      name: body.name || "Custom Price List",
      currency: body.currency || "USD",
      multiplier: Number(body.multiplier || 1),
      isDefault: Boolean(body.isDefault),
    };
    db.priceLists.push(created);
    saveDemoDb(db);
    return jsonRes({ success: true, data: created, ...created }, 201);
  }
  const plMatch = path.match(/^\/api\/price-lists\/([^/]+)$/);
  if (plMatch && method === "DELETE") {
    db.priceLists = db.priceLists.filter((pl) => pl.id !== plMatch[1]);
    saveDemoDb(db);
    return jsonRes({ success: true });
  }

  // ── CUSTOMERS ──────────────────────────────────────────────────────────────
  if (path === "/api/customers" && method === "GET") {
    const customers = db.customers.map((c) => hydrateCustomer(c, db));
    return jsonRes({ success: true, data: customers, customers });
  }
  if (path === "/api/customers" && method === "POST") {
    const created = hydrateCustomer({ id: makeId("cust"), active: true, ...body, createdAt: new Date().toISOString() }, db);
    db.customers.unshift(created);
    saveDemoDb(db);
    return jsonRes({ success: true, data: created, customer: created }, 201);
  }
  const custDiscountMatch = path.match(/^\/api\/customers\/([^/]+)\/discount-ceiling$/);
  if (custDiscountMatch && method === "GET") {
    const cust = db.customers.find((c) => c.id === custDiscountMatch[1]);
    const ceiling = cust?.discountCeiling ?? 15;
    return jsonRes({ success: true, data: { ceiling, maxDiscountPct: ceiling, tier: cust?.tier || "GROWTH" }, ceiling, maxDiscountPct: ceiling });
  }
  const custInviteMatch = path.match(/^\/api\/customers\/([^/]+)\/invite$/);
  if (custInviteMatch && method === "POST") {
    const cust = db.customers.find((c) => c.id === custInviteMatch[1]);
    if (cust) {
      cust.portalInvited = true;
      const token = `invite-${cust.id}-${Date.now().toString(36)}`;
      const inviteUrl = `${window.location.origin}/team-488-dealflow360/onboard/${token}/`;
      db.onboardInvites[token] = { token, companyName: cust.companyName, email: cust.email, valid: true };
      saveDemoDb(db);
      return jsonRes({
        success: true,
        inviteUrl,
        token,
        message: "Portal invite generated (demo mode)",
        data: { token, inviteUrl, message: "Portal invite generated (demo mode)" },
      });
    }
    return jsonRes({ success: false, error: "Customer not found" }, 404);
  }

  // ── PRODUCTS & VARIANTS ───────────────────────────────────────────────────
  if (path === "/api/products" && method === "GET") {
    const hydrated = db.products.map((p) => hydrateProduct(p, db));
    return jsonRes({ success: true, data: hydrated, products: hydrated });
  }
  if (path === "/api/products" && method === "POST") {
    const created = hydrateProduct({ id: makeId("prod"), variants: [], active: true, stock: 100, ...body }, db);
    db.products.unshift(created);
    saveDemoDb(db);
    return jsonRes({ success: true, data: created, product: created }, 201);
  }
  if (path === "/api/products/bulk" && (method === "PATCH" || method === "POST")) {
    if (Array.isArray(body.ids)) {
      const active = body.action === "activate";
      db.products.forEach((p) => {
        if (body.ids.includes(p.id)) p.active = active;
      });
      saveDemoDb(db);
      return jsonRes({ success: true, data: { count: body.ids.length } });
    }
    const rows = Array.isArray(body.products) ? body.products : Array.isArray(body) ? body : [];
    const created = rows.map((r: any) => hydrateProduct({ id: makeId("prod"), variants: [], active: true, ...r }, db));
    db.products.unshift(...created);
    saveDemoDb(db);
    return jsonRes({ success: true, data: { count: created.length, products: created }, count: created.length });
  }
  const prodVarDelMatch = path.match(/^\/api\/products\/([^/]+)\/variants\/([^/]+)$/);
  if (prodVarDelMatch && method === "DELETE") {
    const prod = db.products.find((p) => p.id === prodVarDelMatch[1]);
    if (prod) {
      prod.variants = (prod.variants || []).filter((v: any) => v.id !== prodVarDelMatch[2]);
      saveDemoDb(db);
    }
    return jsonRes({ success: true });
  }
  const prodVarMatch = path.match(/^\/api\/products\/([^/]+)\/variants$/);
  if (prodVarMatch) {
    const prod = db.products.find((p) => p.id === prodVarMatch[1]);
    if (!prod) return jsonRes({ success: false, error: "Product not found" }, 404);
    if (method === "GET") {
      const hydrated = hydrateProduct(prod, db);
      return jsonRes({ success: true, data: hydrated.variants, variants: hydrated.variants });
    }
    if (method === "POST") {
      const variant = {
        id: makeId("var"),
        attributeName: body.attributeName || "Edition",
        value: body.value || "Custom",
        extraPrice: Number(body.extraPrice ?? body.priceDelta ?? 0),
        priceDelta: Number(body.extraPrice ?? body.priceDelta ?? 0),
        sku: body.sku || null,
        name: body.value || "Custom",
      };
      prod.variants = [...(prod.variants || []), variant];
      saveDemoDb(db);
      return jsonRes({ success: true, data: variant, variant }, 201);
    }
  }
  const prodMatch = path.match(/^\/api\/products\/([^/]+)$/);
  if (prodMatch) {
    const idx = db.products.findIndex((p) => p.id === prodMatch[1]);
    if (idx === -1) return jsonRes({ success: false, error: "Product not found" }, 404);
    if (method === "GET") {
      const p = hydrateProduct(db.products[idx], db);
      return jsonRes({ success: true, data: p, product: p });
    }
    if (method === "PATCH" || method === "PUT") {
      db.products[idx] = { ...db.products[idx], ...body };
      saveDemoDb(db);
      return jsonRes({ success: true, data: hydrateProduct(db.products[idx], db) });
    }
    if (method === "DELETE") {
      db.products.splice(idx, 1);
      saveDemoDb(db);
      return jsonRes({ success: true });
    }
  }

  // ── QUOTES ─────────────────────────────────────────────────────────────────
  if (path === "/api/quotes" && method === "GET") {
    let rows = db.quotes.map((q) => hydrateQuote(q, db));
    const search = (params.get("search") || "").trim().toLowerCase();
    const statusParam = params.get("status");
    if (search) {
      rows = rows.filter(
        (q) =>
          q.quoteNumber?.toLowerCase().includes(search) ||
          q.customer?.companyName?.toLowerCase().includes(search) ||
          q.salesRep?.name?.toLowerCase().includes(search)
      );
    }
    if (statusParam) {
      const allowed = statusParam.split(",").map((s) => s.trim().toUpperCase());
      rows = rows.filter((q) => allowed.includes(String(q.status).toUpperCase()));
    }
    return jsonRes({ success: true, data: rows, quotes: rows, total: rows.length });
  }
  if (path === "/api/quotes" && method === "POST") {
    const customer = db.customers.find((c) => c.id === body.customerId) || db.customers[0];
    const user = getDemoUser() || DEMO_USERS.SALES_REP;
    const rawItems = Array.isArray(body.lines)
      ? body.lines
      : Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.lineItems)
      ? body.lineItems
      : [];
    const items = rawItems.map((it: any) => {
      const prod = hydrateProduct(db.products.find((p) => p.id === it.productId) || db.products[0], db);
      return {
        id: makeId("qi"),
        productId: prod?.id || it.productId,
        product: prod,
        name: it.name || prod?.name || "Custom Item",
        sku: it.sku || prod?.sku || "CUSTOM",
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.unitPrice ?? prod?.basePrice ?? 1000),
        discountPct: Number(it.discountPercent ?? it.discountPct ?? body.discountPct ?? 0),
        discountPercent: Number(it.discountPercent ?? it.discountPct ?? body.discountPct ?? 0),
      };
    });
    const newQuote = recalcQuoteTotals({
      id: makeId("q"),
      quoteNumber: `QT-2026-${1006 + db.quotes.length}`,
      customerId: customer?.id,
      customer,
      salesRepId: user.id,
      salesRep: user,
      status: body.status || "DRAFT",
      discountPct: Number(body.discountPct || 0),
      notes: body.notes || "",
      portalToken: `demo-token-${Date.now().toString(36)}`,
      validUntil: new Date(Date.now() + 21 * 86400000).toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items,
      quoteLines: items,
    });
    db.quotes.unshift(newQuote);
    db.auditLogs.unshift({
      id: makeId("aud"),
      quoteId: newQuote.id,
      action: "QUOTE_CREATED",
      actor: user.name,
      details: `Created quote ${newQuote.quoteNumber} ($${newQuote.total.toLocaleString()}).`,
      createdAt: new Date().toISOString(),
    });
    saveDemoDb(db);
    const hydrated = hydrateQuote(newQuote, db);
    return jsonRes({ success: true, ...hydrated, data: hydrated, quote: hydrated }, 201);
  }

  const quoteActionMatch = path.match(/^\/api\/quotes\/([^/]+)\/(evaluate|submit|confirm|upsell|audit|negotiate)$/);
  if (quoteActionMatch) {
    const [, quoteId, action] = quoteActionMatch;
    const quote = db.quotes.find((q) => q.id === quoteId);
    if (!quote) return jsonRes({ success: false, error: "Quote not found" }, 404);

    if (action === "evaluate") {
      recalcQuoteTotals(quote);
      saveDemoDb(db);
      const hydrated = hydrateQuote(quote, db);
      const approvalRequired = hydrated.discountPct >= 10;
      const requiredRoles = hydrated.discountPct >= 15 ? ["SALES_MANAGER", "FINANCE"] : approvalRequired ? ["SALES_MANAGER"] : [];
      return jsonRes({
        approvalRequired,
        requiresApproval: approvalRequired,
        approvalReason: approvalRequired ? `Discount (${hydrated.discountPct}%) exceeds 10% auto-approval threshold.` : null,
        marginPct: hydrated.marginPct,
        marginPercent: hydrated.marginPct,
        riskScore: hydrated.riskScore,
        riskLevel: hydrated.riskLevel,
        healthLevel: hydrated.healthLevel,
        risk: {
          score: hydrated.riskScore,
          level: hydrated.riskLevel,
        },
        margin: {
          quoteMarginPercent: hydrated.marginPct,
        },
        approval: {
          approvalRequired,
          requiredRoles,
        },
        quote: hydrated,
        reasons: approvalRequired ? [`Discount (${hydrated.discountPct}%) requires manager approval`] : [],
      });
    }
    if (action === "submit") {
      quote.status = "PENDING_APPROVAL";
      quote.updatedAt = new Date().toISOString();
      const exists = db.approvals.find((a) => a.quoteId === quote.id && a.status === "PENDING");
      if (!exists) {
        db.approvals.unshift({
          id: makeId("app"),
          quoteId: quote.id,
          approverRole: quote.discountPct >= 15 ? "FINANCE" : "SALES_MANAGER",
          role: quote.discountPct >= 15 ? "FINANCE" : "SALES_MANAGER",
          status: "PENDING",
          requestedDiscountPct: quote.discountPct,
          reason: `Submitted for approval (${quote.discountPct}% discount).`,
          comment: "",
          requestedBy: getDemoUser()?.name || "Sales Rep",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      saveDemoDb(db);
      return jsonRes(hydrateQuote(quote, db));
    }
    if (action === "confirm") {
      quote.status = "CONFIRMED";
      quote.updatedAt = new Date().toISOString();
      const order = {
        id: makeId("ord"),
        orderNumber: `SO-2026-${2003 + db.orders.length}`,
        quoteId: quote.id,
        customerId: quote.customerId,
        customer: quote.customer,
        status: "PENDING_FULFILLMENT",
        fulfillmentStatus: "UNALLOCATED",
        warehouseId: db.warehouses[0]?.id || "wh_west",
        warehouseName: db.warehouses[0]?.name || "San Jose West Hub",
        total: quote.total,
        items: (quote.items || []).map((i: any) => ({ ...i, id: makeId("oi"), allocatedQty: 0 })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.orders.unshift(order);
      saveDemoDb(db);
      return jsonRes({ success: true, quote: hydrateQuote(quote, db), order: hydrateOrder(order, db) });
    }
    if (action === "upsell") {
      const recommendations = db.upsellRules
        .filter((r) => r.active)
        .map((r) => {
          const prod = hydrateProduct(db.products.find((p) => p.id === r.suggestedProductId), db);
          return prod
            ? {
                productId: prod.id,
                productName: prod.name,
                reason: r.reason,
                basePrice: prod.basePrice,
                discountOfferPct: r.discountOfferPct,
              }
            : null;
        })
        .filter(Boolean);
      return jsonRes({ recommendations, suggestions: recommendations, data: recommendations });
    }
    if (action === "audit") {
      const logs = db.auditLogs.filter((l) => l.quoteId === quote.id);
      return jsonRes({ success: true, logs, auditLogs: logs, data: logs });
    }
    if (action === "negotiate") {
      let neg = db.negotiations.find((n) => n.quoteId === quote.id);
      if (!neg) {
        neg = { id: makeId("neg"), quoteId: quote.id, customerId: quote.customerId, status: "OPEN", createdAt: new Date().toISOString(), messages: [] };
        db.negotiations.unshift(neg);
      }
      const user = getDemoUser();
      const msg = {
        id: makeId("msg"),
        authorRole: user?.role || "CUSTOMER",
        authorName: user?.name || "Customer",
        message: body.message || body.note || "Counter-offer submitted via demo portal.",
        createdAt: new Date().toISOString(),
      };
      neg.messages.unshift(msg);
      quote.status = "UNDER_NEGOTIATION";
      quote.updatedAt = new Date().toISOString();
      saveDemoDb(db);
      return jsonRes({ success: true, message: msg, negotiation: neg });
    }
  }

  const quoteMatch = path.match(/^\/api\/quotes\/([^/]+)$/);
  if (quoteMatch) {
    const idx = db.quotes.findIndex((q) => q.id === quoteMatch[1]);
    if (idx === -1) return jsonRes({ success: false, error: "Quote not found" }, 404);
    if (method === "GET") {
      // Return quote object directly so `data.quoteLines` works everywhere
      return jsonRes(hydrateQuote(db.quotes[idx], db));
    }
    if (method === "PATCH" || method === "PUT") {
      const q = db.quotes[idx];
      if (Array.isArray(body.lines)) {
        const mapped = body.lines.map((l: any) => {
          const prod = hydrateProduct(db.products.find((p) => p.id === l.productId) || db.products[0], db);
          return {
            id: makeId("qi"),
            productId: prod?.id || l.productId,
            product: prod,
            name: prod?.name || "Line Item",
            sku: prod?.sku || "SKU",
            quantity: Number(l.quantity ?? l.qty ?? 1),
            unitPrice: Number(l.unitPrice ?? prod?.basePrice ?? 1000),
            discountPct: Number(l.discountPercent ?? l.discountPct ?? 0),
            discountPercent: Number(l.discountPercent ?? l.discountPct ?? 0),
          };
        });
        q.items = mapped;
        q.quoteLines = mapped;
      } else {
        Object.assign(q, body);
      }
      recalcQuoteTotals(q);
      q.quoteLines = q.items;
      saveDemoDb(db);
      return jsonRes(hydrateQuote(q, db));
    }
    if (method === "DELETE") {
      db.quotes.splice(idx, 1);
      saveDemoDb(db);
      return jsonRes({ success: true });
    }
  }

  // ── APPROVALS ──────────────────────────────────────────────────────────────
  if (path === "/api/approvals" && method === "GET") {
    const approvals = db.approvals.map((a) => hydrateApproval(a, db));
    const pendingCount = approvals.filter((a) => a.status === "PENDING").length;
    return jsonRes({ success: true, data: { approvals, pendingApprovalsCount: pendingCount }, approvals });
  }
  const approvalMatch = path.match(/^\/api\/approvals\/([^/]+)$/);
  if (approvalMatch) {
    const app = db.approvals.find((a) => a.id === approvalMatch[1] || a.quoteId === approvalMatch[1]);
    if (!app) return jsonRes({ success: false, error: "Approval not found" }, 404);
    if (method === "GET") return jsonRes(hydrateApproval(app, db));
    if (method === "POST" || method === "PATCH") {
      const decision = String(body.action || body.status || body.decision || "APPROVE").toUpperCase();
      app.status = decision.includes("REJECT") ? "REJECTED" : decision.includes("RETURN") ? "RETURNED" : "APPROVED";
      app.comment = body.comment || body.reason || "";
      app.updatedAt = new Date().toISOString();
      const q = db.quotes.find((qt) => qt.id === app.quoteId);
      if (q) {
        q.status = app.status === "RETURNED" ? "DRAFT" : app.status;
        q.updatedAt = new Date().toISOString();
      }
      saveDemoDb(db);
      return jsonRes(hydrateApproval(app, db));
    }
  }

  // ── ORDERS & FULFILLMENT ───────────────────────────────────────────────────
  if (path === "/api/orders" && method === "GET") {
    let rows = db.orders.map((o) => hydrateOrder(o, db));
    const search = (params.get("search") || "").trim().toLowerCase();
    if (search) {
      rows = rows.filter(
        (o) =>
          o.orderNumber?.toLowerCase().includes(search) ||
          o.customer?.companyName?.toLowerCase().includes(search)
      );
    }
    return jsonRes({ success: true, data: rows, orders: rows });
  }
  const orderOverrideMatch = path.match(/^\/api\/orders\/([^/]+)\/fulfillment\/override$/);
  if (orderOverrideMatch && method === "POST") {
    const order = db.orders.find((o) => o.id === orderOverrideMatch[1]);
    if (!order) return jsonRes({ success: false, error: "Order not found" }, 404);
    if (Array.isArray(body.manualOverride)) {
      order.fulfillmentAllocations = body.manualOverride.map((m: any, idx: number) => {
        const wh = db.warehouses.find((w) => w.id === m.warehouseId) || db.warehouses[0];
        return {
          id: `alloc_${order.id}_${idx + 1}`,
          warehouseId: wh.id,
          warehouse: { id: wh.id, name: wh.name },
          quantity: Number(m.allocated || 0),
          shippingCost: Number(m.allocated || 0) * 18,
        };
      });
    }
    order.fulfillmentStatus = "ALLOCATED";
    order.status = "FULFILLING";
    order.updatedAt = new Date().toISOString();
    saveDemoDb(db);
    return jsonRes(hydrateOrder(order, db));
  }
  const orderMatch = path.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && method === "GET") {
    const order = db.orders.find((o) => o.id === orderMatch[1]);
    if (!order) return jsonRes({ success: false, error: "Order not found" }, 404);
    return jsonRes(hydrateOrder(order, db));
  }
  if (path === "/api/fulfillment" && method === "GET") {
    const orders = db.orders.map((o) => hydrateOrder(o, db));
    return jsonRes({ success: true, data: orders, orders, warehouses: db.warehouses });
  }
  if (path === "/api/fulfillment/bulk-allocate" && method === "POST") {
    const ids: string[] = body.orderIds || db.orders.map((o) => o.id);
    db.orders.forEach((o) => {
      if (ids.includes(o.id)) {
        o.fulfillmentStatus = "ALLOCATED";
        o.status = "ALLOCATED";
        o.updatedAt = new Date().toISOString();
      }
    });
    saveDemoDb(db);
    return jsonRes({ success: true, data: { updated: ids.length }, updated: ids.length });
  }

  // ── INVOICES ───────────────────────────────────────────────────────────────
  if (path === "/api/invoices" && method === "GET") {
    const invoices = db.invoices.map((i) => hydrateInvoice(i, db));
    return jsonRes({ success: true, data: invoices, invoices });
  }
  if (path === "/api/invoices/generate" && method === "POST") {
    const quoteIds: string[] = body.quoteIds || (body.quoteId ? [body.quoteId] : []);
    const created: any[] = [];
    quoteIds.forEach((qid) => {
      const q = db.quotes.find((qt) => qt.id === qid);
      if (q) {
        const inv = {
          id: makeId("inv"),
          invoiceNumber: `INV-2026-${4004 + db.invoices.length}`,
          customerId: q.customerId,
          customer: q.customer,
          quoteId: q.id,
          status: "ISSUED",
          type: "STANDARD",
          subtotal: q.subtotal,
          taxAmount: q.taxAmount,
          total: q.total,
          amount: q.total,
          dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
          issuedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          payments: [],
          items: q.items,
        };
        db.invoices.unshift(inv);
        created.push(hydrateInvoice(inv, db));
      }
    });
    saveDemoDb(db);
    return jsonRes({ success: true, data: created, invoices: created, count: created.length }, 201);
  }
  if (path === "/api/invoices/bulk" && method === "POST") {
    const ids: string[] = body.invoiceIds || [];
    const status = body.status || "PAID";
    db.invoices.forEach((inv) => {
      if (ids.includes(inv.id)) {
        inv.status = status;
        if (status === "PAID") inv.paidAt = new Date().toISOString();
      }
    });
    saveDemoDb(db);
    return jsonRes({ success: true, data: { updated: ids.length } });
  }
  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/);
  if (invoiceMatch) {
    const inv = db.invoices.find((i) => i.id === invoiceMatch[1]);
    if (!inv) return jsonRes({ success: false, error: "Invoice not found" }, 404);
    if (method === "GET") {
      const hydrated = hydrateInvoice(inv, db);
      return jsonRes({ success: true, data: hydrated, invoice: hydrated });
    }
    if (method === "POST" || method === "PATCH" || method === "PUT") {
      if (body.action === "MARK_PAID" || body.status === "PAID") {
        inv.status = "PAID";
        inv.paidAt = new Date().toISOString();
        inv.payments = [
          {
            id: makeId("pay"),
            amount: Number(inv.amount ?? inv.total ?? 0),
            method: body.method || "BANK_TRANSFER",
            recordedAt: inv.paidAt,
          },
          ...(inv.payments || []),
        ];
      } else {
        Object.assign(inv, body);
      }
      saveDemoDb(db);
      const hydrated = hydrateInvoice(inv, db);
      return jsonRes({ success: true, data: hydrated, invoice: hydrated });
    }
  }

  // ── SUBSCRIPTIONS ──────────────────────────────────────────────────────────
  if (path === "/api/subscriptions/plans" && method === "GET") {
    return jsonRes({ success: true, data: db.subscriptionPlans, plans: db.subscriptionPlans });
  }
  if (path === "/api/subscriptions/plans" && method === "POST") {
    const plan = { id: makeId("plan"), active: true, ...body };
    db.subscriptionPlans.unshift(plan);
    saveDemoDb(db);
    return jsonRes({ success: true, data: plan, plan }, 201);
  }
  if (path === "/api/subscriptions" && method === "GET") {
    const subs = db.subscriptions.map((s) => hydrateSubscription(s, db));
    return jsonRes({ success: true, data: subs, subscriptions: subs, plans: db.subscriptionPlans });
  }
  const subCancelMatch = path.match(/^\/api\/subscriptions\/([^/]+)\/cancel$/);
  if (subCancelMatch && method === "POST") {
    const sub = db.subscriptions.find((s) => s.id === subCancelMatch[1]);
    if (!sub) return jsonRes({ success: false, error: "Subscription not found" }, 404);
    sub.status = "CANCELLED";
    sub.autoRenew = false;
    saveDemoDb(db);
    const hydrated = hydrateSubscription(sub, db);
    return jsonRes({
      success: true,
      data: { ...hydrated, creditNote: false, proration: { creditAmount: 0 } },
      subscription: hydrated,
    });
  }
  const subMatch = path.match(/^\/api\/subscriptions\/([^/]+)$/);
  if (subMatch) {
    const sub = db.subscriptions.find((s) => s.id === subMatch[1]);
    if (!sub) return jsonRes({ success: false, error: "Subscription not found" }, 404);
    if (method === "GET") {
      const hydrated = hydrateSubscription(sub, db);
      return jsonRes({ success: true, data: hydrated, subscription: hydrated });
    }
    if (method === "PATCH" || method === "PUT") {
      Object.assign(sub, body);
      saveDemoDb(db);
      const hydrated = hydrateSubscription(sub, db);
      return jsonRes({ success: true, data: hydrated, subscription: hydrated });
    }
  }

  // ── ADMIN RULES & WAREHOUSES ───────────────────────────────────────────────
  const handleRuleCollection = (
    key: "discountRules" | "approvalRules" | "upsellRules",
    prefix: string,
    base: string,
    hydrateFn: (item: any) => any
  ) => {
    if (path === base && method === "GET") {
      return jsonRes({ success: true, data: db[key].map(hydrateFn) });
    }
    if (path === base && method === "POST") {
      const created = { id: makeId(prefix), active: true, ...body };
      db[key].unshift(created);
      saveDemoDb(db);
      return jsonRes({ success: true, data: hydrateFn(created) }, 201);
    }
    const m = path.match(new RegExp(`^${base.replace(/\//g, "\\/")}/([^/]+)$`));
    if (m) {
      const idx = db[key].findIndex((r: any) => r.id === m[1]);
      if (idx === -1) return jsonRes({ success: false, error: "Not found" }, 404);
      if (method === "PATCH" || method === "PUT") {
        db[key][idx] = { ...db[key][idx], ...body };
        saveDemoDb(db);
        return jsonRes({ success: true, data: hydrateFn(db[key][idx]) });
      }
      if (method === "DELETE") {
        db[key].splice(idx, 1);
        saveDemoDb(db);
        return jsonRes({ success: true });
      }
    }
    return null;
  };

  const drRes = handleRuleCollection("discountRules", "dr", "/api/admin/discount-rules", (r) => hydrateDiscountRule(r, db));
  if (drRes) return drRes;
  const arRes = handleRuleCollection("approvalRules", "ar", "/api/admin/approval-rules", hydrateApprovalRule);
  if (arRes) return arRes;
  const urRes = handleRuleCollection("upsellRules", "ur", "/api/admin/upsell-rules", (r) => hydrateUpsellRule(r, db));
  if (urRes) return urRes;

  if (path === "/api/warehouses" && method === "GET") {
    const warehouses = db.warehouses.map((w) => hydrateWarehouse(w, db));
    return jsonRes({ success: true, data: warehouses, warehouses });
  }
  if (path === "/api/warehouses" && method === "POST") {
    const wh = { id: makeId("wh"), active: true, inventory: [], inventories: [], ...body };
    db.warehouses.unshift(wh);
    saveDemoDb(db);
    return jsonRes({ success: true, data: hydrateWarehouse(wh, db) }, 201);
  }
  const whInvMatch = path.match(/^\/api\/warehouses\/([^/]+)\/inventory$/);
  if (whInvMatch && method === "POST") {
    const wh = db.warehouses.find((w) => w.id === whInvMatch[1]);
    if (!wh) return jsonRes({ success: false, error: "Warehouse not found" }, 404);
    const prod = db.products.find((p) => p.id === body.productId);
    if (!Array.isArray(wh.inventory)) wh.inventory = [];
    const existing = wh.inventory.find((i: any) => i.productId === body.productId);
    if (existing) {
      existing.quantity = Number(body.quantity ?? existing.quantity);
      existing.quantityAvailable = existing.quantity;
    } else {
      wh.inventory.push({
        id: makeId("wi"),
        warehouseId: wh.id,
        productId: body.productId,
        productName: prod?.name || "Product",
        sku: prod?.sku || "SKU",
        quantity: Number(body.quantity || 0),
        quantityAvailable: Number(body.quantity || 0),
        reserved: 0,
      });
    }
    wh.inventories = undefined; // force re-hydrate from updated inventory
    saveDemoDb(db);
    return jsonRes({ success: true, data: hydrateWarehouse(wh, db) });
  }
  const whMatch = path.match(/^\/api\/warehouses\/([^/]+)$/);
  if (whMatch && (method === "PATCH" || method === "PUT")) {
    const wh = db.warehouses.find((w) => w.id === whMatch[1]);
    if (!wh) return jsonRes({ success: false, error: "Warehouse not found" }, 404);
    Object.assign(wh, body);
    saveDemoDb(db);
    return jsonRes({ success: true, data: hydrateWarehouse(wh, db) });
  }

  // ── ANALYTICS, DEAL HEALTH, REPORTS, AI EXPLAIN ───────────────────────────
  if (path === "/api/deal-health" && method === "GET") {
    const results = buildDealHealthResults(db);
    return jsonRes({ success: true, results, data: results });
  }

  if (path === "/api/analytics" && method === "GET") {
    const totalQuotes = db.quotes.length;
    const totalRevenue = db.quotes.reduce((s, q) => s + Number(q.total || 0), 0);
    const avgDealSize = totalQuotes > 0 ? totalRevenue / totalQuotes : 0;
    const byStatusMap: Record<string, number> = {};
    db.quotes.forEach((q) => {
      byStatusMap[q.status] = (byStatusMap[q.status] || 0) + 1;
    });
    const appMap: Record<string, number> = {};
    db.approvals.forEach((a) => {
      appMap[a.status] = (appMap[a.status] || 0) + 1;
    });
    return jsonRes({
      totalQuotes,
      totalRevenue,
      avgDealSize,
      quotesByStatus: Object.entries(byStatusMap).map(([status, id]) => ({ status, _count: { id } })),
      approvalStats: Object.entries(appMap).map(([status, id]) => ({ status, _count: { id } })),
      revenueByTier: [
        { tier: "ENTERPRISE", revenue: Math.round(totalRevenue * 0.72) },
        { tier: "GROWTH", revenue: Math.round(totalRevenue * 0.2) },
        { tier: "STARTUP", revenue: Math.round(totalRevenue * 0.08) },
      ],
    });
  }

  if (path === "/api/reports/summary" && method === "GET") {
    const repId = params.get("repId");
    const status = params.get("status");
    const filtered = db.quotes.filter(
      (q) => (!repId || q.salesRepId === repId) && (!status || q.status === status)
    );
    return jsonRes({
      success: true,
      data: {
        quotesCreated: filtered.length,
        avgApprovalHours: 5.4,
        topUpsoldProduct: "AI Deal Intelligence Add-on",
        bottlenecks: [
          { role: "SALES_MANAGER", pendingNow: db.approvals.filter((a) => a.status === "PENDING" && a.approverRole === "SALES_MANAGER").length, avgWaitHours: 4.2 },
          { role: "FINANCE", pendingNow: db.approvals.filter((a) => a.status === "PENDING" && a.approverRole === "FINANCE").length, avgWaitHours: 7.8 },
        ],
      },
    });
  }

  if (path === "/api/ai/explain" && method === "POST") {
    const quote = db.quotes.find((q) => q.id === body.quoteId) || db.quotes[0];
    return jsonRes({
      success: true,
      data: {
        explanation: `Quote ${quote?.quoteNumber || ""} carries a ${quote?.discountPct ?? 12}% discount (${quote?.marginPct ?? 62}% estimated margin). Risk score is ${quote?.riskScore ?? 45}/100 (${quote?.riskLevel ?? "MEDIUM"}). Recommendation: pair with AI Deal Intelligence Add-on to offset discount erosion and accelerate executive sign-off.`,
        summary: "Synthetic AI explanation generated locally in demo mode.",
      },
      explanation: `Quote ${quote?.quoteNumber || ""} carries a ${quote?.discountPct ?? 12}% discount (${quote?.marginPct ?? 62}% estimated margin). Risk score is ${quote?.riskScore ?? 45}/100 (${quote?.riskLevel ?? "MEDIUM"}).`,
    });
  }

  // ── PORTAL & ONBOARD ───────────────────────────────────────────────────────
  if (path === "/api/portal/profile" && method === "GET") {
    const user = getDemoUser() || DEMO_USERS.CUSTOMER;
    const cust = hydrateCustomer(db.customers.find((c) => c.portalUserId === user.id) || db.customers[0], db);
    const customer = {
      ...cust,
      companyName: cust?.companyName || "Acme Corp Global",
      contactName: cust?.contactName || user.name,
      email: cust?.email || user.email,
      phone: cust?.phone || "+1-415-555-0142",
    };
    return jsonRes({ success: true, customer, data: customer, user });
  }
  if (path === "/api/portal/profile" && (method === "PATCH" || method === "PUT")) {
    const user = getDemoUser() || DEMO_USERS.CUSTOMER;
    const cust = db.customers.find((c) => c.portalUserId === user.id) || db.customers[0];
    if (cust) {
      if (body.contactName) cust.contactName = body.contactName;
      if (body.email) cust.email = body.email;
      saveDemoDb(db);
    }
    const updated = { ...user, ...body };
    setDemoUser(updated);
    return jsonRes({ success: true, customer: cust, data: updated, user: updated });
  }
  if (path === "/api/portal/profile/password" && method === "POST") {
    return jsonRes({ success: true, message: "Password updated (demo mode)" });
  }
  if (path === "/api/portal/quote" && method === "GET") {
    const token = params.get("token");
    const raw = db.quotes.find((q) => q.portalToken === token || q.id === token) || db.quotes[0];
    const quote = hydrateQuote(raw, db);
    const lines = (quote.quoteLines || []).map((l: any, idx: number) => ({
      id: l.id || `pl_${idx + 1}`,
      productName: l.product?.name || l.name || "Product",
      quantity: Number(l.quantity || 1),
      unitPrice: Number(l.unitPrice || 0),
      discountPercent: Number(l.discountPercent ?? l.discountPct ?? 0),
      lineTotal: Number(l.total ?? Number(l.unitPrice || 0) * Number(l.quantity || 1) * (1 - Number(l.discountPercent ?? l.discountPct ?? 0) / 100)),
    }));
    return jsonRes({
      id: quote.id,
      quoteNumber: quote.quoteNumber,
      status: quote.status,
      customer: quote.customer?.companyName || "Acme Corp Global",
      portalToken: quote.portalToken,
      lines,
      total: quote.total,
    });
  }
  const portalConfirmMatch = path.match(/^\/api\/portal\/quotes\/([^/]+)\/confirm$/);
  if (portalConfirmMatch && method === "POST") {
    const quote = db.quotes.find((q) => q.portalToken === portalConfirmMatch[1] || q.id === portalConfirmMatch[1]) || db.quotes[0];
    if (quote) {
      quote.status = "CONFIRMED";
      quote.updatedAt = new Date().toISOString();
      saveDemoDb(db);
    }
    const hydrated = hydrateQuote(quote, db);
    return jsonRes({ success: true, data: hydrated, quote: hydrated, message: "Quote confirmed!" });
  }
  const onboardMatch = path.match(/^\/api\/onboard\/([^/]+)$/);
  if (onboardMatch) {
    const invite = db.onboardInvites[onboardMatch[1]] || {
      token: onboardMatch[1],
      companyName: "Demo Partner Corp",
      email: "partner@example.com",
      valid: true,
    };
    if (method === "GET") return jsonRes({ success: true, data: invite, ...invite });
    if (method === "POST") {
      const user = registerDemoUser(body.name || invite.companyName, body.email || invite.email);
      user.role = "CUSTOMER" as UserRole;
      setDemoUser(user);
      return jsonRes({ success: true, user, data: { user } });
    }
  }

  return jsonRes({ success: true, data: [] });
}

let installed = false;

export function installMockFetch() {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;
    const mockRes = await handleMockApiRequest(rawUrl, init);
    if (mockRes) return mockRes;
    return originalFetch(input, init);
  };
}
