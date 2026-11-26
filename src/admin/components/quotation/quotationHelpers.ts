import {
  BrandDesktopLineMeta,
  DesktopComponentCategory,
  QuotationCategory,
  QuotationStatus,
} from '../../types';

export const BRAND_DESKTOP_BRANDS = ['HP', 'Dell', 'Lenovo', 'Acer', 'ASUS', 'Other'] as const;

export const BRAND_DESKTOP_FORM_FACTORS = [
  'Micro Tower',
  'Small Form Factor (SFF)',
  'Mini Tower',
  'Mini PC (Tiny / Micro)',
  'Tower Workstation',
  'Full Tower',
  'All-in-One / Compact',
] as const;

export const QUOTATION_CATEGORY_META: Record<
  QuotationCategory,
  { label: string; shortLabel: string; badgeClass: string; docSubtitle: string }
> = {
  laptop: {
    label: 'Laptop Quotation',
    shortLabel: 'Laptop',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    docSubtitle: 'Official Laptop Product Quotation',
  },
  desktop: {
    label: 'Custom Desktop PC',
    shortLabel: 'Desktop PC',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    docSubtitle: 'Custom Desktop PC Configuration Quotation',
  },
  brand_desktop: {
    label: 'Brand Desktop / Tower PC',
    shortLabel: 'Brand PC',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    docSubtitle: 'Official Brand Desktop / Tower PC Quotation',
  },
  mixed: {
    label: 'Mixed (Laptop + PC)',
    shortLabel: 'Mixed',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    docSubtitle: 'Laptop, Brand Desktop & Custom PC Quotation',
  },
};

export function formatBrandDesktopSpec(meta?: BrandDesktopLineMeta): string {
  if (!meta) return '';
  const cpu = [meta.processor, meta.processorGeneration ? `(${meta.processorGeneration})` : '']
    .filter(Boolean)
    .join(' ');
  const storage = [meta.ssd, meta.hdd].filter(Boolean).join(' + ');
  const hw = [meta.motherboard, meta.casing, meta.powerSupply].filter(Boolean).join(' • ');
  return [
    meta.formFactor ? `Form Factor: ${meta.formFactor}` : '',
    cpu ? `Processor: ${cpu}` : '',
    meta.ram ? `RAM: ${meta.ram}` : '',
    storage ? `Storage: ${storage}` : '',
    meta.graphics ? `Graphics: ${meta.graphics}` : '',
    hw ? `Hardware: ${hw}` : '',
    meta.operatingSystem ? `OS: ${meta.operatingSystem}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
}

export const DESKTOP_COMPONENT_CATEGORIES: DesktopComponentCategory[] = [
  'Processor (CPU)',
  'Motherboard',
  'RAM',
  'SSD',
  'HDD',
  'Graphics Card (GPU)',
  'Power Supply (PSU)',
  'Casing',
  'CPU Cooler',
  'Monitor',
  'Keyboard',
  'Mouse',
  'UPS',
  'Speakers',
  'Other Accessories',
];

export const buildDefaultQuotationTerms = (validUntil: string): string[] => [
  `Quotation validity period: Valid until ${validUntil || '7 days from quotation date'} (subject to stock confirmation).`,
  'Price subject to change upon market exchange rate & stock availability.',
  'Component/laptop warranty terms: Official brand / JHF replacement & free service warranty as noted per item.',
  'Delivery timeline: Ready stock immediate handover; custom Desktop PC build & stress testing 1–2 working days.',
  'Payment terms: 100% Cash, bKash, Nagad, or Bank Transfer upon confirmation/delivery.',
];

export const QUOTATION_STATUS_META: Record<
  QuotationStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  draft: {
    label: 'Draft',
    badgeClass: 'bg-slate-700/60 text-slate-200 border-slate-600/60',
    dotClass: 'bg-slate-400',
  },
  pending: {
    label: 'Pending',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dotClass: 'bg-amber-400',
  },
  sent: {
    label: 'Sent',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dotClass: 'bg-sky-400',
  },
  approved: {
    label: 'Approved',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    dotClass: 'bg-emerald-400',
  },
  rejected: {
    label: 'Rejected',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    dotClass: 'bg-rose-400',
  },
  expired: {
    label: 'Expired',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dotClass: 'bg-orange-400',
  },
  converted: {
    label: 'Converted',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    dotClass: 'bg-purple-400',
  },
};

export function formatBDT(amount?: number | null): string {
  const num = Number(amount || 0);
  return `৳${Math.round(num).toLocaleString('en-US')}`;
}

export function getQuotationPdfRelativePath(quotationId: string, token: string, download = false): string {
  const base = `/quotation-pdf/${encodeURIComponent(quotationId)}/${encodeURIComponent(token)}.pdf`;
  return download ? `${base}?download=1` : base;
}

export async function ensureQuotationPdfRegistered(quotation: unknown): Promise<string | null> {
  try {
    const resp = await fetch('/api/quotations/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quotation }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; pdfPath?: string };
    return data?.ok && data.pdfPath ? data.pdfPath : null;
  } catch {
    return null;
  }
}
