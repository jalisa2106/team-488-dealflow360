'use client';

import { useState } from 'react';
import { resetDemoDb } from '@/lib/demo/mock-store';

export function DemoBanner() {
  const [resetting, setResetting] = useState(false);

  const handleReset = () => {
    setResetting(true);
    resetDemoDb();
    setTimeout(() => {
      setResetting(false);
      window.location.reload();
    }, 250);
  };

  return (
    <div
      style={{
        background: '#1e293b',
        color: '#e2e8f0',
        fontSize: '12px',
        padding: '6px 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        flexWrap: 'wrap',
        borderBottom: '1px solid #334155',
      }}
    >
      <span>
        <strong>Interactive Portfolio Demo</strong> — running locally on synthetic mock data stored in your browser.
      </span>
      <button
        type="button"
        onClick={handleReset}
        disabled={resetting}
        style={{
          background: 'transparent',
          color: '#93c5fd',
          border: '1px solid #475569',
          borderRadius: '4px',
          padding: '2px 8px',
          fontSize: '11px',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {resetting ? 'Resetting…' : 'Reset Demo Data'}
      </button>
    </div>
  );
}
