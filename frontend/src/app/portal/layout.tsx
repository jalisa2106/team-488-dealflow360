'use client';

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getDemoUser, setDemoUser } from "@/lib/demo/demo-auth";
import { DEMO_USERS, type User } from "@/lib/types";
import { ToastProvider } from "@/components/Toast";

export default function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const active = getDemoUser();
    setUser(active || DEMO_USERS.CUSTOMER);
  }, []);

  const handleSignOut = () => {
    setDemoUser(null);
    router.push("/login");
  };

  return (
    <div className="portal-container" style={{ minHeight: "100vh", backgroundColor: "var(--surface-sunken)" }}>
      <header className="portal-header" style={{
        backgroundColor: "var(--surface)",
        borderBottom: "1px solid var(--border)",
        padding: "1rem 2rem",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "12px",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "2rem" }}>
          <h2 style={{ margin: 0, fontWeight: 700, fontSize: "1.25rem", color: "var(--fg)" }}>DealFlow360 Portal</h2>
          <nav style={{ display: "flex", gap: "1.5rem" }}>
            <Link href="/portal/quotation" style={{ fontWeight: 600, color: "var(--fg-muted)", textDecoration: "none" }}>
              Quotations
            </Link>
            <Link href="/portal/messages" style={{ fontWeight: 600, color: "var(--fg-muted)", textDecoration: "none" }}>
              Messages
            </Link>
            <Link href="/portal/profile" style={{ fontWeight: 600, color: "var(--fg-muted)", textDecoration: "none" }}>
              Profile
            </Link>
          </nav>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <span style={{ fontSize: "0.9rem", color: "var(--fg-muted)" }}>
            Welcome, {user?.name || "Demo Customer"}
          </span>
          <button type="button" onClick={handleSignOut} className="btn btn-secondary" style={{ padding: "6px 12px", fontSize: "12px" }}>
            Sign Out
          </button>
        </div>
      </header>

      <main style={{ padding: "2rem", maxWidth: 1200, margin: "0 auto" }}>
        <ToastProvider>
          {children}
        </ToastProvider>
      </main>
    </div>
  );
}
