import type { Express, Request, Response } from 'express';
import * as cheerio from 'cheerio';
import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getValidatedServerEnv } from './envConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const QUOTATION_CACHE_DIR = path.resolve(__dirname, '.quotation-cache');
const LOGO_MARK_PATH = path.resolve(ROOT_DIR, 'public', 'jhf-logo-mark.png');
const LOGO_FULL_PATH = path.resolve(ROOT_DIR, 'public', 'jhf-logo.png');

export interface BrandDesktopPdfMeta {
  modelId?: string;
  configurationId?: string;
  formFactor?: string;
  processor?: string;
  processorGeneration?: string;
  ram?: string;
  ssd?: string;
  hdd?: string;
  graphics?: string;
  motherboard?: string;
  casing?: string;
  powerSupply?: string;
  operatingSystem?: string;
}

export interface QuotationPdfLineItem {
  id?: string;
  itemType?: 'laptop' | 'desktop_component' | 'brand_desktop' | 'accessory';
  componentCategory?: string;
  productSource?: string;
  brand?: string;
  model?: string;
  productName: string;
  specification?: string;
  condition?: string;
  warranty?: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  brandDesktopMeta?: BrandDesktopPdfMeta;
}

export interface QuotationPdfSnapshot {
  id: string;
  quotationNumber: string;
  publicPdfToken?: string;
  category?: string;
  status?: string;
  quotationDate?: string;
  validUntil?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  companyName?: string;
  customerAddress?: string;
  referenceNotes?: string;
  salesBy?: string;
  items: QuotationPdfLineItem[];
  productSubtotal?: number;
  additionalAccessories?: number;
  assemblyCharge?: number;
  deliveryCharge?: number;
  discountType?: 'fixed' | 'percent';
  discountValue?: number;
  discountAmount?: number;
  vatEnabled?: boolean;
  vatPercent?: number;
  vatAmount?: number;
  grandTotal: number;
  termsAndConditions?: string[];
  watermarkOpacity?: number;
  convertedInvoiceNo?: string;
}

export interface OnlinePriceSuggestionItem {
  retailer: string;
  productName: string;
  brand: string;
  model: string;
  price: number;
  url: string;
  availability: string;
  conditionTag: 'Brand New' | 'Used / Refurbished' | 'Condition Unspecified';
  checkedAt: string;
  sourceMethod: 'direct_retailer' | 'search_index';
}

export interface RetailerLookupStatus {
  retailer: string;
  priority: number;
  status: 'ok' | 'blocked' | 'unavailable' | 'no_match';
  resultCount: number;
  searchUrl: string;
  checkedAt: string;
  message: string;
}

const memoryQuotationCache = new Map<string, QuotationPdfSnapshot>();

function sanitizeQuotationId(raw: string): string {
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
    if (!fs.existsSync(QUOTATION_CACHE_DIR)) {
      fs.mkdirSync(QUOTATION_CACHE_DIR, { recursive: true });
    }
  } catch {
    // Non-fatal on read-only FS
  }
}

function resolveCacheFilePath(safeId: string): string | null {
  const candidate = path.resolve(QUOTATION_CACHE_DIR, `${safeId}.json`);
  if (!candidate.startsWith(QUOTATION_CACHE_DIR + path.sep)) {
    return null;
  }
  return candidate;
}

function writeQuotationCache(q: QuotationPdfSnapshot) {
  const safeId = sanitizeQuotationId(q.id);
  if (!safeId || !q.publicPdfToken) return;
  memoryQuotationCache.set(safeId, q);
  try {
    ensureCacheDir();
    const targetPath = resolveCacheFilePath(safeId);
    if (targetPath) {
      fs.writeFileSync(targetPath, JSON.stringify(q), 'utf8');
    }
  } catch {
    // Memory cache stays active
  }
}

function readLocalQuotationCache(quotationId: string): QuotationPdfSnapshot | null {
  const safeId = sanitizeQuotationId(quotationId);
  if (!safeId) return null;
  const mem = memoryQuotationCache.get(safeId);
  if (mem) return mem;
  try {
    const filePath = resolveCacheFilePath(safeId);
    if (filePath && fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as QuotationPdfSnapshot;
      if (parsed && parsed.id) {
        memoryQuotationCache.set(safeId, parsed);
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

async function fetchQuotationFromFirestore(quotationId: string): Promise<QuotationPdfSnapshot | null> {
  try {
    const rawCfg = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(rawCfg) as { projectId?: string; firestoreDatabaseId?: string };
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/quotations/${encodeURIComponent(
      quotationId
    )}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) return null;
      const docJson: any = await resp.json();
      const fields = docJson?.fields;
      if (!fields || typeof fields !== 'object') return null;
      const decoded: Record<string, any> = { id: quotationId };
      for (const [k, v] of Object.entries(fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      return decoded as QuotationPdfSnapshot;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function tokensMatch(expected: string | undefined, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ==========================================
// NUMBER TO WORDS (BDT) FOR QUOTATION PDF
// ==========================================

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
  return `BDT ${Math.round(num).toLocaleString('en-US')}`;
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

// ==========================================
// QUOTATION PDF STREAMER (JHF BRANDED A4)
// ==========================================

function streamQuotationPdf(quotation: QuotationPdfSnapshot, res: Response, asAttachment: boolean) {
  const safeId = sanitizeQuotationId(quotation.quotationNumber || quotation.id) || 'JHF-Quotation';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${asAttachment ? 'attachment' : 'inline'}; filename="${safeId}.pdf"`
  );
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const doc = new PDFDocument({
    size: 'A4',
    margin: 36,
    bufferPages: true,
    info: {
      Title: `JHF Laptop Zone Quotation - ${quotation.quotationNumber || safeId}`,
      Author: 'JHF Laptop Zone',
      Subject: `Official Quotation for ${quotation.customerName}`,
    },
  });

  doc.pipe(res);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  const watermarkOpacity = Math.min(0.3, Math.max(0.04, Number(quotation.watermarkOpacity ?? 0.12)));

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
        .fillColor('#000000')
        .text('JHF LAPTOP ZONE', -240, -24, { width: 480, align: 'center' });
    }
    doc.opacity(1);
    doc.restore();
  };

  const ensureSpace = (neededHeight: number) => {
    if (doc.y + neededHeight > pageHeight - margin - 32) {
      doc.addPage();
    }
  };

  // --- COMPANY HEADER (Centered JHF Laptop Zone Branding matching Sales Invoice) ---
  const topY = doc.y;

  // Transparent JHF Laptop Zone emblem top-left
  if (fs.existsSync(LOGO_MARK_PATH)) {
    doc.image(LOGO_MARK_PATH, margin, topY, { fit: [52, 38], align: 'center', valign: 'center' });
  } else {
    doc
      .save()
      .roundedRect(margin, topY, 44, 44, 6)
      .fillAndStroke('#0f172a', '#1d4ed8')
      .restore();
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor('#ffffff')
      .text('JHF', margin, topY + 14, { width: 44, align: 'center' });
  }

  // Center Company Title & Details
  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#0f172a')
    .text('JHF LAPTOP ZONE', margin + 52, topY, { width: contentWidth - 104, align: 'center' });

  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#1d4ed8')
    .text('Computer Sales & Services | Best Laptop Buy, Sell & Custom PC Supplier', margin + 52, doc.y + 1, {
      width: contentWidth - 104,
      align: 'center',
    });

  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#334155')
    .text('Main Office: Sonali Trade, Shop No: 1001 & 1040, ECS Computer City Centre (Multiplan), Dhaka', margin, doc.y + 3, {
      width: contentWidth,
      align: 'center',
    })
    .text('Branch Office: Baroipara Bazar, Chandra, Gazipur', margin, doc.y + 1, {
      width: contentWidth,
      align: 'center',
    })
    .text('Mobile: 01935-693071, 01731-693071  |  Email: jhflaptopzone@gmail.com  |  Web: www.jhflaptopzone.com', margin, doc.y + 1, {
      width: contentWidth,
      align: 'center',
    });

  // Divider
  const hrY = doc.y + 8;
  doc
    .moveTo(margin, hrY)
    .lineTo(pageWidth - margin, hrY)
    .lineWidth(1.6)
    .strokeColor('#0f172a')
    .stroke();

  // Document Main Title: QUOTATION
  doc
    .font('Helvetica-Bold')
    .fontSize(17)
    .fillColor('#0f172a')
    .text('QUOTATION', margin, hrY + 9, {
      width: contentWidth,
      align: 'center',
    });

  const catSubtitle =
    quotation.category === 'desktop'
      ? 'CUSTOM DESKTOP PC & ACCESSORIES QUOTATION'
      : quotation.category === 'brand_desktop'
      ? 'BRAND DESKTOP / TOWER PC QUOTATION'
      : quotation.category === 'mixed'
      ? 'LAPTOP, BRAND PC & CUSTOM HARDWARE QUOTATION'
      : 'LAPTOP & IT HARDWARE QUOTATION';

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#475569')
    .text(catSubtitle, margin, doc.y + 1, {
      width: contentWidth,
      align: 'center',
    });

  doc.y += 10;

  // --- TWO COLUMN CUSTOMER & QUOTATION METADATA ---
  const metaStartY = doc.y;
  const colW = (contentWidth - 16) / 2;

  const leftRows: Array<[string, string]> = [
    ['Customer:', toAsciiSafe(quotation.customerName) || 'N/A'],
    ...(quotation.companyName ? [['Company:', toAsciiSafe(quotation.companyName)] as [string, string]] : []),
    ['Contact:', toAsciiSafe(quotation.customerPhone) || 'N/A'],
    ...(quotation.customerEmail ? [['Email:', toAsciiSafe(quotation.customerEmail)] as [string, string]] : []),
    ['Address:', toAsciiSafe(quotation.customerAddress) || 'Dhaka, Bangladesh'],
  ];

  const rightRows: Array<[string, string]> = [
    ['Quotation No:', toAsciiSafe(quotation.quotationNumber || quotation.id)],
    ['Quotation Date:', toAsciiSafe(quotation.quotationDate || new Date().toISOString().slice(0, 10))],
    ['Valid Until:', toAsciiSafe(quotation.validUntil || 'N/A')],
    ['Prepared By:', toAsciiSafe(quotation.salesBy || 'Jahid Hasan')],
    ['Status:', toAsciiSafe((quotation.status || 'pending').toUpperCase())],
  ];

  const maxRows = Math.max(leftRows.length, rightRows.length);
  const metaHeight = Math.max(66, maxRows * 13 + 14);

  doc
    .save()
    .roundedRect(margin, metaStartY, colW, metaHeight, 4)
    .fillAndStroke('#f8fafc', '#cbd5e1')
    .roundedRect(margin + colW + 16, metaStartY, colW, metaHeight, 4)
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
      .fillColor('#334155')
      .text(v, { ellipsis: true });
    ly += 13;
  }

  let ry = metaStartY + 8;
  const rx = margin + colW + 16;
  for (const [k, v] of rightRows) {
    doc
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .fillColor('#0f172a')
      .text(`${k} `, rx + 10, ry, { width: colW - 20, continued: true })
      .font('Helvetica')
      .fillColor('#334155')
      .text(v, { align: 'right' });
    ry += 13;
  }

  doc.y = metaStartY + metaHeight + 12;

  if (quotation.referenceNotes) {
    const refText = `Reference / Notes: ${toAsciiSafe(quotation.referenceNotes)}`;
    const refH = doc.heightOfString(refText, { width: contentWidth - 16 }) + 10;
    ensureSpace(refH + 6);
    const refY = doc.y;
    doc
      .save()
      .roundedRect(margin, refY, contentWidth, refH, 4)
      .fillAndStroke('#eff6ff', '#bfdbfe')
      .restore();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#1e3a8a')
      .text(refText, margin + 8, refY + 5, { width: contentWidth - 16 });
    doc.y = refY + refH + 10;
  }

  // --- PRODUCT TABLE: SL | Product Description | Specification | Qty | Unit Price | Total ---
  const colSL = 28;
  const colDesc = 148;
  const colSpec = 165;
  const colQty = 34;
  const colUnit = 72;
  const colTot = contentWidth - colSL - colDesc - colSpec - colQty - colUnit;

  const drawTableHeader = () => {
    const thY = doc.y;
    doc
      .save()
      .rect(margin, thY, contentWidth, 22)
      .fillAndStroke('#0f172a', '#0f172a')
      .restore();

    doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#ffffff');
    doc.text('SL', margin + 4, thY + 7, { width: colSL - 8, align: 'center' });
    doc.text('Product Description', margin + colSL + 5, thY + 7, { width: colDesc - 10 });
    doc.text('Specification', margin + colSL + colDesc + 5, thY + 7, { width: colSpec - 10 });
    doc.text('Qty', margin + colSL + colDesc + colSpec + 2, thY + 7, { width: colQty - 4, align: 'center' });
    doc.text('Unit Price', margin + colSL + colDesc + colSpec + colQty + 2, thY + 7, {
      width: colUnit - 6,
      align: 'right',
    });
    doc.text('Total', margin + colSL + colDesc + colSpec + colQty + colUnit + 2, thY + 7, {
      width: colTot - 8,
      align: 'right',
    });
    doc.y = thY + 22;
  };

  ensureSpace(50);
  drawTableHeader();

  const items = Array.isArray(quotation.items) ? quotation.items : [];
  if (items.length === 0) {
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748b')
      .text('No items added to this quotation.', margin, doc.y + 10, {
        width: contentWidth,
        align: 'center',
      });
    doc.y += 28;
  } else {
    items.forEach((item, idx) => {
      const sl = String(idx + 1).padStart(2, '0');
      const categoryTag =
        item.itemType === 'brand_desktop'
          ? '[Brand Desktop / Tower PC]\n'
          : item.componentCategory
          ? `[${toAsciiSafe(item.componentCategory)}]\n`
          : '';
      const brandModelLine = [item.brand, item.model].filter(Boolean).join(' ').trim();
      const descMain = `${categoryTag}${toAsciiSafe(item.productName || brandModelLine || 'Product')}`;
      const formFactorSub =
        item.brandDesktopMeta?.formFactor && !descMain.includes(item.brandDesktopMeta.formFactor)
          ? `\nForm Factor: ${toAsciiSafe(item.brandDesktopMeta.formFactor)}`
          : '';
      const descSub =
        brandModelLine && !descMain.includes(brandModelLine) ? `\n${toAsciiSafe(brandModelLine)}` : '';
      const fullDesc = `${descMain}${descSub}${formFactorSub}`.trim();

      let specText = '';
      if (item.brandDesktopMeta && item.itemType === 'brand_desktop') {
        const m = item.brandDesktopMeta;
        const cpuLine = [m.processor, m.processorGeneration ? `(${m.processorGeneration})` : '']
          .filter(Boolean)
          .join(' ');
        const storageStr = [m.ssd, m.hdd].filter(Boolean).join(' + ');
        const memStorageLine = [m.ram ? `RAM: ${m.ram}` : '', storageStr ? `Storage: ${storageStr}` : '']
          .filter(Boolean)
          .join(' | ');
        const boardPsuLine = [
          m.motherboard ? `Board: ${m.motherboard}` : '',
          m.casing ? `Casing: ${m.casing}` : '',
          m.powerSupply ? `PSU: ${m.powerSupply}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        const extraLine = [
          m.operatingSystem ? `OS: ${m.operatingSystem}` : '',
          item.condition ? `Condition: ${item.condition}` : '',
          item.warranty ? `Warranty: ${item.warranty}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const lines = [
          cpuLine ? `Processor: ${toAsciiSafe(cpuLine)}` : '',
          memStorageLine ? toAsciiSafe(memStorageLine) : '',
          m.graphics ? `Graphics: ${toAsciiSafe(m.graphics)}` : '',
          boardPsuLine ? toAsciiSafe(boardPsuLine) : '',
          extraLine ? toAsciiSafe(extraLine) : '',
        ].filter(Boolean);

        specText = lines.length > 0 ? lines.join('\n') : toAsciiSafe(item.specification) || 'Brand Desktop Standard Configuration';
      } else {
        const specParts = [
          toAsciiSafe(item.specification),
          item.condition ? `Condition: ${toAsciiSafe(item.condition)}` : '',
          item.warranty ? `Warranty: ${toAsciiSafe(item.warranty)}` : '',
        ].filter(Boolean);
        specText = specParts.join(' | ') || 'Standard Manufacturer Specification';
      }

      doc.font('Helvetica-Bold').fontSize(8);
      const descH = doc.heightOfString(fullDesc, { width: colDesc - 10 });
      doc.font('Helvetica').fontSize(7.5);
      const specH = doc.heightOfString(specText, { width: colSpec - 10 });
      const rowH = Math.max(descH, specH, 18) + 10;

      if (doc.y + rowH > pageHeight - margin - 34) {
        doc.addPage();
        drawTableHeader();
      }

      const rowY = doc.y;
      if (idx % 2 === 1) {
        doc.save().rect(margin, rowY, contentWidth, rowH).fill('#f8fafc').restore();
      }

      // Draw cell borders
      doc
        .save()
        .rect(margin, rowY, contentWidth, rowH)
        .lineWidth(0.5)
        .strokeColor('#cbd5e1')
        .stroke()
        .restore();

      doc.font('Helvetica').fontSize(8).fillColor('#334155');
      doc.text(sl, margin + 4, rowY + 5, { width: colSL - 8, align: 'center' });

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(fullDesc, margin + colSL + 5, rowY + 5, { width: colDesc - 10 });

      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#334155')
        .text(specText, margin + colSL + colDesc + 5, rowY + 5, { width: colSpec - 10 });

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(String(item.quantity || 1), margin + colSL + colDesc + colSpec + 2, rowY + 5, {
          width: colQty - 4,
          align: 'center',
        });

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(formatPdfMoney(item.unitPrice), margin + colSL + colDesc + colSpec + colQty + 2, rowY + 5, {
          width: colUnit - 6,
          align: 'right',
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(formatPdfMoney(item.totalPrice), margin + colSL + colDesc + colSpec + colQty + colUnit + 2, rowY + 5, {
          width: colTot - 8,
          align: 'right',
        });

      doc.y = rowY + rowH;
    });
  }

  doc.y += 12;

  // --- PRICE SUMMARY ---
  ensureSpace(120);
  const summaryW = 240;
  const summaryX = pageWidth - margin - summaryW;
  let sy = doc.y;

  const drawSummaryRow = (
    label: string,
    val: string,
    opts?: { bold?: boolean; size?: number; color?: string; valColor?: string; topRule?: boolean }
  ) => {
    if (opts?.topRule) {
      doc
        .moveTo(summaryX, sy)
        .lineTo(pageWidth - margin, sy)
        .lineWidth(opts.bold ? 1.4 : 0.6)
        .strokeColor(opts.bold ? '#0f172a' : '#cbd5e1')
        .stroke();
      sy += 4;
    }
    doc
      .font(opts?.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(opts?.size || 8.5)
      .fillColor(opts?.color || '#334155')
      .text(label, summaryX, sy, { width: 130 });
    doc
      .font('Helvetica-Bold')
      .fontSize(opts?.size || 8.5)
      .fillColor(opts?.valColor || '#0f172a')
      .text(val, summaryX + 130, sy, { width: summaryW - 130, align: 'right' });
    sy += (opts?.size || 8.5) + 6;
  };

  const subtotalVal =
    quotation.productSubtotal ??
    items.reduce((sum, i) => sum + Number(i.totalPrice || 0), 0);

  drawSummaryRow('Product Subtotal:', formatPdfMoney(subtotalVal));
  if ((quotation.additionalAccessories || 0) > 0) {
    drawSummaryRow('Additional Accessories:', formatPdfMoney(quotation.additionalAccessories));
  }
  if ((quotation.assemblyCharge || 0) > 0) {
    drawSummaryRow('Assembly Charge:', formatPdfMoney(quotation.assemblyCharge));
  }
  if ((quotation.deliveryCharge || 0) > 0) {
    drawSummaryRow('Delivery Charge:', formatPdfMoney(quotation.deliveryCharge));
  }
  if ((quotation.discountAmount || 0) > 0) {
    const discLabel =
      quotation.discountType === 'percent' && quotation.discountValue
        ? `Discount (${quotation.discountValue}%):`
        : 'Discount:';
    drawSummaryRow(discLabel, `-${formatPdfMoney(quotation.discountAmount)}`, {
      color: '#047857',
      valColor: '#047857',
    });
  }
  if (quotation.vatEnabled && (quotation.vatAmount || 0) > 0) {
    drawSummaryRow(`VAT (${quotation.vatPercent || 0}%):`, formatPdfMoney(quotation.vatAmount));
  }
  drawSummaryRow('Grand Total:', formatPdfMoney(quotation.grandTotal), {
    bold: true,
    size: 10.5,
    color: '#0f172a',
    valColor: '#1d4ed8',
    topRule: true,
  });

  // In Words
  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text('In Words: ', margin, sy + 4, { width: contentWidth, continued: true })
    .font('Helvetica')
    .fillColor('#334155')
    .text(numberToWordsBDT(quotation.grandTotal || 0));

  doc.y = Math.max(sy + 22, doc.y + 10);

  // --- TERMS & CONDITIONS ---
  const defaultTerms = [
    'This quotation is valid until the mentioned expiry date.',
    'Product availability is subject to confirmation.',
    'Prices may change after the quotation validity period.',
    'Warranty conditions depend on the respective product.',
    'Final confirmation is required before order processing.',
  ];
  const terms =
    Array.isArray(quotation.termsAndConditions) && quotation.termsAndConditions.length > 0
      ? quotation.termsAndConditions.map((t) => toAsciiSafe(t)).filter(Boolean)
      : defaultTerms;

  doc.font('Helvetica').fontSize(7.8);
  let termsH = 26;
  terms.forEach((t, i) => {
    termsH += doc.heightOfString(`${i + 1}. ${t}`, { width: contentWidth - 20 }) + 2.5;
  });

  ensureSpace(termsH + 78);

  const termsTop = doc.y;
  doc
    .save()
    .roundedRect(margin, termsTop, contentWidth, termsH, 5)
    .fillAndStroke('#f8fafc', '#cbd5e1')
    .restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text('TERMS & CONDITIONS', margin + 10, termsTop + 8);

  let ty = doc.y + 4;
  terms.forEach((t, i) => {
    doc
      .font('Helvetica')
      .fontSize(7.8)
      .fillColor('#334155')
      .text(`${i + 1}. ${t}`, margin + 10, ty, { width: contentWidth - 20 });
    ty = doc.y + 2;
  });

  doc.y = termsTop + termsH + 22;

  // --- THANK YOU & SIGNATURES ---
  ensureSpace(64);
  const sigTop = doc.y + 12;
  const sigW = 155;
  const leftSigX = margin + 35;
  const rightSigX = pageWidth - margin - 35 - sigW;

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
    .fontSize(9)
    .fillColor('#1d4ed8')
    .text('Thank you for choosing JHF LAPTOP ZONE.', margin, sigTop + 28, {
      width: contentWidth,
      align: 'center',
    });

  // Apply watermark & page numbers across all buffered pages
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    drawWatermarkOnCurrentPage();
    doc
      .font('Helvetica-Oblique')
      .fontSize(7.6)
      .fillColor('#475569')
      .text(
        'This is a software-generated quotation. No physical signature is required.',
        margin,
        pageHeight - margin - 21,
        { width: contentWidth, align: 'center' }
      );
    doc
      .font('Helvetica')
      .fontSize(7.2)
      .fillColor('#64748b')
      .text(
        `Software Developed By Jahid Hasan | JHF LAPTOP ZONE | Quotation: ${quotation.quotationNumber || quotation.id} | Page ${i + 1} of ${range.count}`,
        margin,
        pageHeight - margin - 10,
        { width: contentWidth, align: 'center' }
      );
  }

  doc.end();
}

// ==========================================
// ONLINE PRICE SUGGESTION ENGINE (BANGLADESH)
// ==========================================

interface RetailerTarget {
  name: string;
  priority: number;
  hostKeywords: string[];
  buildSearchUrl: (q: string) => string;
  parseHtml: ($: cheerio.CheerioAPI, searchUrl: string, query: string, checkedAt: string) => OnlinePriceSuggestionItem[];
}

function isAntiBotResponse(status: number, headers: Headers, html: string): boolean {
  const cfMitigated = headers.get('cf-mitigated') || '';
  if (status === 403 || status === 429 || cfMitigated.toLowerCase().includes('challenge')) {
    return true;
  }
  const lower = html.toLowerCase();
  return (
    (lower.includes('just a moment...') && lower.includes('cf_chl')) ||
    lower.includes('attention required! | cloudflare') ||
    lower.includes('cdn-cgi/challenge-platform') ||
    lower.includes('enable javascript and cookies to continue')
  );
}

function parseLowestReasonableBdtPrice(text: string, requireCurrencySymbol = true): number | null {
  if (!text) return null;
  const cleaned = text.replace(/\u09F3/g, '৳').replace(/\s+/g, ' ').trim();

  // First prefer numbers explicitly paired with BDT/Tk/৳ (either prefix or suffix, e.g. "12,100৳" or "৳12,100" or "Tk 12,100")
  const explicitMatches =
    cleaned.match(/(?:(?:৳|tk\.?|bdt)\s*(\d{1,3}(?:,\d{3})+|\d{3,6})|(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:৳|tk\.?|bdt))/gi) ||
    [];
  const explicitNums: number[] = [];
  for (const m of explicitMatches) {
    const digits = m.replace(/[^0-9]/g, '');
    if (!digits) continue;
    const val = parseInt(digits, 10);
    if (Number.isFinite(val) && val >= 200 && val <= 900000) {
      explicitNums.push(val);
    }
  }
  if (explicitNums.length > 0) {
    return explicitNums[0];
  }
  if (requireCurrencySymbol) return null;

  const bareMatches = cleaned.match(/\b(\d{1,3}(?:,\d{3})+|\d{3,6})\b/g) || [];
  for (const m of bareMatches) {
    const val = parseInt(m.replace(/,/g, ''), 10);
    if (Number.isFinite(val) && val >= 200 && val <= 900000) {
      return val;
    }
  }
  return null;
}

function detectBrandFromTitle(title: string): string {
  const known = [
    'AMD', 'Intel', 'ASUS', 'MSI', 'Gigabyte', 'ASRock', 'Corsair', 'Kingston',
    'G.Skill', 'Samsung', 'WD', 'Western Digital', 'Seagate', 'Crucial',
    'TeamGroup', 'Adata', 'Transcend', 'Antec', 'Cooler Master', 'DeepCool',
    'Thermalright', 'NZXT', 'Lian Li', 'LG', 'Dell', 'HP', 'Lenovo', 'Acer',
    'Apple', 'BenQ', 'ViewSonic', 'Logitech', 'A4Tech', 'Rapoo', 'Razer',
    'Redragon', 'Havit', 'Fantech', 'F&D', 'Edifier', 'Microlab', 'Apollo',
    'Prolink', 'MaxGreen', 'Value-Top', 'Walton', 'Zotac', 'Sapphire', 'PNY',
  ];
  const lower = title.toLowerCase();
  for (const b of known) {
    if (lower.includes(b.toLowerCase())) return b;
  }
  const firstWord = title.trim().split(/\s+/)[0] || 'Generic';
  return firstWord.replace(/[^a-zA-Z0-9.-]/g, '') || 'Generic';
}

function relevanceScore(title: string, query: string): number {
  const tokens = query
    .toLowerCase()
    .split(/[\s,+/()-]+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;
  const lowerTitle = title.toLowerCase();
  let matched = 0;
  for (const tok of tokens) {
    if (lowerTitle.includes(tok)) matched += 1;
  }
  return matched / tokens.length;
}

function detectListingCondition(
  text: string,
  isPrimaryRetailerCatalog: boolean
): 'Brand New' | 'Used / Refurbished' | 'Condition Unspecified' {
  const lower = (text || '').toLowerCase();
  if (
    /\b(used|refurbished|pre-owned|preowned|second hand|2nd hand|recondition|reconditioned|grade a|grade b|dubai used|uk used|open box)\b/i.test(
      lower
    )
  ) {
    return 'Used / Refurbished';
  }
  if (/\b(brand new|new sealed|intact|official brand new)\b/i.test(lower) || isPrimaryRetailerCatalog) {
    return 'Brand New';
  }
  return 'Condition Unspecified';
}

function resolveAbsUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href, base).toString();
  } catch {
    return base;
  }
}

function extractCardsWithSelectors(
  $: cheerio.CheerioAPI,
  retailerName: string,
  baseUrl: string,
  cardSelectors: string[],
  titleSelectors: string[],
  priceSelectors: string[],
  query: string,
  checkedAt: string
): OnlinePriceSuggestionItem[] {
  const results: OnlinePriceSuggestionItem[] = [];
  const seenUrls = new Set<string>();

  for (const cardSel of cardSelectors) {
    $(cardSel).each((_, el) => {
      if (results.length >= 5) return;
      const card = $(el);
      let title = '';
      let href = '';

      for (const ts of titleSelectors) {
        const node = card.find(ts).first();
        if (node.length) {
          title = node.text().replace(/\s+/g, ' ').trim();
          href = node.attr('href') || node.find('a').first().attr('href') || '';
          if (title) break;
        }
      }

      if (!title) {
        const link = card.find('a').first();
        title = link.attr('title')?.trim() || link.text().replace(/\s+/g, ' ').trim();
        href = href || link.attr('href') || '';
      }

      if (!title || title.length < 4) return;
      if (relevanceScore(title, query) < 0.35) return;

      let price: number | null = null;
      let sawPriceNode = false;
      for (const ps of priceSelectors) {
        const pNode = card.find(ps).first();
        if (pNode.length) {
          sawPriceNode = true;
          price = parseLowestReasonableBdtPrice(pNode.text(), false);
          if (price) break;
        }
      }
      if (!price && !sawPriceNode) {
        price = parseLowestReasonableBdtPrice(card.text(), true);
      }
      if (!price) return;

      const absUrl = resolveAbsUrl(href, baseUrl);
      if (seenUrls.has(absUrl)) return;
      seenUrls.add(absUrl);

      const cardLower = card.text().toLowerCase();
      const availability = cardLower.includes('out of stock')
        ? 'Out of Stock'
        : cardLower.includes('upcoming')
        ? 'Upcoming'
        : cardLower.includes('in stock')
        ? 'In Stock'
        : 'Check Retailer';

      const conditionTag = detectListingCondition(`${title} ${card.text()} ${absUrl}`, true);

      results.push({
        retailer: retailerName,
        productName: title,
        brand: detectBrandFromTitle(title),
        model: title.slice(0, 64),
        price,
        url: absUrl,
        availability,
        conditionTag,
        checkedAt,
        sourceMethod: 'direct_retailer',
      });
    });
    if (results.length > 0) break;
  }

  return results;
}

const BD_RETAILERS: RetailerTarget[] = [
  {
    name: 'Star Tech',
    priority: 1,
    hostKeywords: ['startech.com.bd'],
    buildSearchUrl: (q) => `https://www.startech.com.bd/product/search?search=${encodeURIComponent(q)}`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'Star Tech',
        searchUrl,
        ['.p-item', '.p-item-inner', '.product-thumb'],
        ['.p-item-name a', 'h4.p-item-name a', '.p-item-name', 'h4 a'],
        ['.p-item-price .price-new', '.p-item-price span', '.p-item-price'],
        query,
        checkedAt
      ),
  },
  {
    name: 'Ryans Computers',
    priority: 2,
    hostKeywords: ['ryans.com', 'ryanscomputers.com'],
    buildSearchUrl: (q) => `https://www.ryans.com/search?q=${encodeURIComponent(q)}`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'Ryans Computers',
        searchUrl,
        ['.category-single-product', '.product-box', '.card.h-100', '.product-item'],
        ['.product-title a', '.card-title a', '.grid-view-text a', 'p.card-text a', 'a[title]'],
        ['.pr-text', '.price', '.product-price', '.p-price'],
        query,
        checkedAt
      ),
  },
  {
    name: 'Smart Technologies',
    priority: 3,
    hostKeywords: ['smartbd.com'],
    buildSearchUrl: (q) => `https://smartbd.com/?s=${encodeURIComponent(q)}&post_type=product`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'Smart Technologies',
        searchUrl,
        ['.product', 'li.product', '.product-grid-item', '.product-wrapper'],
        ['.woocommerce-loop-product__title', 'h3.wd-entities-title a', 'h2 a', '.product-title a'],
        ['.price ins .woocommerce-Price-amount', '.price .woocommerce-Price-amount', '.price'],
        query,
        checkedAt
      ),
  },
  {
    name: 'Computer Source',
    priority: 4,
    hostKeywords: ['computersourcebd.com', 'computersource.com.bd'],
    buildSearchUrl: (q) => `https://www.computersourcebd.com/?s=${encodeURIComponent(q)}&post_type=product`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'Computer Source',
        searchUrl,
        ['.product', 'li.product', '.product-layout', '.product-thumb'],
        ['.woocommerce-loop-product__title', 'h4 a', '.name a', 'h2 a'],
        ['.price ins .woocommerce-Price-amount', '.price .woocommerce-Price-amount', '.price'],
        query,
        checkedAt
      ),
  },
  {
    name: 'TechLand BD',
    priority: 5,
    hostKeywords: ['techlandbd.com'],
    buildSearchUrl: (q) => `https://www.techlandbd.com/index.php?route=product/search&search=${encodeURIComponent(q)}`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'TechLand BD',
        searchUrl,
        ['.product-layout', '.product-thumb', '.product-grid-item'],
        ['.name a', '.caption h4 a', 'h4 a', '.product-name a'],
        ['.price-new', '.price', '.product-price'],
        query,
        checkedAt
      ),
  },
  {
    name: 'Skyland BD',
    priority: 6,
    hostKeywords: ['skyland.com.bd'],
    buildSearchUrl: (q) => `https://www.skyland.com.bd/index.php?route=product/search&search=${encodeURIComponent(q)}`,
    parseHtml: ($, searchUrl, query, checkedAt) =>
      extractCardsWithSelectors(
        $,
        'Skyland BD',
        searchUrl,
        ['.product-layout', '.product-thumb'],
        ['.name a', 'h4 a'],
        ['.price-new', '.price'],
        query,
        checkedAt
      ),
  },
];

async function querySingleRetailer(
  target: RetailerTarget,
  query: string
): Promise<{ items: OnlinePriceSuggestionItem[]; status: RetailerLookupStatus }> {
  const checkedAt = new Date().toISOString();
  const searchUrl = target.buildSearchUrl(query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    const resp = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const html = await resp.text();

    if (isAntiBotResponse(resp.status, resp.headers, html)) {
      return {
        items: [],
        status: {
          retailer: target.name,
          priority: target.priority,
          status: 'blocked',
          resultCount: 0,
          searchUrl,
          checkedAt,
          message: `Automated retrieval blocked by ${target.name} (HTTP ${resp.status}). Use direct search link or manual price.`,
        },
      };
    }

    if (!resp.ok) {
      return {
        items: [],
        status: {
          retailer: target.name,
          priority: target.priority,
          status: 'unavailable',
          resultCount: 0,
          searchUrl,
          checkedAt,
          message: `${target.name} returned HTTP ${resp.status}.`,
        },
      };
    }

    const $ = cheerio.load(html);
    const items = target.parseHtml($, searchUrl, query, checkedAt);

    if (items.length === 0) {
      return {
        items: [],
        status: {
          retailer: target.name,
          priority: target.priority,
          status: 'no_match',
          resultCount: 0,
          searchUrl,
          checkedAt,
          message: `No accessible product price matched "${query}" on ${target.name}.`,
        },
      };
    }

    return {
      items,
      status: {
        retailer: target.name,
        priority: target.priority,
        status: 'ok',
        resultCount: items.length,
        searchUrl,
        checkedAt,
        message: `Retrieved ${items.length} price listing(s).`,
      },
    };
  } catch (err: any) {
    return {
      items: [],
      status: {
        retailer: target.name,
        priority: target.priority,
        status: 'unavailable',
        resultCount: 0,
        searchUrl,
        checkedAt,
        message:
          err?.name === 'AbortError'
            ? `${target.name} lookup timed out.`
            : `${target.name} is currently unreachable (${err?.message || 'network error'}).`,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

async function querySerpApiRetailersFallback(
  query: string,
  serpapiApiKey: string
): Promise<OnlinePriceSuggestionItem[]> {
  const checkedAt = new Date().toISOString();
  const siteFilter =
    '(site:startech.com.bd OR site:ryans.com OR site:smartbd.com OR site:computersourcebd.com OR site:techlandbd.com OR site:skyland.com.bd)';
  const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(
    `${query} price bd ${siteFilter}`
  )}&gl=bd&hl=en&num=10&api_key=${encodeURIComponent(serpapiApiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const organic = Array.isArray(data?.organic_results) ? data.organic_results : [];
    const found: OnlinePriceSuggestionItem[] = [];

    for (const r of organic) {
      const link = String(r.link || '');
      const title = String(r.title || '').trim();
      const snippet = String(r.snippet || '');
      const richPrice =
        r.rich_snippet?.top?.detected_extensions?.price ||
        r.rich_snippet?.bottom?.detected_extensions?.price;

      const retailerTarget = BD_RETAILERS.find((t) =>
        t.hostKeywords.some((k) => link.toLowerCase().includes(k))
      );
      if (!retailerTarget) continue;

      let price: number | null = null;
      if (typeof richPrice === 'number' && richPrice >= 200) {
        price = Math.round(richPrice);
      } else {
        price = parseLowestReasonableBdtPrice(`${title} ${snippet}`);
      }
      if (!price || relevanceScore(title, query) < 0.35) continue;

      found.push({
        retailer: retailerTarget.name,
        productName: title.replace(/\s*[-|]\s*(Star Tech|Ryans|TechLand|Smart Technologies).*$/i, '').trim(),
        brand: detectBrandFromTitle(title),
        model: title.slice(0, 64),
        price,
        url: link,
        availability: snippet.toLowerCase().includes('out of stock') ? 'Out of Stock' : 'Check Retailer',
        conditionTag: detectListingCondition(`${title} ${snippet} ${link}`, true),
        checkedAt,
        sourceMethod: 'search_index',
      });
    }
    return found;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function registerQuotationRoutes(app: Express) {
  // 1. Register / cache quotation snapshot so public PDF link works instantly
  app.post('/api/quotations/register', (req: Request, res: Response) => {
    const rawQuotation = req.body?.quotation as QuotationPdfSnapshot | undefined;
    if (!rawQuotation || typeof rawQuotation !== 'object' || !rawQuotation.id || !rawQuotation.publicPdfToken) {
      res.status(400).json({ ok: false, error: 'Missing quotation id or publicPdfToken.' });
      return;
    }

    const safeId = sanitizeQuotationId(rawQuotation.id);
    const safeToken = sanitizeToken(rawQuotation.publicPdfToken);
    if (!safeId || safeToken.length < 8) {
      res.status(400).json({ ok: false, error: 'Invalid quotation identifier or token.' });
      return;
    }

    const normalized: QuotationPdfSnapshot = {
      ...rawQuotation,
      id: safeId,
      publicPdfToken: safeToken,
    };

    writeQuotationCache(normalized);
    res.json({
      ok: true,
      quotationId: safeId,
      pdfPath: `/quotation-pdf/${encodeURIComponent(safeId)}/${encodeURIComponent(safeToken)}.pdf`,
    });
  });

  // 2. Public / Admin Quotation PDF endpoint
  app.get('/quotation-pdf/:quotationId/:token', async (req: Request, res: Response) => {
    const safeId = sanitizeQuotationId(req.params.quotationId);
    const safeToken = sanitizeToken(req.params.token);
    const asAttachment = req.query.download === '1' || req.query.download === 'true';

    if (!safeId || safeToken.length < 8) {
      res.status(404).send('Quotation PDF link is invalid or incomplete.');
      return;
    }

    const [firestoreDoc, cachedDoc] = await Promise.all([
      fetchQuotationFromFirestore(safeId),
      Promise.resolve(readLocalQuotationCache(safeId)),
    ]);

    let matched: QuotationPdfSnapshot | null = null;
    if (firestoreDoc && tokensMatch(firestoreDoc.publicPdfToken, safeToken)) {
      matched = firestoreDoc;
      writeQuotationCache(firestoreDoc);
    } else if (cachedDoc && tokensMatch(cachedDoc.publicPdfToken, safeToken)) {
      matched = cachedDoc;
    }

    if (!matched) {
      res
        .status(404)
        .send('Quotation PDF not found or link expired. Please regenerate the quotation PDF from JHF Admin Panel.');
      return;
    }

    try {
      streamQuotationPdf(matched, res, asAttachment);
    } catch (err) {
      console.error('Failed to stream quotation PDF:', err);
      if (!res.headersSent) {
        res.status(500).send('Unable to generate quotation PDF right now.');
      }
    }
  });

  // 3. Real Online Price Suggestion Lookup across Bangladeshi Retailers
  app.post('/api/quotations/price-suggestions', async (req: Request, res: Response) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!rawQuery || rawQuery.length < 2) {
      res.status(400).json({ ok: false, error: 'Please enter a component or laptop model name to search.' });
      return;
    }
    if (rawQuery.length > 140) {
      res.status(400).json({ ok: false, error: 'Search query is too long (max 140 characters).' });
      return;
    }

    const checkedAt = new Date().toISOString();
    const retailerLookups = await Promise.all(
      BD_RETAILERS.map((target) => querySingleRetailer(target, rawQuery))
    );

    const directItems = retailerLookups.flatMap((r) => r.items);
    const retailerStatuses = retailerLookups.map((r) => r.status);

    // Optional SerpAPI Search Index enrichment when direct retailer pages are blocked or return few matches
    const env = getValidatedServerEnv();
    let indexedItems: OnlinePriceSuggestionItem[] = [];
    if (env.serpapiApiKey && directItems.length < 3) {
      indexedItems = await querySerpApiRetailersFallback(rawQuery, env.serpapiApiKey);
    }

    // Merge without duplicates (keep direct retailer hits prioritized)
    const combined: OnlinePriceSuggestionItem[] = [...directItems];
    for (const idxItem of indexedItems) {
      if (!combined.some((c) => c.retailer === idxItem.retailer && c.price === idxItem.price)) {
        combined.push(idxItem);
        const st = retailerStatuses.find((s) => s.retailer === idxItem.retailer);
        if (st && st.status !== 'ok') {
          st.status = 'ok';
          st.resultCount += 1;
          st.message = `Retrieved ${st.resultCount} listing(s) via search index.`;
        }
      }
    }

    // Sort by retailer priority, then price ascending
    const priorityMap = new Map(BD_RETAILERS.map((r) => [r.name, r.priority]));
    combined.sort((a, b) => {
      const pa = priorityMap.get(a.retailer) ?? 99;
      const pb = priorityMap.get(b.retailer) ?? 99;
      if (pa !== pb) return pa - pb;
      return a.price - b.price;
    });

    const validPrices = combined.map((c) => c.price).filter((p) => Number.isFinite(p) && p > 0);
    const lowestPrice = validPrices.length > 0 ? Math.min(...validPrices) : null;
    const highestPrice = validPrices.length > 0 ? Math.max(...validPrices) : null;
    const averagePrice =
      validPrices.length > 0
        ? Math.round(validPrices.reduce((s, p) => s + p, 0) / validPrices.length)
        : null;

    res.json({
      ok: true,
      query: rawQuery,
      checkedAt,
      suggestions: combined,
      summary: {
        lowestPrice,
        highestPrice,
        averagePrice,
        count: combined.length,
      },
      retailerStatuses,
    });
  });
}
