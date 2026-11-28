import React, { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  Printer,
  Download,
  Eye,
  Edit3,
  Check,
  X,
  Copy,
  CheckCheck,
  FileText,
  Plus,
  Trash2,
  Save,
  AlertCircle,
} from 'lucide-react';
import { Order, OrderItem } from '../types';
import { useAdminStore } from '../adminStore';
import { usePortalPrint } from '../../utils/printPortal';

export function numberToWordsBDT(num: number): string {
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
  return (words ? words : 'Zero') + ' Taka Only';
}

export interface InvoiceItem {
  id?: string;
  productId?: string;
  sku?: string;
  purchaseCost?: number;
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

export interface InvoiceData {
  id: string;
  invoiceNo: string;
  publicPdfToken: string;
  date: string;
  salesBy: string;
  customerName: string;
  companyName?: string;
  customerPhone: string;
  customerAddress: string;
  paymentStatus?: string;
  sourceQuotationNumber?: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  inWords: string;
  warrantyPolicyLabel: string;
  fullLaptopWarranty: string;
  serviceWarranty: string;
  softwareAuthor: string;
}

interface SalesInvoiceModalProps {
  order?: Order | null;
  onClose: () => void;
}

const PC_ITEM_REGEX =
  /\b(desktop|tower|micro\s*tower|mini\s*tower|sff|prodesk|elitedesk|optiplex|thinkcentre|thinkstation|precision|280\s*g\d*|3020|3040|3050|3060|3070|3080|3090|400\s*g\d*|600\s*g\d*|800\s*g\d*|motherboard|casing|power\s*supply|psu|ryzen\s*\d|desktop\s*hdd|brand\s*pc|custom\s*pc|cpu)\b|\[(processor|motherboard|ram|ssd|hdd|gpu|graphics|casing|psu|power supply|cpu cooler|monitor|ups)\]/i;

const LAPTOP_ITEM_REGEX =
  /\b(laptop|thinkpad|latitude|elitebook|probook|zbook|pavilion|envy|spectre|macbook|ideapad|yogabook|zenbook|vivobook|inspiron|vostro|xps|chromebook|notebook)\b/i;

function detectWarrantyPolicyLabel(items: InvoiceItem[], explicitLabel?: string): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  const combined = items
    .map((it) => `${it.name || ''} ${it.sku || ''} ${it.model || ''} ${it.specs || ''}`)
    .join(' ');
  const hasPc = PC_ITEM_REGEX.test(combined);
  const hasLaptop = LAPTOP_ITEM_REGEX.test(combined);
  if (hasPc && !hasLaptop) return 'Full CPU & Spare Parts';
  if (hasPc && hasLaptop) return 'Full Device & Spare Parts';
  return 'Full Laptop & Spare Parts';
}

function extractLegacySpecsAndMeta(
  rawSpecs?: string,
  explicitWarranty?: string,
  explicitSerial?: string
): {
  specs: string;
  warranty: string;
  serialNo: string;
} {
  let warranty = (explicitWarranty || '').trim();
  let serialNo = (explicitSerial || '').trim();
  let specs = (rawSpecs || '').trim();

  if (!warranty && specs) {
    const match = specs.match(/(?:^|\|\s*)Warranty:\s*([^|]+)/i);
    if (match && match[1]) {
      warranty = match[1].trim();
      specs = specs.replace(/(?:^|\|\s*)Warranty:\s*[^|]+/i, '').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim();
    }
  }

  if ((!serialNo || serialNo === 'Not Collect Yet') && specs) {
    const snMatch = specs.match(/(?:^|\|\s*)(?:S\/N|Serial(?:\s*No\.?)?)\s*:\s*([^|]+)$/i);
    if (snMatch && snMatch[1]) {
      serialNo = snMatch[1].trim();
      specs = specs
        .replace(/(?:^|\|\s*)(?:S\/N|Serial(?:\s*No\.?)?)\s*:\s*[^|]+$/i, '')
        .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
        .trim();
    }
  }

  return { specs, warranty, serialNo: serialNo || 'Not Collect Yet' };
}

function formatSerialLines(serial?: string): string {
  const clean = (serial || '').trim();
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

function createStableToken(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9]/g, '').slice(-12);
  return cleaned ? `invtok_${cleaned}` : `invtok_${Date.now().toString(36)}`;
}

async function registerInvoicePdfOnServer(
  invoice: InvoiceData,
  watermarkOpacity: number
): Promise<{ pdfUrl: string } | null> {
  try {
    const resp = await fetch('/api/invoices/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...invoice,
        watermarkOpacity,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data?.success && data?.pdfUrl) {
      return { pdfUrl: data.pdfUrl };
    }
    return null;
  } catch {
    return null;
  }
}

interface InvoicePaperProps {
  invoice: InvoiceData;
  watermarkOpacity: number;
  id?: string;
}

const InvoicePaper: React.FC<InvoicePaperProps> = ({ invoice, watermarkOpacity, id }) => {
  return (
    <div
      id={id}
      className="relative bg-white text-slate-900 p-6 sm:p-10 mx-auto min-h-[980px] font-sans selection:bg-slate-200 overflow-hidden"
      style={{
        width: '100%',
        maxWidth: '820px',
        color: '#0f172a',
        fontFamily: 'Arial, Helvetica, sans-serif',
      }}
    >
      {/* Centered JHF Logo Watermark Overlay (z-20, non-interactive, always visible over cards & rows) */}
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-20 overflow-hidden"
        aria-hidden="true"
        style={{ opacity: watermarkOpacity, userSelect: 'none' }}
      >
        <img
          src="/jhf-logo.png"
          alt=""
          className="w-[340px] sm:w-[410px] h-auto object-contain"
        />
      </div>

      {/* Main Executive Stationery Layer */}
      <div className="relative z-10 flex flex-col justify-between min-h-[900px]">
        <div>
          {/* HEADER LETTERHEAD */}
          <div className="relative flex flex-col items-center text-center pb-4 border-b-2 border-slate-900">
            <img
              src="/jhf-logo-mark.png"
              alt="JHF Laptop Zone Logo"
              className="sm:absolute sm:left-0 sm:top-0 mb-2 sm:mb-0 w-16 h-12 object-contain mx-auto sm:mx-0"
            />

            <h1 className="text-2xl sm:text-[28px] font-black tracking-tight text-slate-950 uppercase leading-none">
              JHF Laptop Zone
            </h1>
            <p className="text-[11.5px] font-bold text-blue-900 mt-1">
              Best Laptop Buy, Sell &amp; Accessories Importer, Traders &amp; Suppliers
            </p>
            <div className="text-[10.5px] text-slate-700 mt-1.5 space-y-0.5 leading-snug">
              <p>
                <span className="font-semibold text-slate-900">Main Office:</span> Sonali Trade, Shop No: 1001 &amp; 1040, ECS Computer City Centre, Multiplan, New Elephant Road, Dhaka
              </p>
              <p>
                <span className="font-semibold text-slate-900">Branch Office:</span> Baroipara Bazar, Chandra, Gazipur
              </p>
              <p className="font-medium text-slate-900">
                Mobile: 01935-693071, 01731-693071 &nbsp;|&nbsp; Email: jhflaptopzone@gmail.com
              </p>
              <p className="text-slate-600">
                Web: www.jhflaptopzone.com &nbsp;|&nbsp; Facebook: www.facebook.com/jhflaptopzone
              </p>
            </div>
          </div>

          {/* TITLE BANNER */}
          <div className="text-center my-4">
            <div className="inline-block border-y-2 border-slate-900 px-8 py-1">
              <h2 className="text-lg sm:text-xl font-black tracking-[0.18em] uppercase text-slate-950">
                SALES INVOICE
              </h2>
            </div>
            {invoice.sourceQuotationNumber && (
              <p className="text-[10.5px] font-semibold text-slate-600 mt-1">
                Reference Quotation: {invoice.sourceQuotationNumber}
              </p>
            )}
          </div>

          {/* TWO-COLUMN METADATA CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4 text-[11.5px]">
            <div className="rounded-md border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 space-y-1">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-0.5 mb-1">
                Billed To / Customer Details
              </div>
              <div>
                <span className="font-bold text-slate-900">Customer : </span>
                <span className="font-semibold text-slate-900">{invoice.customerName || 'N/A'}</span>
              </div>
              {invoice.companyName && (
                <div>
                  <span className="font-bold text-slate-900">Company : </span>
                  <span className="text-slate-800">{invoice.companyName}</span>
                </div>
              )}
              <div>
                <span className="font-bold text-slate-900">Mobile : </span>
                <span className="font-mono text-slate-800">{invoice.customerPhone || 'N/A'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-900">Address : </span>
                <span className="text-slate-800">{invoice.customerAddress || 'Dhaka, Bangladesh'}</span>
              </div>
            </div>

            <div className="rounded-md border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 space-y-1 sm:text-right">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-0.5 mb-1">
                Invoice Metadata
              </div>
              <div>
                <span className="font-bold text-slate-900">Invoice No : </span>
                <span className="font-mono font-bold text-slate-950">{invoice.invoiceNo}</span>
              </div>
              <div>
                <span className="font-bold text-slate-900">Date : </span>
                <span className="font-mono text-slate-800">{invoice.date}</span>
              </div>
              <div>
                <span className="font-bold text-slate-900">Sales By : </span>
                <span className="text-slate-800">{invoice.salesBy}</span>
              </div>
              {invoice.paymentStatus && (
                <div>
                  <span className="font-bold text-slate-900">Status : </span>
                  <span className="uppercase font-bold text-slate-900">{invoice.paymentStatus}</span>
                </div>
              )}
            </div>
          </div>

          {/* 7-COLUMN ITEM TABLE WITH SEPARATE SERIAL NO & WARRANTY COLUMNS */}
          <div className="my-4">
            <table className="w-full text-left text-[11px] border-collapse border border-slate-800">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="py-2 px-1.5 text-center font-bold border-r border-slate-700 w-[34px]">SL</th>
                  <th className="py-2 px-2.5 font-bold border-r border-slate-700">
                    Model / Product Description
                  </th>
                  <th className="py-2 px-2 font-bold border-r border-slate-700 w-[132px]">
                    Serial No.
                  </th>
                  <th className="py-2 px-2 font-bold border-r border-slate-700 w-[108px]">
                    Warranty
                  </th>
                  <th className="py-2 px-1.5 text-center font-bold border-r border-slate-700 w-[40px]">
                    Qty
                  </th>
                  <th className="py-2 px-2 text-right font-bold border-r border-slate-700 w-[86px]">
                    Unit Price
                  </th>
                  <th className="py-2 px-2 text-right font-bold w-[92px]">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr
                    key={item.id || idx}
                    className={`border-b border-slate-300 ${idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-transparent'}`}
                  >
                    <td className="py-2.5 px-1.5 text-center align-top font-semibold text-slate-700 border-r border-slate-300 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-2.5 align-top border-r border-slate-300">
                      <div className="font-bold text-slate-950 leading-snug">{item.name}</div>
                      {item.specs && (
                        <div className="text-[10px] text-slate-600 leading-snug mt-0.5 whitespace-pre-line">
                          {item.specs}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 align-top border-r border-slate-300 font-mono text-[10px] text-slate-900 whitespace-pre-line break-words leading-snug">
                      {formatSerialLines(item.serialNo)}
                    </td>
                    <td className="py-2.5 px-2 align-top border-r border-slate-300 text-[10.5px] font-semibold text-blue-950 leading-snug">
                      {item.warranty?.trim() ? item.warranty.trim() : 'Standard'}
                    </td>
                    <td className="py-2.5 px-1.5 text-center align-top font-semibold text-slate-900 border-r border-slate-300 tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="py-2.5 px-2 text-right align-top font-mono font-medium text-slate-900 border-r border-slate-300 tabular-nums">
                      {Math.round(item.unitPrice || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right align-top font-mono font-bold text-slate-950 tabular-nums">
                      {Math.round(item.amount || 0).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* TOTALS SUMMARY BAR + IN WORDS */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mt-3">
              <div className="text-[11.5px] text-slate-900 pt-1 flex-1">
                <span className="font-bold">In Words : </span>
                <span className="font-medium text-slate-800">{invoice.inWords}</span>
              </div>

              <div className="w-full sm:w-[250px] shrink-0 border border-slate-800 rounded overflow-hidden text-[12px]">
                {invoice.discount > 0 && (
                  <>
                    <div className="flex justify-between px-3 py-1 bg-white border-b border-slate-300">
                      <span className="font-medium text-slate-700">Sub Total</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {Math.round(invoice.subtotal).toLocaleString()} TK
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1 bg-white border-b border-slate-300 text-emerald-800">
                      <span className="font-medium">Discount</span>
                      <span className="font-mono font-semibold tabular-nums">
                        -{Math.round(invoice.discount).toLocaleString()} TK
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-center px-3 py-1.5 bg-slate-900 text-white font-bold">
                  <span>Total</span>
                  <span className="font-mono text-[13px] tabular-nums">
                    {Math.round(invoice.totalAmount).toLocaleString()} TK
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* WARRANTY POLICY PANEL */}
          <div className="rounded-md border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-900 my-4 leading-relaxed">
            <div className="font-bold uppercase tracking-wide text-slate-950 text-[10.5px] mb-1">
              Warranty Policy
            </div>
            <div className="pl-2 space-y-0.5 text-slate-800">
              <div>
                • {invoice.warrantyPolicyLabel || 'Full Laptop & Spare Parts'} : {invoice.fullLaptopWarranty}
              </div>
              <div>• Service : {invoice.serviceWarranty}</div>
            </div>
          </div>
        </div>

        {/* SIGNATURES & FOOTER */}
        <div className="pt-12">
          <div className="pb-6 flex justify-between items-center text-[11.5px] text-slate-900">
            <div className="text-center">
              <div className="w-44 border-t border-slate-900 mb-1.5 mx-auto"></div>
              <div className="font-semibold">Customer Signature</div>
            </div>

            <div className="text-center">
              <div className="w-44 border-t border-slate-900 mb-1.5 mx-auto"></div>
              <div className="font-semibold">Authorized Signature</div>
            </div>
          </div>

          <div className="text-center text-[12.5px] font-bold text-blue-950 my-2">
            Thank You For Your Purchase
          </div>

          <div className="text-center text-[10px] text-slate-500 pt-4 border-t border-slate-200 space-y-0.5">
            <div className="italic text-slate-600 font-medium">
              This is a software-generated invoice. No physical signature is required.
            </div>
            <div>{invoice.softwareAuthor}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SalesInvoiceModal: React.FC<SalesInvoiceModalProps> = ({ order, onClose }) => {
  const { updateOrderDetails } = useAdminStore();
  const { portalRoot, isPrinting, triggerPrint } = usePortalPrint();

  const [isEditing, setIsEditing] = useState(false);
  const [pdfPreviewMode, setPdfPreviewMode] = useState(false);
  const [pdfRevision, setPdfRevision] = useState(1);
  const [busyAction, setBusyAction] = useState<'preview' | 'download' | 'save' | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.12);

  const initialBuild = useMemo<InvoiceData>(() => {
    const rawItems = Array.isArray(order?.items) ? order.items : [];
    const mappedItems: InvoiceItem[] =
      rawItems.length > 0
        ? rawItems.map((it, idx) => {
            const parsed = extractLegacySpecsAndMeta(it.specs, it.warranty, it.serialNo);
            const qty = Math.max(1, Number(it.quantity || 1));
            const price = Number(it.unitPrice || 0);
            return {
              id: String(idx + 1),
              productId: it.productId,
              sku: it.sku || '',
              purchaseCost: it.purchaseCost,
              name: it.productName || 'Product',
              brand: it.brand || '',
              model: it.model || '',
              specs: parsed.specs,
              serialNo: parsed.serialNo,
              warranty: parsed.warranty || (order?.fullLaptopWarranty && !/^1\s*month$/i.test(order.fullLaptopWarranty.trim()) ? order.fullLaptopWarranty : '1 Month Replace'),
              quantity: qty,
              unitPrice: price,
              amount: Number(it.totalPrice ?? qty * price),
            };
          })
        : [
            {
              id: '1',
              name: 'ThinkPad L14 Gen 2',
              specs: 'i5 11th Gen, 8GB RAM, 256GB SSD',
              serialNo: 'Not Collect Yet',
              warranty: '1 Month Replace Warranty',
              quantity: 1,
              unitPrice: 40000,
              amount: 40000,
            },
          ];

    const computedSubtotal = mappedItems.reduce((s, it) => s + (it.amount || 0), 0);
    const discount = Math.max(0, Number(order?.discount || 0));
    const totalAmount =
      order && typeof order.totalAmount === 'number'
        ? Math.max(0, order.totalAmount)
        : Math.max(0, computedSubtotal - discount);
    const docId =
      order?.id ||
      `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    return {
      id: docId,
      invoiceNo:
        order?.orderNumber ||
        `JHF${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${Math.floor(
          100000 + Math.random() * 899999
        )}`,
      publicPdfToken: order?.publicPdfToken || createStableToken(docId),
      date: order?.createdAt ? order.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
      salesBy: order?.salesBy || 'Jahid Hasan',
      customerName: order?.customerName || 'Walk-in Customer',
      companyName: order?.companyName || '',
      customerPhone: order?.customerPhone || '',
      customerAddress: order?.deliveryAddress || 'Dhaka, Bangladesh',
      paymentStatus: order?.paymentStatus,
      sourceQuotationNumber: order?.sourceQuotationNumber,
      items: mappedItems,
      subtotal: computedSubtotal,
      discount,
      totalAmount,
      inWords: numberToWordsBDT(totalAmount),
      warrantyPolicyLabel: detectWarrantyPolicyLabel(mappedItems, order?.warrantyPolicyLabel),
      fullLaptopWarranty:
        order?.fullLaptopWarranty && !/^1\s*month$/i.test(order.fullLaptopWarranty.trim())
          ? order.fullLaptopWarranty
          : '1 Month Replace',
      serviceWarranty: order?.serviceWarranty || '5 Years',
      softwareAuthor: 'Software Developed By Jahid Hasan | JHF Laptop Zone',
    };
  }, [order]);

  const [invoice, setInvoice] = useState<InvoiceData>(initialBuild);

  useEffect(() => {
    setInvoice(initialBuild);
  }, [initialBuild]);

  // Pre-register invoice snapshot on server so Download PDF & Preview PDF are instant
  useEffect(() => {
    registerInvoicePdfOnServer(invoice, watermarkOpacity).catch(() => {});
  }, [invoice, watermarkOpacity]);

  const recalcInvoiceTotals = (items: InvoiceItem[], discountVal: number) => {
    const subtotal = items.reduce((sum, it) => sum + (it.amount || 0), 0);
    const cleanDiscount = Math.max(0, Number(discountVal || 0));
    const total = Math.max(0, subtotal - cleanDiscount);
    return { subtotal, discount: cleanDiscount, totalAmount: total, inWords: numberToWordsBDT(total) };
  };

  const handleItemChange = (index: number, field: keyof InvoiceItem, value: any) => {
    const updated = [...invoice.items];
    const target = { ...updated[index], [field]: value };
    if (field === 'quantity' || field === 'unitPrice') {
      const q = Math.max(1, Number(field === 'quantity' ? value : target.quantity) || 1);
      const p = Math.max(0, Number(field === 'unitPrice' ? value : target.unitPrice) || 0);
      target.quantity = q;
      target.unitPrice = p;
      target.amount = q * p;
    }
    updated[index] = target;
    const totals = recalcInvoiceTotals(updated, invoice.discount);
    setInvoice((prev) => ({ ...prev, items: updated, ...totals }));
  };

  const handleDiscountChange = (val: string) => {
    const cleanDiscount = Math.max(0, Number(val) || 0);
    const totals = recalcInvoiceTotals(invoice.items, cleanDiscount);
    setInvoice((prev) => ({ ...prev, ...totals }));
  };

  const handleAddItem = () => {
    const newItem: InvoiceItem = {
      id: `item_${Date.now()}`,
      name: 'Dell Latitude 7400',
      specs: 'i7 8th Gen, 16GB RAM, 512GB SSD',
      serialNo: 'Not Collect Yet',
      warranty: '1 Month Replace Warranty',
      quantity: 1,
      unitPrice: 35000,
      amount: 35000,
    };
    const updated = [...invoice.items, newItem];
    const totals = recalcInvoiceTotals(updated, invoice.discount);
    setInvoice((prev) => ({ ...prev, items: updated, ...totals }));
  };

  const handleRemoveItem = (index: number) => {
    if (invoice.items.length <= 1) return;
    const updated = invoice.items.filter((_, i) => i !== index);
    const totals = recalcInvoiceTotals(updated, invoice.discount);
    setInvoice((prev) => ({ ...prev, items: updated, ...totals }));
  };

  const persistChangesToOrder = async (closeEditor = false) => {
    setErrorNotice(null);
    if (order?.id && typeof updateOrderDetails === 'function') {
      setBusyAction('save');
      const mappedOrderItems: OrderItem[] = invoice.items.map((it) => ({
        productId: it.productId || 'custom',
        productName: it.name,
        sku: it.sku || it.model || 'INV-ITEM',
        brand: it.brand || undefined,
        model: it.model || undefined,
        specs: it.specs || '',
        serialNo: it.serialNo || 'Not Collect Yet',
        warranty: it.warranty || '',
        quantity: it.quantity || 1,
        unitPrice: it.unitPrice || 0,
        purchaseCost: Number(it.purchaseCost ?? Math.round((it.unitPrice || 0) * 0.85)),
        totalPrice: it.amount || 0,
      }));
      updateOrderDetails(order.id, {
        orderNumber: invoice.invoiceNo,
        customerName: invoice.customerName,
        companyName: invoice.companyName || undefined,
        customerPhone: invoice.customerPhone,
        deliveryAddress: invoice.customerAddress,
        salesBy: invoice.salesBy,
        items: mappedOrderItems,
        subtotal: invoice.subtotal,
        discount: invoice.discount,
        totalAmount: invoice.totalAmount,
        warrantyPolicyLabel: invoice.warrantyPolicyLabel,
        fullLaptopWarranty: invoice.fullLaptopWarranty,
        serviceWarranty: invoice.serviceWarranty,
        publicPdfToken: invoice.publicPdfToken,
      });
      await registerInvoicePdfOnServer(invoice, watermarkOpacity);
      setPdfRevision((r) => r + 1);
      setBusyAction(null);
      setSavedNotice('Invoice changes saved to Order & PDF updated.');
      setTimeout(() => setSavedNotice(null), 3000);
    } else {
      await registerInvoicePdfOnServer(invoice, watermarkOpacity);
      setPdfRevision((r) => r + 1);
    }
    if (closeEditor) {
      setIsEditing(false);
    }
  };

  const handleToggleEdit = () => {
    if (isEditing) {
      persistChangesToOrder(true);
    } else {
      setIsEditing(true);
      setPdfPreviewMode(false);
    }
  };

  const handleTogglePdfPreview = async () => {
    setErrorNotice(null);
    if (!pdfPreviewMode) {
      setBusyAction('preview');
      const reg = await registerInvoicePdfOnServer(invoice, watermarkOpacity);
      setBusyAction(null);
      if (!reg) {
        setErrorNotice('Could not reach the PDF generator server. Please try again.');
        return;
      }
      setPdfRevision((r) => r + 1);
    }
    setPdfPreviewMode((p) => !p);
  };

  const handleDownloadPdf = async () => {
    setErrorNotice(null);
    setBusyAction('download');
    const reg = await registerInvoicePdfOnServer(invoice, watermarkOpacity);
    setBusyAction(null);
    if (!reg) {
      setErrorNotice('Could not generate PDF from server. Use Print or check server connection.');
      return;
    }
    const downloadUrl = `${reg.pdfUrl}?download=1`;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${invoice.invoiceNo || invoice.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyText = () => {
    const textReceipt = `*JHF LAPTOP ZONE - SALES INVOICE*
Invoice No: ${invoice.invoiceNo}
Date: ${invoice.date}
Sales By: ${invoice.salesBy}

Customer: ${invoice.customerName}${invoice.companyName ? ` (${invoice.companyName})` : ''}
Mobile: ${invoice.customerPhone}
Address: ${invoice.customerAddress}

ITEMS:
${invoice.items
  .map(
    (it, idx) =>
      `${idx + 1}. ${it.name}${it.specs ? ` (${it.specs})` : ''} | S/N: ${it.serialNo || 'Not Collected Yet'} | Warranty: ${it.warranty || 'Standard'} | Qty: ${it.quantity} | Total: ৳${Math.round(it.amount).toLocaleString()}`
  )
  .join('\n')}
${invoice.discount > 0 ? `\nSubtotal: ৳${Math.round(invoice.subtotal).toLocaleString()}\nDiscount: -৳${Math.round(invoice.discount).toLocaleString()}` : ''}
TOTAL: ৳${Math.round(invoice.totalAmount).toLocaleString()}
In Words: ${invoice.inWords}
Warranty Policy: ${invoice.warrantyPolicyLabel || 'Full Laptop & Spare Parts'}: ${invoice.fullLaptopWarranty} | Service: ${invoice.serviceWarranty}

Main Office: Sonali Trade, Shop No: 1001 & 1040, ECS Computer City Centre, Multiplan, Dhaka.
Mobile: 01935-693071, 01731-693071
Web: www.jhflaptopzone.com`;

    navigator.clipboard.writeText(textReceipt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const inlinePdfSrc = `/invoice-pdf/${encodeURIComponent(invoice.id)}/${encodeURIComponent(
    invoice.publicPdfToken
  )}.pdf?v=${pdfRevision}`;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-2 sm:p-5 print:hidden">
        <div className="w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          {/* Modal Top Control Bar */}
          <div className="bg-slate-950 px-4 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-white font-mono truncate">
                SALES INVOICE — {invoice.invoiceNo}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleToggleEdit}
                disabled={busyAction === 'save'}
                className={`text-xs px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                  isEditing
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {isEditing ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                <span>{isEditing ? 'Done Editing' : 'Edit Details'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyText}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
              >
                {copied ? <CheckCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Text'}</span>
              </button>

              <button
                type="button"
                onClick={handleTogglePdfPreview}
                disabled={busyAction === 'preview'}
                className={`text-xs px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                  pdfPreviewMode
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{pdfPreviewMode ? 'Document View' : busyAction === 'preview' ? 'Loading...' : 'PDF Preview'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={busyAction === 'download'}
                className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 shadow transition whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{busyAction === 'download' ? 'Generating...' : 'Download PDF'}</span>
              </button>

              <button
                type="button"
                onClick={triggerPrint}
                className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 shadow transition whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition ml-0.5"
                aria-label="Close invoice modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Notification Banners */}
          {savedNotice && (
            <div className="bg-emerald-950/90 border-b border-emerald-500/30 px-4 py-2 text-xs text-emerald-300 font-semibold flex items-center justify-between">
              <span>{savedNotice}</span>
              <button onClick={() => setSavedNotice(null)} className="text-emerald-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {errorNotice && (
            <div className="bg-rose-950/90 border-b border-rose-500/30 px-4 py-2 text-xs text-rose-300 font-semibold flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {errorNotice}
              </span>
              <button onClick={() => setErrorNotice(null)} className="text-rose-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Edit Details Panel */}
          {isEditing && (
            <div className="bg-slate-800/85 border-b border-slate-700 p-4 text-xs font-sans space-y-4">
              <datalist id="jhf-warranty-presets">
                <option value="1 Month Replace Warranty" />
                <option value="3 Months Parts Warranty" />
                <option value="6 Months Parts Warranty" />
                <option value="1 Year Official Brand Warranty" />
                <option value="2 Years Official Brand Warranty" />
                <option value="3 Years Official Brand Warranty" />
                <option value="5 Years Service Warranty" />
                <option value="No Warranty" />
              </datalist>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-amber-400 font-bold text-xs uppercase tracking-wider">
                    Edit Invoice Metadata, Serial Numbers &amp; Per-Item Warranties
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Separate Serial No. &amp; Warranty columns update live below and persist to the Order record.
                  </p>
                </div>
                {order?.id && (
                  <button
                    type="button"
                    onClick={() => persistChangesToOrder(false)}
                    disabled={busyAction === 'save'}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 shadow transition whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{busyAction === 'save' ? 'Saving...' : 'Save to Order'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={invoice.customerName}
                    onChange={(e) => setInvoice({ ...invoice, customerName: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Company (Optional)</label>
                  <input
                    type="text"
                    value={invoice.companyName || ''}
                    onChange={(e) => setInvoice({ ...invoice, companyName: e.target.value })}
                    placeholder="Corporate / Organization"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Mobile Number</label>
                  <input
                    type="text"
                    value={invoice.customerPhone}
                    onChange={(e) => setInvoice({ ...invoice, customerPhone: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Address</label>
                  <input
                    type="text"
                    value={invoice.customerAddress}
                    onChange={(e) => setInvoice({ ...invoice, customerAddress: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={invoice.invoiceNo}
                    onChange={(e) => setInvoice({ ...invoice, invoiceNo: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Invoice Date</label>
                  <input
                    type="date"
                    value={invoice.date}
                    onChange={(e) => setInvoice({ ...invoice, date: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Sales By (Staff Name)</label>
                  <input
                    type="text"
                    value={invoice.salesBy}
                    onChange={(e) => setInvoice({ ...invoice, salesBy: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Discount (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={invoice.discount}
                    onChange={(e) => handleDiscountChange(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Warranty Policy Title</label>
                  <input
                    type="text"
                    list="jhf-warranty-subject-presets"
                    value={invoice.warrantyPolicyLabel}
                    onChange={(e) => setInvoice({ ...invoice, warrantyPolicyLabel: e.target.value })}
                    placeholder="Full CPU & Spare Parts"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                  <datalist id="jhf-warranty-subject-presets">
                    <option value="Full CPU & Spare Parts" />
                    <option value="Full Laptop & Spare Parts" />
                    <option value="Full PC & Spare Parts" />
                    <option value="Full Device & Spare Parts" />
                  </datalist>
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Parts / Device Warranty Duration</label>
                  <input
                    type="text"
                    value={invoice.fullLaptopWarranty}
                    onChange={(e) => setInvoice({ ...invoice, fullLaptopWarranty: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Service Warranty Policy</label>
                  <input
                    type="text"
                    value={invoice.serviceWarranty}
                    onChange={(e) => setInvoice({ ...invoice, serviceWarranty: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">
                    Watermark Opacity: {Math.round(watermarkOpacity * 100)}%
                  </label>
                  <input
                    type="range"
                    min="0.04"
                    max="0.30"
                    step="0.01"
                    value={watermarkOpacity}
                    onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                    className="w-full accent-blue-500 cursor-pointer mt-1.5"
                  />
                </div>
              </div>

              {/* Per-Item Editing with Dedicated Serial & Warranty Inputs */}
              <div className="pt-3 border-t border-slate-700/60">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-200">
                    Invoice Line Items (Model, Specs, Serial No., Warranty, Qty, Price)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="text-[11px] bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {invoice.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="bg-slate-900/75 p-3 rounded-xl border border-slate-700/60 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start"
                    >
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          #{idx + 1} Model / Product Name
                        </label>
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                          placeholder="Model / Product Name"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[10px] text-slate-400 mb-0.5">Specifications</label>
                        <input
                          type="text"
                          value={item.specs || ''}
                          onChange={(e) => handleItemChange(idx, 'specs', e.target.value)}
                          placeholder="CPU, RAM, SSD, Display..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          Serial No. (Separate line per unit)
                        </label>
                        <textarea
                          rows={2}
                          value={item.serialNo || ''}
                          onChange={(e) => handleItemChange(idx, 'serialNo', e.target.value)}
                          placeholder="S/N 1&#10;S/N 2"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white text-xs font-mono resize-y"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-blue-300 font-semibold mb-0.5">
                          Warranty
                        </label>
                        <input
                          type="text"
                          list="jhf-warranty-presets"
                          value={item.warranty || ''}
                          onChange={(e) => handleItemChange(idx, 'warranty', e.target.value)}
                          placeholder="e.g. 1 Year Warranty"
                          className="w-full bg-slate-950 border border-blue-700/60 rounded-lg px-2 py-1.5 text-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2 flex items-end gap-1.5">
                        <div className="w-14">
                          <label className="block text-[10px] text-slate-400 mb-0.5">Qty</label>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs font-mono"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="block text-[10px] text-slate-400 mb-0.5">Unit Price</label>
                          <input
                            type="number"
                            min="0"
                            value={item.unitPrice}
                            onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs font-mono"
                          />
                        </div>
                        {invoice.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="text-rose-400 hover:text-rose-300 p-1.5 rounded hover:bg-rose-500/10"
                            title="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Document View OR Live PDF Preview Frame */}
          {pdfPreviewMode ? (
            <div className="bg-slate-950 p-3 sm:p-5">
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-inner">
                <iframe
                  title={`Sales Invoice PDF - ${invoice.invoiceNo}`}
                  src={inlinePdfSrc}
                  className="w-full h-[78vh] bg-white"
                />
              </div>
            </div>
          ) : (
            <div className="bg-slate-800/40 p-2 sm:p-6">
              <div className="shadow-xl rounded-sm overflow-hidden">
                <InvoicePaper
                  id="sales-invoice-printable"
                  invoice={invoice}
                  watermarkOpacity={watermarkOpacity}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Portal node mounted directly under document.body for blank-free A4 browser printing */}
      {isPrinting &&
        portalRoot &&
        ReactDOM.createPortal(
          <InvoicePaper invoice={invoice} watermarkOpacity={watermarkOpacity} />,
          portalRoot
        )}
    </>
  );
};
