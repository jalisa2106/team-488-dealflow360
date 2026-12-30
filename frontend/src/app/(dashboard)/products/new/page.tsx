'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function NewProductPage() {
  const router = useRouter();
  const toast = useToast();
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    categoryId: '',
    type: 'ONE_TIME',
    basePrice: '',
    costPrice: '',
    unit: 'unit',
    taxPercent: '8',
    description: '',
    active: true,
  });

  useEffect(() => {
    fetch('/api/product-categories')
      .then((r) => r.json())
      .then((d) => {
        const list = d.data || [];
        setCategories(list);
        if (list.length > 0) {
          setForm((prev) => ({ ...prev, categoryId: prev.categoryId || list[0].id }));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Product name is required');
      return;
    }
    const price = Number(form.basePrice);
    if (Number.isNaN(price) || price < 0) {
      toast.error('Enter a valid base price');
      return;
    }

    setSubmitting(true);
    try {
      const cat = categories.find((c) => c.id === form.categoryId);
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          sku: form.sku.trim() || `DF-${Date.now().toString().slice(-4)}`,
          categoryId: form.categoryId || 'cat_saas',
          category: cat || { id: 'cat_saas', name: 'SaaS Platform' },
          type: form.type,
          basePrice: price,
          unitPrice: price,
          costPrice: Number(form.costPrice || Math.round(price * 0.35)),
          cost: Number(form.costPrice || Math.round(price * 0.35)),
          unit: form.unit || 'unit',
          taxPercent: Number(form.taxPercent || 0),
          description: form.description.trim(),
          active: form.active,
        }),
      });
      if (!res.ok) throw new Error('Failed to create product');
      toast.success(`Product "${form.name.trim()}" created`);
      router.push('/products');
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Could not create product');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link href="/products" className="back-link">← Back to Product Catalog</Link>

      <div className="page-header">
        <h1 className="page-title">New Product</h1>
        <p className="support-text">Add a new product, service, or subscription item to the catalog.</p>
      </div>

      <form onSubmit={handleSubmit} className="card section" style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="form-row form-row-2" style={{ gap: 16 }}>
          <div className="field-group">
            <label className="field-label">Product Name *</label>
            <input
              className="input"
              placeholder="e.g. Enterprise Analytics Pack"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label">SKU</label>
            <input
              className="input"
              placeholder="e.g. DF-ANL-100"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </div>
        </div>

        <div className="form-row form-row-3" style={{ gap: 16 }}>
          <div className="field-group">
            <label className="field-label">Category</label>
            <select
              className="select"
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">Product Type</label>
            <select
              className="select"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
            >
              <option value="ONE_TIME">One-Time</option>
              <option value="SUBSCRIPTION">Subscription</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">Unit</label>
            <input
              className="input"
              placeholder="unit / seat / month"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
            />
          </div>
        </div>

        <div className="form-row form-row-3" style={{ gap: 16 }}>
          <div className="field-group">
            <label className="field-label">Base Price ($) *</label>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              placeholder="1500"
              value={form.basePrice}
              onChange={(e) => setForm({ ...form, basePrice: e.target.value })}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label">Cost Price ($)</label>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              placeholder="500"
              value={form.costPrice}
              onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Tax (%)</label>
            <input
              className="input"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={form.taxPercent}
              onChange={(e) => setForm({ ...form, taxPercent: e.target.value })}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label">Description</label>
          <textarea
            className="input"
            rows={3}
            placeholder="Brief description shown on quotes and product catalog..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.checked })}
          />
          Active (available for quoting immediately)
        </label>

        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Product'}
          </button>
          <Link href="/products" className="btn btn-secondary">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
