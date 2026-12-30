'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEMO_USERS, type UserRole } from '@/lib/types';
import { loginAsDemoRole } from '@/lib/demo/demo-auth';

const ROLE_META: Array<{ role: UserRole; label: string; desc: string; badge: string }> = [
  { role: 'ADMIN', label: 'Admin', desc: 'Full system & rules access', badge: '#7c3aed' },
  { role: 'SALES_MANAGER', label: 'Sales Manager', desc: 'Approvals & team pipeline', badge: '#2563eb' },
  { role: 'SALES_REP', label: 'Sales Rep', desc: 'Create & negotiate quotes', badge: '#059669' },
  { role: 'FINANCE', label: 'Finance Lead', desc: 'Invoices & margin approvals', badge: '#d97706' },
  { role: 'OPERATIONS', label: 'Operations', desc: 'Warehouse & fulfillment', badge: '#0891b2' },
  { role: 'CUSTOMER', label: 'Customer Portal', desc: 'View & confirm quotes', badge: '#db2777' },
];

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loadingForm, setLoadingForm] = useState(false);
  const [quickRole, setQuickRole] = useState<UserRole | null>(null);
  const [error, setError] = useState('');
  const router = useRouter();

  const handleQuickLogin = (role: UserRole) => {
    setQuickRole(role);
    setError('');
    setTimeout(() => {
      loginAsDemoRole(role);
      const target = role === 'CUSTOMER' ? '/portal/quotation?token=demo-acme-token-1001' : '/dashboard';
      router.push(target);
    }, 180);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) { setError('Please enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }

    setLoadingForm(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { email, password, name };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (res.ok && (data.user || data.message)) {
        const userRole = data.user?.role;
        const target = userRole === 'CUSTOMER' ? '/portal/quotation' : '/dashboard';
        router.push(target);
      } else {
        setError(data.error?.message || data.error || 'Authentication failed.');
      }
    } catch {
      setError('Unable to sign in in demo mode.');
    } finally {
      setLoadingForm(false);
    }
  };

  return (
    <div style={{
      minHeight: 'calc(100vh - 32px)',
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--bg)',
    }}>
      {/* Header */}
      <header style={{
        background: 'var(--fg)',
        padding: '16px 32px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '2px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ color: '#fff', fontWeight: 800, fontSize: '22px', letterSpacing: '-0.02em' }}>
            DealFlow360
          </span>
          <span style={{
            background: 'var(--primary)',
            color: '#fff',
            padding: '2px 8px',
            fontSize: '11px',
            fontWeight: 700,
            borderRadius: '4px',
            textTransform: 'uppercase'
          }}>
            Interactive Demo
          </span>
        </div>
      </header>

      {/* Main */}
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', width: '100%', maxWidth: '940px', alignItems: 'start' }}>

          {/* One-Click Demo Access */}
          <div className="card card-shadow-lg">
            <h2 className="page-title" style={{ fontSize: '20px', marginBottom: 4 }}>
              One-Click Demo Access
            </h2>
            <p style={{ color: 'var(--fg-muted)', fontSize: 13, marginBottom: 16 }}>
              Jump straight in as any role. All data is synthetic and persisted in your browser&apos;s localStorage.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '10px' }}>
              {ROLE_META.map(({ role, label, desc, badge }) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleQuickLogin(role)}
                  disabled={quickRole !== null}
                  style={{
                    textAlign: 'left',
                    padding: '12px',
                    borderRadius: '6px',
                    border: '1.5px solid var(--border)',
                    background: 'var(--surface)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    opacity: quickRole && quickRole !== role ? 0.6 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--fg)' }}>{label}</span>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: badge }} />
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--fg-muted)' }}>{desc}</span>
                  <span style={{ fontSize: '10px', color: 'var(--fg-muted)', marginTop: 2 }}>
                    {quickRole === role ? 'Entering demo…' : DEMO_USERS[role].email}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Standard Form (Mocked) */}
          <div className="card card-shadow-lg" style={{ width: '100%' }}>
            <h1 className="page-title" style={{ fontSize: '20px', marginBottom: 4 }}>
              {mode === 'login' ? 'Sign In with Email' : 'Create Demo Account'}
            </h1>
            <p className="support-text" style={{ color: 'var(--fg-muted)', fontSize: 13, marginBottom: 20 }}>
              Any email/password (6+ chars) works in this standalone demo
            </p>

            <div className="toggle-group" style={{ marginBottom: 20, width: '100%', display: 'flex', gap: '4px' }}>
              <button
                className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1 }}
                onClick={() => { setMode('login'); setError(''); }}
                type="button"
              >Log In</button>
              <button
                className={`btn ${mode === 'signup' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1 }}
                onClick={() => { setMode('signup'); setError(''); }}
                type="button"
              >Sign Up</button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {mode === 'signup' && (
                <div className="field-group">
                  <label className="field-label">Full Name</label>
                  <input className="input" type="text" placeholder="Jane Smith" value={name} onChange={e => setName(e.target.value)} required />
                </div>
              )}
              <div className="field-group">
                <label className="field-label">Email Address</label>
                <input className="input" type="email" placeholder="admin@dealflow360.com" value={email} onChange={e => setEmail(e.target.value)} required />
              </div>
              <div className="field-group">
                <label className="field-label">Password</label>
                <input className="input" type="password" placeholder="••••••" value={password} onChange={e => setPassword(e.target.value)} required />
              </div>

              {error && (
                <div style={{ padding: '10px 12px', background: 'var(--danger-bg)', border: '1.5px solid var(--danger-border)', borderRadius: 4, color: 'var(--danger-fg)', fontSize: 13 }}>
                  {error}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={loadingForm} style={{ width: '100%', padding: '11px', marginTop: 4 }}>
                {loadingForm ? 'Signing in…' : mode === 'login' ? 'Log In' : 'Create Account'}
              </button>
            </form>
          </div>

        </div>
      </main>
    </div>
  );
}
