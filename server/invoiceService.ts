import type { Express, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const INVOICE_CACHE_DIR = path.resolve(__dirname, '.invoice-cache');
const LOGO_MARK_PATH = path.resolve(ROOT_DIR, 'public', 'jhf-logo-mark.png');
const LOGO_FULL_PATH = path.resolve(ROOT_DIR, 'public', 'jhf-logo.png');

export interface InvoicePdfLineItem {
  id?: string;
  name: string;
  brand?: string;
  model?: string;
  specs?: string;
  serialNo?: string;
  warranty?: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoicePdfSnapshot {
  id: string;
  invoiceNo: string;
  publicPdfToken?: string;
  date: string;
  salesBy?: string;
  customerName: string;
  companyName?: string;
  customerPhone: string;
  customerAddress?: string;
  paymentStatus?: string;
  sourceQuotationNumber?: string;
  items: InvoicePdfLineItem[];
  subtotal?: number;
  discount?: number;
  totalAmount: number;
  warrantyPolicyLabel?: string;
  fullLaptopWarranty?: string;
  serviceWarranty?: string;
  softwareAuthor?: string;
  watermarkOpacity?: number;
}

const memoryInvoiceCache = new Map<string, InvoicePdfSnapshot>();

function sanitizeInvoiceId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeToken(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '');
}

function ensureCacheDir() {
  try {
    if (!fs.existsSync(INVOICE_CACHE_DIR)) {
      fs.mkdirSync(INVOICE_CACHE_DIR, { recursive: true });
    }
  } catch {
    // Non-fatal on read-only FS
  }
}

function resolveCacheFilePath(safeId: string): string | null {
  const candidate = path.resolve(INVOICE_CACHE_DIR, `${safeId}.json`);
  if (!candidate.startsWith(INVOICE_CACHE_DIR + path.sep)) {
    return null;
  }
  return candidate;
}

function writeInvoiceCache(inv: InvoicePdfSnapshot) {
  const safeId = sanitizeInvoiceId(inv.id);
  if (!safeId || !inv.publicPdfToken) return;
  memoryInvoiceCache.set(safeId, inv);
  try {
    ensureCacheDir();
    const targetPath = resolveCacheFilePath(safeId);
    if (targetPath) {
      fs.writeFileSync(targetPath, JSON.stringify(inv), 'utf8');
    }
  } catch {
    // Memory cache stays active
  }
}

function readLocalInvoiceCache(invoiceId: string): InvoicePdfSnapshot | null {
  const safeId = sanitizeInvoiceId(invoiceId);
  if (!safeId) return null;
  const mem = memoryInvoiceCache.get(safeId);
  if (mem) return mem;
  try {
    const filePath = resolveCacheFilePath(safeId);
    if (filePath && fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as InvoicePdfSnapshot;
      if (parsed && parsed.id) {
        memoryInvoiceCache.set(safeId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore invalid file
  }
  return null;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(decodeFirestoreValue)
      : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchOrderInvoiceFromFirestore(invoiceId: string): Promise<InvoicePdfSnapshot | null> {
  try {
    const rawCfg = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(rawCfg) as { projectId?: string; firestoreDatabaseId?: string };
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/orders/${encodeURIComponent(
      invoiceId
    )}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) return null;
      const docJson: any = await resp.json();
      const fields = docJson?.fields;
      if (!fields || typeof fields !== 'object') return null;
      const decoded: Record<string, any> = { id: invoiceId };
      for (const [k, v] of Object.entries(fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      const rawItems = Array.isArray(decoded.items) ? decoded.items : [];
      return {
        id: decoded.id,
        invoiceNo: decoded.orderNumber || decoded.id,
        publicPdfToken: decoded.publicPdfToken,
        date: typeof decoded.createdAt === 'string' ? decoded.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
        salesBy: decoded.salesBy || 'Jahid Hasan',
        customerName: decoded.customerName || 'Customer',
        companyName: decoded.companyName || '',
        customerPhone: decoded.customerPhone || '',
        customerAddress: decoded.deliveryAddress || '',
        paymentStatus: decoded.paymentStatus || '',
        sourceQuotationNumber: decoded.sourceQuotationNumber || '',
        items: rawItems.map((it: any) => ({
          id: it.id,
          name: it.productName || it.name || 'Item',
          brand: it.brand || '',
          model: it.model || '',
          specs: it.specs || '',
          serialNo: it.serialNo || 'Not Collect Yet',
          warranty: it.warranty || '',
          quantity: Number(it.quantity || 1),
          unitPrice: Number(it.unitPrice || 0),
          amount: Number(it.totalPrice ?? (Number(it.unitPrice || 0) * Number(it.quantity || 1))),
        })),
        subtotal: Number(decoded.subtotal ?? decoded.totalAmount ?? 0),
        discount: Number(decoded.discount || 0),
        totalAmount: Number(decoded.totalAmount || 0),
        warrantyPolicyLabel: decoded.warrantyPolicyLabel ? String(decoded.warrantyPolicyLabel) : undefined,
        fullLaptopWarranty:
          decoded.fullLaptopWarranty && !/^1\s*month$/i.test(String(decoded.fullLaptopWarranty).trim())
            ? decoded.fullLaptopWarranty
            : '1 Month Replace',
        serviceWarranty: decoded.serviceWarranty || '5 Years',
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export interface PublicInvoiceSearchItem {
  name: string;
  specs?: string;
  serialNo?: string;
  warranty?: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface PublicInvoiceSearchResult {
  source: 'erp' | 'store';
  id: string;
  invoiceNo: string;
  date: string;
  customerName: string;
  companyName?: string;
  customerPhone: string;
  customerAddress?: string;
  salesBy?: string;
  paymentType?: string;
  paymentStatus?: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  items: PublicInvoiceSearchItem[];
  installments?: Array<{
    installmentNumber: number;
    dueDate: string;
    amount: number;
    paidAmount: number;
    status: string;
  }>;
  warrantyPolicyLabel: string;
  fullWarranty: string;
  serviceWarranty: string;
  pdfUrl: string;
  shareUrl?: string;
}

function deriveStablePdfToken(invoiceId: string): string {
  const hash = crypto.createHash('sha256').update(`jhf-pub-${invoiceId}`).digest('hex').slice(0, 14);
  return `invtok_${hash}`;
}

let firestoreOrdersListCache: { fetchedAt: number; docs: Array<InvoicePdfSnapshot & { isDeleted?: boolean }> } | null = null;

async function fetchAllOrderInvoicesFromFirestore(): Promise<Array<InvoicePdfSnapshot & { isDeleted?: boolean }>> {
  const now = Date.now();
  if (firestoreOrdersListCache && now - firestoreOrdersListCache.fetchedAt < 15_000) {
    return firestoreOrdersListCache.docs;
  }
  try {
    const rawCfg = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(rawCfg) as { projectId?: string; firestoreDatabaseId?: string };
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return [];

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/orders?pageSize=300`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) return [];
      const json: any = await resp.json();
      const documents = Array.isArray(json?.documents) ? json.documents : [];
      const out: Array<InvoicePdfSnapshot & { isDeleted?: boolean }> = [];
      for (const docItem of documents) {
        const fields = docItem?.fields;
        if (!fields || typeof fields !== 'object') continue;
        const nameParts = String(docItem.name || '').split('/');
        const docId = nameParts[nameParts.length - 1] || '';
        const decoded: Record<string, any> = { id: docId };
        for (const [k, v] of Object.entries(fields)) {
          decoded[k] = decodeFirestoreValue(v);
        }
        const safeId = sanitizeInvoiceId(decoded.id || docId);
        if (!safeId) continue;
        const rawItems = Array.isArray(decoded.items) ? decoded.items : [];
        const snapshot: InvoicePdfSnapshot & { isDeleted?: boolean } = {
          id: safeId,
          invoiceNo: String(decoded.orderNumber || decoded.invoiceNo || safeId),
          publicPdfToken: decoded.publicPdfToken ? sanitizeToken(decoded.publicPdfToken) : undefined,
          date: typeof decoded.createdAt === 'string' ? decoded.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
          salesBy: String(decoded.salesBy || 'Jahid Hasan'),
          customerName: String(decoded.customerName || 'Customer'),
          companyName: decoded.companyName ? String(decoded.companyName) : undefined,
          customerPhone: String(decoded.customerPhone || ''),
          customerAddress: decoded.deliveryAddress ? String(decoded.deliveryAddress) : (decoded.customerAddress ? String(decoded.customerAddress) : undefined),
          paymentStatus: decoded.paymentStatus ? String(decoded.paymentStatus) : undefined,
          sourceQuotationNumber: decoded.sourceQuotationNumber ? String(decoded.sourceQuotationNumber) : undefined,
          items: rawItems.map((it: any) => ({
            id: it.id,
            name: String(it.productName || it.name || 'Item'),
            brand: String(it.brand || ''),
            model: String(it.model || ''),
            specs: String(it.specs || ''),
            serialNo: String(it.serialNo || 'Not Collect Yet'),
            warranty: String(it.warranty || ''),
            quantity: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0),
            amount: Number(it.totalPrice ?? it.amount ?? (Number(it.unitPrice || 0) * Number(it.quantity || 1))),
          })),
          subtotal: Number(decoded.subtotal ?? decoded.totalAmount ?? 0),
          discount: Number(decoded.discount || 0),
          totalAmount: Number(decoded.totalAmount || 0),
          warrantyPolicyLabel: decoded.warrantyPolicyLabel ? String(decoded.warrantyPolicyLabel) : undefined,
          fullLaptopWarranty:
            decoded.fullLaptopWarranty && !/^1\s*month$/i.test(String(decoded.fullLaptopWarranty).trim())
              ? String(decoded.fullLaptopWarranty)
              : '1 Month Replace',
          serviceWarranty: String(decoded.serviceWarranty || '5 Years'),
          softwareAuthor: 'Software Developed By Jahid Hasan | JHF Laptop Zone',
          watermarkOpacity: typeof decoded.watermarkOpacity === 'number' ? decoded.watermarkOpacity : 0.12,
          isDeleted: Boolean(decoded.isDeleted),
        };
        out.push(snapshot);
      }
      firestoreOrdersListCache = { fetchedAt: now, docs: out };
      return out;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

function readAllCachedOrderInvoices(): InvoicePdfSnapshot[] {
  const byId = new Map<string, InvoicePdfSnapshot>();
  for (const [id, snap] of memoryInvoiceCache.entries()) {
    byId.set(id, snap);
  }
  try {
    if (fs.existsSync(INVOICE_CACHE_DIR)) {
      const files = fs.readdirSync(INVOICE_CACHE_DIR);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        try {
          const raw = fs.readFileSync(path.join(INVOICE_CACHE_DIR, file), 'utf8');
          const parsed = JSON.parse(raw) as InvoicePdfSnapshot;
          if (parsed?.id) {
            const safeId = sanitizeInvoiceId(parsed.id);
            if (safeId && !byId.has(safeId)) {
              byId.set(safeId, parsed);
            }
          }
        } catch {
          // Ignore malformed cache file
        }
      }
    }
  } catch {
    // Ignore read error
  }
  return Array.from(byId.values());
}

export async function searchOrderInvoicesForPublic(queryText: string): Promise<PublicInvoiceSearchResult[]> {
  const cleanQ = String(queryText || '').trim().toLowerCase();
  const digitsQ = cleanQ.replace(/\D/g, '');
  if (cleanQ.length < 3) return [];

  const mergedById = new Map<string, InvoicePdfSnapshot & { isDeleted?: boolean }>();
  const firestoreOrders = await fetchAllOrderInvoicesFromFirestore();
  for (const docSnap of firestoreOrders) {
    if (!docSnap.isDeleted) {
      mergedById.set(docSnap.id, docSnap);
    }
  }
  for (const cachedSnap of readAllCachedOrderInvoices()) {
    const existing = mergedById.get(cachedSnap.id);
    if (existing?.isDeleted) continue;
    mergedById.set(cachedSnap.id, { ...existing, ...cachedSnap });
  }

  const results: PublicInvoiceSearchResult[] = [];
  for (const inv of mergedById.values()) {
    if (inv.isDeleted) continue;
    const invNoLower = String(inv.invoiceNo || '').toLowerCase();
    const idLower = String(inv.id || '').toLowerCase();
    const nameLower = String(inv.customerName || '').toLowerCase();
    const companyLower = String(inv.companyName || '').toLowerCase();
    const phoneDigits = String(inv.customerPhone || '').replace(/\D/g, '');
    const phoneRawLower = String(inv.customerPhone || '').toLowerCase();

    const matchesText =
      invNoLower.includes(cleanQ) ||
      idLower.includes(cleanQ) ||
      nameLower.includes(cleanQ) ||
      companyLower.includes(cleanQ) ||
      phoneRawLower.includes(cleanQ);
    const matchesDigits = digitsQ.length >= 3 && phoneDigits.includes(digitsQ);

    if (!matchesText && !matchesDigits) continue;

    const safeId = sanitizeInvoiceId(inv.id);
    if (!safeId) continue;
    const token = sanitizeToken(inv.publicPdfToken || '') || deriveStablePdfToken(safeId);

    // Ensure snapshot is cached locally with resolved token so PDF download works immediately
    if (!readLocalInvoiceCache(safeId) || !inv.publicPdfToken) {
      writeInvoiceCache({ ...inv, id: safeId, publicPdfToken: token });
    }

    const joinedItemText = (inv.items || []).map((i) => `${i.name || ''} ${i.specs || ''}`).join(' ');
    const isPcOrder = /\b(desktop|tower|prodesk|elitedesk|optiplex|thinkcentre|thinkstation|precision|280\s*g\d*|cpu|pc)\b/i.test(
      joinedItemText
    );
    const warrantyPolicyLabel =
      inv.warrantyPolicyLabel || (isPcOrder ? 'Full CPU & Spare Parts' : 'Full Laptop & Spare Parts');
    const fullWarranty =
      inv.fullLaptopWarranty && !/^1\s*month$/i.test(String(inv.fullLaptopWarranty).trim())
        ? String(inv.fullLaptopWarranty)
        : '1 Month Replace';

    results.push({
      source: 'store',
      id: safeId,
      invoiceNo: String(inv.invoiceNo || safeId),
      date: String(inv.date || ''),
      customerName: String(inv.customerName || 'Customer'),
      companyName: inv.companyName,
      customerPhone: String(inv.customerPhone || ''),
      customerAddress: inv.customerAddress,
      salesBy: inv.salesBy || 'Jahid Hasan',
      paymentStatus: inv.paymentStatus || 'Paid',
      subtotal: Number(inv.subtotal ?? inv.totalAmount ?? 0),
      discount: Number(inv.discount || 0),
      totalAmount: Number(inv.totalAmount || 0),
      items: (inv.items || []).map((it) => ({
        name: String(it.name || 'Item'),
        specs: it.specs ? String(it.specs) : undefined,
        serialNo: it.serialNo ? String(it.serialNo) : undefined,
        warranty: it.warranty ? String(it.warranty) : undefined,
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.unitPrice || 0),
        amount: Number(it.amount ?? Number(it.unitPrice || 0) * Number(it.quantity || 1)),
      })),
      warrantyPolicyLabel,
      fullWarranty,
      serviceWarranty: String(inv.serviceWarranty || '5 Years'),
      pdfUrl: `/invoice-pdf/${encodeURIComponent(safeId)}/${encodeURIComponent(token)}.pdf`,
    });
  }

  return results;
}

function tokensMatch(expected: string | undefined, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function numberToWordsBDT(num: number): string {
  if (!num || num <= 0) return 'Zero Taka Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n: number): string {
    if (n === 0) return '';
    if (n < 20) return a[n] + ' ';
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '') + ' ';
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred ' + (n % 100 !== 0 ? inWords(n % 100) : '');
    if (n < 100000) return inWords(Math.floor(n / 1000)) + 'Thousand ' + (n % 1000 !== 0 ? inWords(n % 1000) : '');
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + 'Lakh ' + (n % 100000 !== 0 ? inWords(n % 100000) : '');
    return inWords(Math.floor(n / 10000000)) + 'Crore ' + (n % 10000000 !== 0 ? inWords(n % 10000000) : '');
  }

  const cleanNum = Math.floor(Math.abs(num));
  const words = inWords(cleanNum).trim();
  return (words || 'Zero') + ' Taka Only';
}

function formatPdfMoney(amount?: number): string {
  const num = Number(amount || 0);
  return `${Math.round(num).toLocaleString('en-US')} TK`;
}

function toAsciiSafe(text: string | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(/\u09F3/g, 'BDT ')
    .replace(/\u2022/g, '|')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function formatSerialForCell(rawSerial?: string): string {
  const clean = toAsciiSafe(rawSerial || '');
  if (!clean || /^not\s*collect(?:ed)?\s*yet$/i.test(clean)) return 'Not Collected Yet';
  if (/^n\/?a$/i.test(clean) || /^not\s*applicable$/i.test(clean)) return 'N/A';
  const rawParts = clean
    .split(/\s*(?:\n|;)\s*/)
    .flatMap((chunk) => {
      const commaParts = chunk.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
      if (commaParts.length > 1 && commaParts.every((p) => !/\s{2,}/.test(p) && p.length <= 42)) {
        return commaParts;
      }
      return chunk.trim() ? [chunk.trim()] : [];
    });
  return rawParts
    .map((part) => {
      const stripped = part.replace(/^(?:S\/N|SN|Serial(?:\s*No\.?)?)\s*:\s*/i, '').trim();
      if (!stripped) return '';
      if (/^n\/?a$/i.test(stripped)) return 'N/A';
      if (/^not\s*collect(?:ed)?\s*yet$/i.test(stripped)) return 'Not Collected Yet';
      return `S/N: ${stripped}`;
    })
    .filter(Boolean)
    .join('\n');
}

// ==========================================
// SALES INVOICE PDF STREAMER (JHF BRANDED A4)
// ==========================================

function streamInvoicePdf(invoice: InvoicePdfSnapshot, res: Response, asAttachment: boolean) {
  const safeNo = sanitizeInvoiceId(invoice.invoiceNo || invoice.id) || 'JHF-Sales-Invoice';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${asAttachment ? 'attachment' : 'inline'}; filename="${safeNo}.pdf"`
  );
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const doc = new PDFDocument({
    size: 'A4',
    margin: 34,
    bufferPages: true,
    info: {
      Title: `JHF Laptop Zone Sales Invoice - ${invoice.invoiceNo || safeNo}`,
      Author: 'JHF Laptop Zone',
      Subject: `Official Sales Invoice for ${invoice.customerName}`,
    },
  });

  doc.pipe(res);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const margin = 34;
  const contentWidth = pageWidth - margin * 2;
  const watermarkOpacity = Math.min(0.3, Math.max(0.04, Number(invoice.watermarkOpacity ?? 0.12)));

  const drawWatermarkOnCurrentPage = () => {
    doc.save();
    doc.opacity(watermarkOpacity);
    doc.translate(pageWidth / 2, pageHeight / 2);
    if (fs.existsSync(LOGO_FULL_PATH)) {
      doc.image(LOGO_FULL_PATH, -165, -136, { width: 330 });
    } else {
      doc
        .font('Helvetica-Bold')
        .fontSize(48)
        .fillColor('#0f172a')
        .text('JHF LAPTOP ZONE', -240, -24, { width: 480, align: 'center' });
    }
    doc.opacity(1);
    doc.restore();
  };

  const ensureSpace = (neededHeight: number) => {
    if (doc.y + neededHeight > pageHeight - margin - 34) {
      doc.addPage();
    }
  };

  // --- TOP EXECUTIVE LETTERHEAD ---
  const topY = doc.y;

  // Transparent JHF Laptop Zone emblem top-left
  if (fs.existsSync(LOGO_MARK_PATH)) {
    doc.image(LOGO_MARK_PATH, margin, topY, { fit: [52, 38], align: 'center', valign: 'center' });
  } else {
    doc
      .save()
      .roundedRect(margin, topY + 2, 44, 44, 6)
      .fillAndStroke('#0f172a', '#1e3a8a')
      .restore();
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor('#ffffff')
      .text('JHF', margin, topY + 16, { width: 44, align: 'center' });
  }

  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#0f172a')
    .text('JHF LAPTOP ZONE', margin + 52, topY, { width: contentWidth - 104, align: 'center' });

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#1e3a8a')
    .text(
      'Best Laptop Buy, Sell & Accessories Importer, Traders & Suppliers',
      margin + 52,
      doc.y + 1,
      { width: contentWidth - 104, align: 'center' }
    );

  doc
    .font('Helvetica')
    .fontSize(7.8)
    .fillColor('#334155')
    .text(
      'Main Office: Sonali Trade, Shop No: 1001 & 1040, ECS Computer City Centre, Multiplan, New Elephant Road, Dhaka',
      margin,
      doc.y + 3,
      { width: contentWidth, align: 'center' }
    )
    .text('Branch Office: Baroipara Bazar, Chandra, Gazipur', margin, doc.y + 1, {
      width: contentWidth,
      align: 'center',
    })
    .text(
      'Mobile: 01935-693071, 01731-693071  |  Email: jhflaptopzone@gmail.com  |  Web: www.jhflaptopzone.com',
      margin,
      doc.y + 1,
      { width: contentWidth, align: 'center' }
    );

  // Horizontal Accent Rule
  const hrY = doc.y + 8;
  doc
    .moveTo(margin, hrY)
    .lineTo(pageWidth - margin, hrY)
    .lineWidth(1.8)
    .strokeColor('#0f172a')
    .stroke();

  // SALES INVOICE Banner
  const titleY = hrY + 9;
  doc
    .font('Helvetica-Bold')
    .fontSize(16.5)
    .fillColor('#0f172a')
    .text('SALES INVOICE', margin, titleY, { width: contentWidth, align: 'center' });

  if (invoice.sourceQuotationNumber) {
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#475569')
      .text(
        `Generated from Quotation: ${toAsciiSafe(invoice.sourceQuotationNumber)}`,
        margin,
        doc.y + 1,
        { width: contentWidth, align: 'center' }
      );
  }

  doc.y += 10;

  // --- TWO COLUMN CUSTOMER & INVOICE METADATA ---
  const metaStartY = doc.y;
  const colW = (contentWidth - 14) / 2;

  const leftRows: Array<[string, string]> = [
    ['Customer:', toAsciiSafe(invoice.customerName) || 'N/A'],
    ...(invoice.companyName ? [['Company:', toAsciiSafe(invoice.companyName)] as [string, string]] : []),
    ['Mobile:', toAsciiSafe(invoice.customerPhone) || 'N/A'],
    ['Address:', toAsciiSafe(invoice.customerAddress) || 'Dhaka, Bangladesh'],
  ];

  const rightRows: Array<[string, string]> = [
    ['Invoice No:', toAsciiSafe(invoice.invoiceNo || invoice.id)],
    ['Date:', toAsciiSafe(invoice.date || new Date().toISOString().slice(0, 10))],
    ['Sales By:', toAsciiSafe(invoice.salesBy || 'Jahid Hasan')],
    ...(invoice.paymentStatus
      ? [['Payment:', toAsciiSafe(String(invoice.paymentStatus).toUpperCase())] as [string, string]]
      : []),
  ];

  const maxRows = Math.max(leftRows.length, rightRows.length);
  const metaHeight = Math.max(58, maxRows * 13.5 + 14);

  doc
    .save()
    .roundedRect(margin, metaStartY, colW, metaHeight, 4)
    .fillAndStroke('#f8fafc', '#cbd5e1')
    .roundedRect(margin + colW + 14, metaStartY, colW, metaHeight, 4)
    .fillAndStroke('#f8fafc', '#cbd5e1')
    .restore();

  let ly = metaStartY + 8;
  for (const [k, v] of leftRows) {
    doc
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .fillColor('#0f172a')
      .text(`${k} `, margin + 10, ly, { width: colW - 20, continued: true })
      .font('Helvetica')
      .fillColor('#1e293b')
      .text(v, { ellipsis: true });
    ly += 13.5;
  }

  let ry = metaStartY + 8;
  const rx = margin + colW + 14;
  for (const [k, v] of rightRows) {
    doc
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .fillColor('#0f172a')
      .text(`${k} `, rx + 10, ry, { width: colW - 20, continued: true })
      .font('Helvetica')
      .fillColor('#1e293b')
      .text(v, { align: 'right' });
    ry += 13.5;
  }

  doc.y = metaStartY + metaHeight + 12;

  // --- 7-COLUMN TABLE: SL | Model / Product Description | Serial No. | Warranty | Qty | Unit Price | Total ---
  const colSL = 24;
  const colDesc = 152;
  const colSerial = 92;
  const colWarranty = 78;
  const colQty = 28;
  const colUnit = 72;
  const colTot = contentWidth - colSL - colDesc - colSerial - colWarranty - colQty - colUnit;

  const colEdges = [
    margin,
    margin + colSL,
    margin + colSL + colDesc,
    margin + colSL + colDesc + colSerial,
    margin + colSL + colDesc + colSerial + colWarranty,
    margin + colSL + colDesc + colSerial + colWarranty + colQty,
    margin + colSL + colDesc + colSerial + colWarranty + colQty + colUnit,
    margin + contentWidth,
  ];

  const drawVerticalGrid = (yTop: number, height: number, strokeColor: string) => {
    doc.save().lineWidth(0.5).strokeColor(strokeColor);
    for (let i = 1; i < colEdges.length - 1; i++) {
      doc.moveTo(colEdges[i], yTop).lineTo(colEdges[i], yTop + height).stroke();
    }
    doc.restore();
  };

  const drawTableHeader = () => {
    const thY = doc.y;
    const thH = 22;
    doc
      .save()
      .rect(margin, thY, contentWidth, thH)
      .fillAndStroke('#0f172a', '#0f172a')
      .restore();

    drawVerticalGrid(thY, thH, '#334155');

    doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#ffffff');
    doc.text('SL', colEdges[0] + 2, thY + 7, { width: colSL - 4, align: 'center' });
    doc.text('Model / Product Description', colEdges[1] + 5, thY + 7, { width: colDesc - 10 });
    doc.text('Serial No.', colEdges[2] + 5, thY + 7, { width: colSerial - 10 });
    doc.text('Warranty', colEdges[3] + 5, thY + 7, { width: colWarranty - 10 });
    doc.text('Qty', colEdges[4] + 2, thY + 7, { width: colQty - 4, align: 'center' });
    doc.text('Unit Price', colEdges[5] + 2, thY + 7, { width: colUnit - 6, align: 'right' });
    doc.text('Total', colEdges[6] + 2, thY + 7, { width: colTot - 6, align: 'right' });
    doc.y = thY + thH;
  };

  ensureSpace(48);
  drawTableHeader();

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  if (items.length === 0) {
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748b')
      .text('No items listed in this invoice.', margin, doc.y + 10, {
        width: contentWidth,
        align: 'center',
      });
    doc.y += 28;
  } else {
    items.forEach((item, idx) => {
      const sl = String(idx + 1).padStart(2, '0');
      const titleText = toAsciiSafe(item.name || 'Product');
      const specsText = toAsciiSafe(item.specs || '');
      const serialText = formatSerialForCell(item.serialNo);
      const warrantyText = toAsciiSafe(item.warranty || '') || 'Standard';

      doc.font('Helvetica-Bold').fontSize(8);
      const titleH = doc.heightOfString(titleText, { width: colDesc - 10 });
      doc.font('Helvetica').fontSize(7.2);
      const specsH = specsText ? doc.heightOfString(specsText, { width: colDesc - 10 }) + 2 : 0;
      const serialH = doc.heightOfString(serialText, { width: colSerial - 10 });
      const warrantyH = doc.heightOfString(warrantyText, { width: colWarranty - 10 });

      const rowH = Math.max(titleH + specsH, serialH, warrantyH, 18) + 10;

      if (doc.y + rowH > pageHeight - margin - 34) {
        doc.addPage();
        drawTableHeader();
      }

      const rowY = doc.y;
      if (idx % 2 === 1) {
        doc.save().rect(margin, rowY, contentWidth, rowH).fill('#f8fafc').restore();
      }

      doc
        .save()
        .rect(margin, rowY, contentWidth, rowH)
        .lineWidth(0.5)
        .strokeColor('#cbd5e1')
        .stroke()
        .restore();
      drawVerticalGrid(rowY, rowH, '#cbd5e1');

      // SL
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#334155')
        .text(sl, colEdges[0] + 2, rowY + 5, { width: colSL - 4, align: 'center' });

      // Model / Description + Specs
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(titleText, colEdges[1] + 5, rowY + 5, { width: colDesc - 10 });
      if (specsText) {
        doc
          .font('Helvetica')
          .fontSize(7.1)
          .fillColor('#475569')
          .text(specsText, colEdges[1] + 5, rowY + 5 + titleH + 2, { width: colDesc - 10 });
      }

      // Serial No. (Dedicated column)
      doc
        .font('Helvetica')
        .fontSize(7.2)
        .fillColor('#0f172a')
        .text(serialText, colEdges[2] + 5, rowY + 5, { width: colSerial - 10 });

      // Warranty (Dedicated column)
      doc
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .fillColor('#1e3a8a')
        .text(warrantyText, colEdges[3] + 5, rowY + 5, { width: colWarranty - 10 });

      // Qty
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(String(item.quantity || 1), colEdges[4] + 2, rowY + 5, {
          width: colQty - 4,
          align: 'center',
        });

      // Unit Price
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(formatPdfMoney(item.unitPrice), colEdges[5] + 2, rowY + 5, {
          width: colUnit - 6,
          align: 'right',
        });

      // Total
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(formatPdfMoney(item.amount), colEdges[6] + 2, rowY + 5, {
          width: colTot - 6,
          align: 'right',
        });

      doc.y = rowY + rowH;
    });
  }

  doc.y += 10;

  // --- TOTALS SUMMARY BOX ---
  ensureSpace(90);
  const summaryW = 215;
  const summaryX = pageWidth - margin - summaryW;
  let sy = doc.y;

  const computedSubtotal =
    typeof invoice.subtotal === 'number' && invoice.subtotal > 0
      ? invoice.subtotal
      : items.reduce((sum, it) => sum + Number(it.amount || 0), 0);
  const discountVal = Math.max(0, Number(invoice.discount || 0));

  if (discountVal > 0) {
    doc
      .font('Helvetica')
      .fontSize(8.2)
      .fillColor('#475569')
      .text('Sub Total:', summaryX, sy, { width: 95 })
      .font('Helvetica-Bold')
      .fillColor('#0f172a')
      .text(formatPdfMoney(computedSubtotal), summaryX + 95, sy, { width: summaryW - 95, align: 'right' });
    sy += 14;

    doc
      .font('Helvetica')
      .fontSize(8.2)
      .fillColor('#047857')
      .text('Discount:', summaryX, sy, { width: 95 })
      .font('Helvetica-Bold')
      .fillColor('#047857')
      .text(`-${formatPdfMoney(discountVal)}`, summaryX + 95, sy, { width: summaryW - 95, align: 'right' });
    sy += 15;
  }

  // Highlighted Grand Total Box
  doc
    .save()
    .roundedRect(summaryX, sy, summaryW, 24, 3)
    .fillAndStroke('#0f172a', '#0f172a')
    .restore();
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#ffffff')
    .text('Total Amount', summaryX + 10, sy + 7, { width: 95 })
    .text(formatPdfMoney(invoice.totalAmount), summaryX + 100, sy + 7, {
      width: summaryW - 110,
      align: 'right',
    });

  // In Words (left side aligned cleanly)
  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text('In Words : ', margin, sy + 7, { width: summaryX - margin - 12, continued: true })
    .font('Helvetica')
    .fillColor('#334155')
    .text(numberToWordsBDT(invoice.totalAmount || 0));

  doc.y = Math.max(sy + 34, doc.y + 10);

  // --- WARRANTY POLICY BOX ---
  const combinedText = items
    .map((it) => `${it.name || ''} ${it.model || ''} ${it.specs || ''}`)
    .join(' ');
  const looksPc =
    /\b(desktop|tower|micro\s*tower|mini\s*tower|sff|prodesk|elitedesk|optiplex|thinkcentre|thinkstation|precision|280\s*g\d*|motherboard|casing|power\s*supply|psu|ryzen\s*\d|desktop\s*hdd|brand\s*pc|custom\s*pc|cpu)\b|\[(processor|motherboard|ram|ssd|hdd|gpu|graphics|casing|psu|power supply|cpu cooler|monitor|ups)\]/i.test(
      combinedText
    );
  const looksLaptop =
    /\b(laptop|thinkpad|latitude|elitebook|probook|zbook|pavilion|envy|spectre|macbook|ideapad|yogabook|zenbook|vivobook|inspiron|vostro|xps|chromebook|notebook)\b/i.test(
      combinedText
    );
  const resolvedPolicyLabel = toAsciiSafe(
    invoice.warrantyPolicyLabel ||
      (looksPc && !looksLaptop
        ? 'Full CPU & Spare Parts'
        : looksPc && looksLaptop
        ? 'Full Device & Spare Parts'
        : 'Full Laptop & Spare Parts')
  );
  const rawFullWarr = toAsciiSafe(invoice.fullLaptopWarranty || '');
  const fullWarr = !rawFullWarr || /^1\s*month$/i.test(rawFullWarr) ? '1 Month Replace' : rawFullWarr;
  const servWarr = toAsciiSafe(invoice.serviceWarranty || '5 Years');
  ensureSpace(125);
  const wBoxY = doc.y;
  const wBoxH = 44;

  doc
    .save()
    .roundedRect(margin, wBoxY, contentWidth, wBoxH, 4)
    .fillAndStroke('#f8fafc', '#cbd5e1')
    .restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text('Warranty Policy', margin + 10, wBoxY + 7);
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#334155')
    .text(`* ${resolvedPolicyLabel} : ${fullWarr}`, margin + 16, wBoxY + 20, { width: contentWidth - 26 })
    .text(`* Service : ${servWarr}`, margin + 16, wBoxY + 31, { width: contentWidth - 26 });

  doc.y = wBoxY + wBoxH + 34;

  // --- SIGNATURES & THANK YOU ---
  ensureSpace(82);
  const sigTop = doc.y;
  const sigW = 155;
  const leftSigX = margin + 30;
  const rightSigX = pageWidth - margin - 30 - sigW;

  doc
    .moveTo(leftSigX, sigTop)
    .lineTo(leftSigX + sigW, sigTop)
    .lineWidth(0.8)
    .strokeColor('#0f172a')
    .stroke();
  doc
    .moveTo(rightSigX, sigTop)
    .lineTo(rightSigX + sigW, sigTop)
    .lineWidth(0.8)
    .strokeColor('#0f172a')
    .stroke();

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text('Customer Signature', leftSigX, sigTop + 5, { width: sigW, align: 'center' })
    .text('Authorized Signature', rightSigX, sigTop + 5, { width: sigW, align: 'center' });

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#1e3a8a')
    .text('Thank You For Your Purchase', margin, sigTop + 28, {
      width: contentWidth,
      align: 'center',
    });

  // Apply watermark & page footer across all buffered pages
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    drawWatermarkOnCurrentPage();
    doc
      .font('Helvetica-Oblique')
      .fontSize(7.6)
      .fillColor('#475569')
      .text(
        'This is a software-generated invoice. No physical signature is required.',
        margin,
        pageHeight - margin - 21,
        { width: contentWidth, align: 'center' }
      );
    doc
      .font('Helvetica')
      .fontSize(7.2)
      .fillColor('#64748b')
      .text(
        `${toAsciiSafe(invoice.softwareAuthor || 'Software Developed By Jahid Hasan | JHF Laptop Zone')}  |  Invoice: ${safeNo}  |  Page ${i + 1} of ${range.count}`,
        margin,
        pageHeight - margin - 10,
        { width: contentWidth, align: 'center' }
      );
  }

  doc.end();
}

export function registerInvoiceRoutes(app: Express) {
  // Register / update sales invoice PDF snapshot from Admin Panel
  app.post('/api/invoices/register', (req: Request, res: Response) => {
    const body = req.body as Partial<InvoicePdfSnapshot> | undefined;
    if (!body || !body.id || !body.publicPdfToken) {
      res.status(400).json({
        success: false,
        message: 'Invalid invoice payload: id and publicPdfToken are required.',
      });
      return;
    }

    const safeId = sanitizeInvoiceId(body.id);
    const safeToken = sanitizeToken(body.publicPdfToken);
    if (!safeId || !safeToken) {
      res.status(400).json({ success: false, message: 'Invalid invoice id or token.' });
      return;
    }

    const snapshot: InvoicePdfSnapshot = {
      id: safeId,
      invoiceNo: String(body.invoiceNo || safeId),
      publicPdfToken: safeToken,
      date: String(body.date || new Date().toISOString().slice(0, 10)),
      salesBy: String(body.salesBy || 'Jahid Hasan'),
      customerName: String(body.customerName || 'Customer'),
      companyName: body.companyName ? String(body.companyName) : undefined,
      customerPhone: String(body.customerPhone || ''),
      customerAddress: body.customerAddress ? String(body.customerAddress) : undefined,
      paymentStatus: body.paymentStatus ? String(body.paymentStatus) : undefined,
      sourceQuotationNumber: body.sourceQuotationNumber ? String(body.sourceQuotationNumber) : undefined,
      items: Array.isArray(body.items) ? body.items : [],
      subtotal: typeof body.subtotal === 'number' ? body.subtotal : Number(body.totalAmount || 0),
      discount: typeof body.discount === 'number' ? body.discount : 0,
      totalAmount: Number(body.totalAmount || 0),
      warrantyPolicyLabel: body.warrantyPolicyLabel ? String(body.warrantyPolicyLabel) : undefined,
      fullLaptopWarranty: String(
        body.fullLaptopWarranty && !/^1\s*month$/i.test(String(body.fullLaptopWarranty).trim())
          ? body.fullLaptopWarranty
          : '1 Month Replace'
      ),
      serviceWarranty: String(body.serviceWarranty || '5 Years'),
      softwareAuthor: String(body.softwareAuthor || 'Software Developed By Jahid Hasan | JHF Laptop Zone'),
      watermarkOpacity: typeof body.watermarkOpacity === 'number' ? body.watermarkOpacity : 0.12,
    };

    writeInvoiceCache(snapshot);
    res.json({
      success: true,
      invoiceId: safeId,
      token: safeToken,
      pdfUrl: `/invoice-pdf/${encodeURIComponent(safeId)}/${encodeURIComponent(safeToken)}.pdf`,
    });
  });

  // Public Sales Invoice PDF endpoint (inline preview or ?download=1)
  app.get('/invoice-pdf/:invoiceId/:token', async (req: Request, res: Response) => {
    const safeId = sanitizeInvoiceId(String(req.params.invoiceId || ''));
    const safeToken = sanitizeToken(String(req.params.token || ''));

    if (!safeId || !safeToken) {
      res.status(404).type('text/plain').send('Sales invoice link is invalid or incomplete.');
      return;
    }

    let invoice = readLocalInvoiceCache(safeId);
    if (!invoice || !tokensMatch(invoice.publicPdfToken, safeToken)) {
      const firestoreMatch = await fetchOrderInvoiceFromFirestore(safeId);
      if (firestoreMatch && tokensMatch(firestoreMatch.publicPdfToken, safeToken)) {
        invoice = firestoreMatch;
        writeInvoiceCache(firestoreMatch);
      }
    }

    if (!invoice || !tokensMatch(invoice.publicPdfToken, safeToken)) {
      res
        .status(404)
        .type('text/plain')
        .send('Sales invoice PDF not found or link expired. Open the invoice in Admin and click Download PDF to refresh.');
      return;
    }

    const asAttachment = req.query.download === '1' || req.query.download === 'true';
    streamInvoicePdf(invoice, res, asAttachment);
  });
}
