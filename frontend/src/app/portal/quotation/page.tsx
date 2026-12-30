'use client';

import { Suspense } from 'react';
import PortalQuotationClient from './ClientPage';

export default function PortalQuotationPage() {
  return (
    <Suspense fallback={<div className="card" style={{ padding: 24 }}>Loading quotation…</div>}>
      <PortalQuotationClient />
    </Suspense>
  );
}
