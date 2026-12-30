import { DEMO_USERS, type User, type UserRole } from "@/lib/types";

export const DEMO_USER_STORAGE_KEY = "dealflow360_demo_user";
export const DEMO_USERS_LIST_KEY = "dealflow360_demo_registered_users";

export function getDemoUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEMO_USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function setDemoUser(user: User | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(user));
    }
    window.dispatchEvent(new CustomEvent("dealflow360-auth-change", { detail: user }));
  } catch {
    // ignore storage errors
  }
}

export function loginAsDemoRole(role: UserRole): User {
  const user = { ...DEMO_USERS[role] };
  setDemoUser(user);
  return user;
}

export function getAllDemoUsers(): User[] {
  const base = Object.values(DEMO_USERS);
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(DEMO_USERS_LIST_KEY);
    const extra = raw ? (JSON.parse(raw) as User[]) : [];
    return [...base, ...extra];
  } catch {
    return base;
  }
}

export function registerDemoUser(name: string, email: string): User {
  const user: User = {
    id: `usr_demo_${Date.now()}`,
    email: email.trim().toLowerCase(),
    name: name.trim() || email.split("@")[0],
    role: "SALES_REP",
    active: true,
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(DEMO_USERS_LIST_KEY);
      const extra = raw ? (JSON.parse(raw) as User[]) : [];
      extra.push(user);
      window.localStorage.setItem(DEMO_USERS_LIST_KEY, JSON.stringify(extra));
    } catch {
      // ignore
    }
  }
  setDemoUser(user);
  return user;
}
