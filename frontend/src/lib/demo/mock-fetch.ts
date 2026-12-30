import { DEMO_USERS, type UserRole } from "@/lib/types";
import { getAllDemoUsers, getDemoUser, registerDemoUser, setDemoUser } from "./demo-auth";
import { getDemoDb, makeId, recalcQuoteTotals, saveDemoDb } from "./mock-store";

const delay = (ms?: number) =>
  new Promise((resolve) => setTimeout(resolve, ms ?? 120 + Math.floor(Math.random() * 140)));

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

  // Strip basePath if present (e.g. /team-488-dealflow360/api/...)
  const idx = url.pathname.indexOf("/api/");
  if (idx === -1) return null;
  const clean = new URL(url.toString());
  clean.pathname = url.pathname.slice(idx);
  return clean;
}

function buildDealHealthResults(db: ReturnType<typeof getDemoDb>) {
  return db.quotes.map((q: any) => {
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

  // ── CUSTOMERS ──────────────────────────────────────────────────────────────
  if (path === "/api/customers" && method === "GET") {
    return jsonRes({ success: true, data: db.customers, customers: db.customers });
  }
  if (path === "/api/customers" && method === "POST") {
    const created = { id: makeId("cust"), ...body, createdAt: new Date().toISOString() };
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
      db.onboardInvites[token] = { token, companyName: cust.companyName, email: cust.email, valid: true };
      saveDemoDb(db);
      return jsonRes({
        success: true,
        data: { token, inviteUrl: `#/onboard/${token}`, message: "Portal invite generated (demo mode)" },
        token,
        message: "Portal invite generated (demo mode)",
      });
    }
    return jsonRes({ success: false, error: "Customer not found" }, 404);
  }

  // ── PRODUCTS & VARIANTS ───────────────────────────────────────────────────
  if (path === "/api/products" && method === "GET") {
    return jsonRes({ success: true, data: db.products, products: db.products });
  }
  if (path === "/api/products" && method === "POST") {
    const created = { id: makeId("prod"), variants: [], active: true, stock: 100, ...body };
    db.products.unshift(created);
    saveDemoDb(db);
    return jsonRes({ success: true, data: created, product: created }, 201);
  }
  if (path === "/api/products/bulk" && method === "POST") {
    const rows = Array.isArray(body.products) ? body.products : Array.isArray(body) ? body : [];
    const created = rows.map((r: any) => ({ id: makeId("prod"), variants: [], active: true, ...r }));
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
    if (method === "GET") return jsonRes({ success: true, data: prod.variants || [], variants: prod.variants || [] });
    if (method === "POST") {
      const variant = { id: makeId("var"), ...body, price: Number(body.price ?? (prod.unitPrice + Number(body.priceDelta || 0))) };
      prod.variants = [...(prod.variants || []), variant];
      saveDemoDb(db);
      return jsonRes({ success: true, data: variant, variant }, 201);
    }
  }
  const prodMatch = path.match(/^\/api\/products\/([^/]+)$/);
  if (prodMatch) {
    const idx = db.products.findIndex((p) => p.id === prodMatch[1]);
    if (idx === -1) return jsonRes({ success: false, error: "Product not found" }, 404);
    if (method === "GET") return jsonRes({ success: true, data: db.products[idx], product: db.products[idx] });
    if (method === "PATCH" || method === "PUT") {
      db.products[idx] = { ...db.products[idx], ...body };
      saveDemoDb(db);
      return jsonRes({ success: true, data: db.products[idx] });
    }
    if (method === "DELETE") {
      db.products.splice(idx, 1);
      saveDemoDb(db);
      return jsonRes({ success: true });
    }
  }

  // ── QUOTES ─────────────────────────────────────────────────────────────────
  if (path === "/api/quotes" && method === "GET") {
    let rows = [...db.quotes];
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
    const rawItems = Array.isArray(body.items) ? body.items : Array.isArray(body.lineItems) ? body.lineItems : [];
    const items = rawItems.map((it: any) => {
      const prod = db.products.find((p) => p.id === it.productId) || db.products[0];
      return {
        id: makeId("qi"),
        productId: prod?.id || it.productId,
        product: prod,
        name: it.name || prod?.name || "Custom Item",
        sku: it.sku || prod?.sku || "CUSTOM",
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.unitPrice ?? prod?.unitPrice ?? 1000),
        discountPct: Number(it.discountPct ?? body.discountPct ?? 0),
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
    return jsonRes({ success: true, data: newQuote, quote: newQuote, id: newQuote.id }, 201);
  }

  const quoteActionMatch = path.match(/^\/api\/quotes\/([^/]+)\/(evaluate|submit|confirm|upsell|audit|negotiate)$/);
  if (quoteActionMatch) {
    const [, quoteId, action] = quoteActionMatch;
    const quote = db.quotes.find((q) => q.id === quoteId);
    if (!quote) return jsonRes({ success: false, error: "Quote not found" }, 404);

    if (action === "evaluate") {
      recalcQuoteTotals(quote);
      saveDemoDb(db);
      return jsonRes({
        success: true,
        data: {
          quote,
          requiresApproval: quote.discountPct >= 10,
          approvalReason: quote.discountPct >= 10 ? `Discount (${quote.discountPct}%) exceeds auto-approval threshold.` : null,
          marginPct: quote.marginPct,
          riskScore: quote.riskScore,
          riskLevel: quote.riskLevel,
        },
        requiresApproval: quote.discountPct >= 10,
        marginPct: quote.marginPct,
        riskScore: quote.riskScore,
        riskLevel: quote.riskLevel,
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
          quote,
          approverRole: quote.discountPct >= 15 ? "FINANCE" : "SALES_MANAGER",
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
      return jsonRes({ success: true, data: quote, quote });
    }
    if (action === "confirm") {
      quote.status = "CONFIRMED";
      quote.updatedAt = new Date().toISOString();
      const order = {
        id: makeId("ord"),
        orderNumber: `SO-2026-${2003 + db.orders.length}`,
        quoteId: quote.id,
        quote,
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
      return jsonRes({ success: true, data: { quote, order }, quote, order });
    }
    if (action === "upsell") {
      const suggestions = db.upsellRules
        .filter((r) => r.active)
        .map((r) => {
          const prod = db.products.find((p) => p.id === r.suggestedProductId);
          return prod
            ? {
                id: r.id,
                productId: prod.id,
                product: prod,
                name: prod.name,
                unitPrice: prod.unitPrice,
                discountOfferPct: r.discountOfferPct,
                reason: r.reason,
              }
            : null;
        })
        .filter(Boolean);
      return jsonRes({ success: true, data: suggestions, suggestions, recommendations: suggestions });
    }
    if (action === "audit") {
      const logs = db.auditLogs.filter((l) => l.quoteId === quote.id);
      return jsonRes({ success: true, data: logs, logs, auditLogs: logs });
    }
    if (action === "negotiate") {
      let neg = db.negotiations.find((n) => n.quoteId === quote.id);
      if (!neg) {
        neg = { id: makeId("neg"), quoteId: quote.id, quote, customerId: quote.customerId, status: "OPEN", createdAt: new Date().toISOString(), messages: [] };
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
      return jsonRes({ success: true, data: { message: msg, quote }, negotiation: neg });
    }
  }

  const quoteMatch = path.match(/^\/api\/quotes\/([^/]+)$/);
  if (quoteMatch) {
    const idx = db.quotes.findIndex((q) => q.id === quoteMatch[1]);
    if (idx === -1) return jsonRes({ success: false, error: "Quote not found" }, 404);
    if (method === "GET") return jsonRes({ success: true, data: db.quotes[idx], quote: db.quotes[idx] });
    if (method === "PATCH" || method === "PUT") {
      const updated = { ...db.quotes[idx], ...body };
      recalcQuoteTotals(updated);
      db.quotes[idx] = updated;
      saveDemoDb(db);
      return jsonRes({ success: true, data: updated, quote: updated });
    }
    if (method === "DELETE") {
      db.quotes.splice(idx, 1);
      saveDemoDb(db);
      return jsonRes({ success: true });
    }
  }

  // ── APPROVALS ──────────────────────────────────────────────────────────────
  if (path === "/api/approvals" && method === "GET") {
    const pendingCount = db.approvals.filter((a) => a.status === "PENDING").length;
    return jsonRes({ success: true, data: { approvals: db.approvals, pendingApprovalsCount: pendingCount }, approvals: db.approvals });
  }
  const approvalMatch = path.match(/^\/api\/approvals\/([^/]+)$/);
  if (approvalMatch) {
    const app = db.approvals.find((a) => a.id === approvalMatch[1] || a.quoteId === approvalMatch[1]);
    if (!app) return jsonRes({ success: false, error: "Approval not found" }, 404);
    if (method === "GET") return jsonRes({ success: true, data: app, approval: app });
    if (method === "POST" || method === "PATCH") {
      const decision = String(body.action || body.status || body.decision || "APPROVED").toUpperCase();
      app.status = decision.includes("REJECT") ? "REJECTED" : "APPROVED";
      app.comment = body.comment || body.reason || "";
      app.updatedAt = new Date().toISOString();
      const q = db.quotes.find((qt) => qt.id === app.quoteId);
      if (q) {
        q.status = app.status;
        q.updatedAt = new Date().toISOString();
      }
      saveDemoDb(db);
      return jsonRes({ success: true, data: app, approval: app });
    }
  }

  // ── ORDERS & FULFILLMENT ───────────────────────────────────────────────────
  if (path === "/api/orders" && method === "GET") {
    let rows = [...db.orders];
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
    order.fulfillmentStatus = body.status || "ALLOCATED";
    order.status = "FULFILLING";
    order.updatedAt = new Date().toISOString();
    saveDemoDb(db);
    return jsonRes({ success: true, data: order, order });
  }
  const orderMatch = path.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && method === "GET") {
    const order = db.orders.find((o) => o.id === orderMatch[1]);
    if (!order) return jsonRes({ success: false, error: "Order not found" }, 404);
    return jsonRes({ success: true, data: order, order });
  }
  if (path === "/api/fulfillment" && method === "GET") {
    return jsonRes({ success: true, data: db.orders, orders: db.orders, warehouses: db.warehouses });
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
    return jsonRes({ success: true, data: db.invoices, invoices: db.invoices });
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
          subtotal: q.subtotal,
          taxAmount: q.taxAmount,
          total: q.total,
          dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
          issuedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          items: q.items,
        };
        db.invoices.unshift(inv);
        created.push(inv);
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
    if (method === "GET") return jsonRes({ success: true, data: inv, invoice: inv });
    if (method === "PATCH" || method === "PUT") {
      Object.assign(inv, body);
      if (inv.status === "PAID" && !inv.paidAt) inv.paidAt = new Date().toISOString();
      saveDemoDb(db);
      return jsonRes({ success: true, data: inv, invoice: inv });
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
    return jsonRes({ success: true, data: db.subscriptions, subscriptions: db.subscriptions, plans: db.subscriptionPlans });
  }
  const subCancelMatch = path.match(/^\/api\/subscriptions\/([^/]+)\/cancel$/);
  if (subCancelMatch && method === "POST") {
    const sub = db.subscriptions.find((s) => s.id === subCancelMatch[1]);
    if (!sub) return jsonRes({ success: false, error: "Subscription not found" }, 404);
    sub.status = "CANCELLED";
    sub.autoRenew = false;
    saveDemoDb(db);
    return jsonRes({ success: true, data: sub, subscription: sub });
  }
  const subMatch = path.match(/^\/api\/subscriptions\/([^/]+)$/);
  if (subMatch) {
    const sub = db.subscriptions.find((s) => s.id === subMatch[1]);
    if (!sub) return jsonRes({ success: false, error: "Subscription not found" }, 404);
    if (method === "GET") return jsonRes({ success: true, data: sub, subscription: sub });
    if (method === "PATCH" || method === "PUT") {
      Object.assign(sub, body);
      saveDemoDb(db);
      return jsonRes({ success: true, data: sub, subscription: sub });
    }
  }

  // ── ADMIN RULES & WAREHOUSES ───────────────────────────────────────────────
  const handleRuleCollection = (key: "discountRules" | "approvalRules" | "upsellRules", prefix: string, base: string) => {
    if (path === base && method === "GET") return jsonRes({ success: true, data: db[key] });
    if (path === base && method === "POST") {
      const created = { id: makeId(prefix), active: true, ...body };
      db[key].unshift(created);
      saveDemoDb(db);
      return jsonRes({ success: true, data: created }, 201);
    }
    const m = path.match(new RegExp(`^${base.replace(/\//g, "\\/")}/([^/]+)$`));
    if (m) {
      const idx = db[key].findIndex((r: any) => r.id === m[1]);
      if (idx === -1) return jsonRes({ success: false, error: "Not found" }, 404);
      if (method === "PATCH" || method === "PUT") {
        db[key][idx] = { ...db[key][idx], ...body };
        saveDemoDb(db);
        return jsonRes({ success: true, data: db[key][idx] });
      }
      if (method === "DELETE") {
        db[key].splice(idx, 1);
        saveDemoDb(db);
        return jsonRes({ success: true });
      }
    }
    return null;
  };

  const drRes = handleRuleCollection("discountRules", "dr", "/api/admin/discount-rules");
  if (drRes) return drRes;
  const arRes = handleRuleCollection("approvalRules", "ar", "/api/admin/approval-rules");
  if (arRes) return arRes;
  const urRes = handleRuleCollection("upsellRules", "ur", "/api/admin/upsell-rules");
  if (urRes) return urRes;

  if (path === "/api/warehouses" && method === "GET") {
    return jsonRes({ success: true, data: db.warehouses, warehouses: db.warehouses });
  }
  if (path === "/api/warehouses" && method === "POST") {
    const wh = { id: makeId("wh"), active: true, inventory: [], ...body };
    db.warehouses.unshift(wh);
    saveDemoDb(db);
    return jsonRes({ success: true, data: wh }, 201);
  }
  const whInvMatch = path.match(/^\/api\/warehouses\/([^/]+)\/inventory$/);
  if (whInvMatch && method === "POST") {
    const wh = db.warehouses.find((w) => w.id === whInvMatch[1]);
    if (!wh) return jsonRes({ success: false, error: "Warehouse not found" }, 404);
    const prod = db.products.find((p) => p.id === body.productId);
    const existing = wh.inventory.find((i: any) => i.productId === body.productId);
    if (existing) {
      existing.quantity = Number(body.quantity ?? existing.quantity);
    } else {
      wh.inventory.push({
        id: makeId("wi"),
        warehouseId: wh.id,
        productId: body.productId,
        productName: prod?.name || "Product",
        sku: prod?.sku || "SKU",
        quantity: Number(body.quantity || 0),
        reserved: 0,
      });
    }
    saveDemoDb(db);
    return jsonRes({ success: true, data: wh });
  }
  const whMatch = path.match(/^\/api\/warehouses\/([^/]+)$/);
  if (whMatch && (method === "PATCH" || method === "PUT")) {
    const wh = db.warehouses.find((w) => w.id === whMatch[1]);
    if (!wh) return jsonRes({ success: false, error: "Warehouse not found" }, 404);
    Object.assign(wh, body);
    saveDemoDb(db);
    return jsonRes({ success: true, data: wh });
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
    return jsonRes({ success: true, data: { ...user, companyName: "Acme Corp Global", phone: "+1-415-555-0142" }, user });
  }
  if (path === "/api/portal/profile" && (method === "PATCH" || method === "PUT")) {
    const user = getDemoUser() || DEMO_USERS.CUSTOMER;
    const updated = { ...user, ...body };
    setDemoUser(updated);
    return jsonRes({ success: true, data: updated, user: updated });
  }
  if (path === "/api/portal/profile/password" && method === "POST") {
    return jsonRes({ success: true, message: "Password updated (demo mode)" });
  }
  if (path === "/api/portal/quote" && method === "GET") {
    const token = params.get("token");
    const quote = db.quotes.find((q) => q.portalToken === token || q.id === token) || db.quotes[0];
    return jsonRes({ success: true, data: quote, quote });
  }
  const portalConfirmMatch = path.match(/^\/api\/portal\/quotes\/([^/]+)\/confirm$/);
  if (portalConfirmMatch && method === "POST") {
    const quote = db.quotes.find((q) => q.portalToken === portalConfirmMatch[1] || q.id === portalConfirmMatch[1]) || db.quotes[0];
    if (quote) {
      quote.status = "CONFIRMED";
      quote.updatedAt = new Date().toISOString();
      saveDemoDb(db);
    }
    return jsonRes({ success: true, data: quote, quote, message: "Quote confirmed!" });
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
