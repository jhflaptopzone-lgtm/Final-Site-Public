import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Search,
  FileText,
  Download,
  Printer,
  ArrowLeft,
  Phone,
  User,
  Hash,
  ExternalLink,
  AlertCircle,
  Loader2,
  Calendar,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useCustomer } from '../context/CustomerContext';
import { useTranslation } from '../context/LanguageContext';
import { useAdminStore } from '../admin/adminStore';

export interface PublicInvoiceItem {
  name: string;
  specs?: string;
  serialNo?: string;
  warranty?: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface PublicInvoiceRecord {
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
  items: PublicInvoiceItem[];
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

function numberToWordsBDT(num: number): string {
  const nVal = Math.round(Number(num) || 0);
  if (nVal <= 0) return 'Zero Taka Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return a[n] + ' ';
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '') + ' ';
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred ' + (n % 100 !== 0 ? inWords(n % 100) : '');
    if (n < 100000) return inWords(Math.floor(n / 1000)) + 'Thousand ' + (n % 1000 !== 0 ? inWords(n % 1000) : '');
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + 'Lakh ' + (n % 100000 !== 0 ? inWords(n % 100000) : '');
    return inWords(Math.floor(n / 10000000)) + 'Crore ' + (n % 10000000 !== 0 ? inWords(n % 10000000) : '');
  };

  return `${inWords(nVal).replace(/\s+/g, ' ').trim()} Taka Only`;
}

function formatSerialLines(serialRaw?: string): string[] {
  const trimmed = String(serialRaw || '').trim();
  if (!trimmed || /^(n\/a|na|not collect yet|not applicable|none|-)$/i.test(trimmed)) {
    return trimmed ? [trimmed] : ['N/A'];
  }
  const parts = trimmed
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [trimmed];
  return parts.map((part) => (/^s\/?n\s*:/i.test(part) ? part : `S/N: ${part}`));
}

function formatInvoiceDate(dateRaw?: string): string {
  if (!dateRaw) return 'N/A';
  const dt = new Date(dateRaw);
  if (isNaN(dt.getTime())) return dateRaw.slice(0, 10);
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Dhaka',
    }).format(dt);
  } catch {
    return dateRaw.slice(0, 10);
  }
}

const PublicInvoicePaper: React.FC<{ invoice: PublicInvoiceRecord; id?: string }> = ({ invoice, id }) => {
  return (
    <div
      id={id}
      className="relative bg-white text-slate-900 p-6 sm:p-10 mx-auto min-h-[860px] font-sans overflow-hidden rounded-xl border border-slate-200 shadow-sm"
      style={{
        width: '100%',
        maxWidth: '820px',
        color: '#0f172a',
        fontFamily: 'Arial, Helvetica, sans-serif',
      }}
    >
      {/* Centered Straight Horizontal JHF Logo Watermark Overlay */}
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-20 overflow-hidden"
        aria-hidden="true"
        style={{ opacity: 0.12, userSelect: 'none' }}
      >
        <img
          src="/jhf-logo.png"
          alt=""
          className="w-[320px] sm:w-[400px] h-auto object-contain"
        />
      </div>

      <div className="relative z-10 flex flex-col justify-between min-h-[780px]">
        <div>
          {/* Executive Header */}
          <div className="relative flex flex-col items-center text-center pb-4 border-b-2 border-slate-900">
            <img
              src="/jhf-logo-mark.png"
              alt="JHF Laptop Zone Logo"
              className="sm:absolute sm:left-0 sm:top-0 mb-2 sm:mb-0 w-16 h-12 object-contain mx-auto sm:mx-0"
            />
            <h1 className="text-2xl sm:text-[26px] font-black tracking-tight text-slate-950 uppercase leading-none">
              JHF Laptop Zone
            </h1>
            <p className="text-[11px] font-semibold text-slate-600 mt-1">
              Best Laptop Buy, Sell &amp; Accessories Importer, Traders &amp; Suppliers
            </p>
            <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-600 leading-snug">
              <p>Branch Office : Baroipara Bazar, Chandra, Gazipur</p>
              <p>Main Office : Sonali Trade, Shop No : 1001 &amp; 1040, ECS Computer City Centre, Multiplan, New Elephant Road, Dhaka</p>
              <p className="font-semibold text-slate-800">
                Mobile : 01935-693071, 01731-693071 &nbsp;|&nbsp; Email : jhflaptopzone@gmail.com
              </p>
              <p className="text-slate-500">Web : www.jhflaptopzone.com</p>
            </div>
          </div>

          {/* Document Title Banner */}
          <div className="my-4 flex items-center justify-between bg-slate-900 text-white px-4 py-2 rounded-md">
            <span className="text-xs sm:text-sm font-black tracking-[0.18em] uppercase">SALES INVOICE</span>
            <span className="text-[11px] font-mono text-slate-200">
              {invoice.invoiceNo}
            </span>
          </div>

          {/* Customer & Invoice Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11px] mb-5 bg-slate-50/70 border border-slate-200 rounded-lg p-3.5">
            <div className="space-y-1">
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Customer:</span>{' '}
                <strong className="text-slate-950">{invoice.customerName}</strong>
              </div>
              {invoice.companyName && (
                <div>
                  <span className="font-bold text-slate-500 uppercase text-[10px]">Company:</span>{' '}
                  <span className="font-semibold text-slate-800">{invoice.companyName}</span>
                </div>
              )}
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Mobile:</span>{' '}
                <span className="font-semibold text-slate-800">{invoice.customerPhone || 'N/A'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Address:</span>{' '}
                <span className="text-slate-700">{invoice.customerAddress || 'N/A'}</span>
              </div>
            </div>

            <div className="sm:text-right space-y-1">
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Invoice No:</span>{' '}
                <strong className="font-mono text-slate-950">{invoice.invoiceNo}</strong>
              </div>
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Date:</span>{' '}
                <span className="font-semibold text-slate-800">{formatInvoiceDate(invoice.date)}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Sales By:</span>{' '}
                <span className="text-slate-800">{invoice.salesBy || 'Jahid Hasan'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-500 uppercase text-[10px]">Status:</span>{' '}
                <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
                  {invoice.paymentStatus || invoice.paymentType || 'Paid'}
                </span>
              </div>
            </div>
          </div>

          {/* Items Table (transparent backgrounds so centered watermark shines cleanly) */}
          <div className="overflow-x-auto border border-slate-300 rounded-md mb-4">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                  <th className="py-2 px-2 text-center w-9">SL</th>
                  <th className="py-2 px-2.5 text-left">Item &amp; Specification</th>
                  <th className="py-2 px-2 text-left w-36">Serial No.</th>
                  <th className="py-2 px-2 text-center w-12">Qty</th>
                  <th className="py-2 px-2 text-right w-24">Unit Price</th>
                  <th className="py-2 px-2.5 text-right w-24">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.items.map((item, idx) => (
                  <tr key={`${item.name}-${idx}`} className="align-top">
                    <td className="py-2.5 px-2 text-center font-semibold text-slate-600">{idx + 1}</td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-slate-950">{item.name}</div>
                      {item.specs && (
                        <div className="text-[10px] text-slate-600 mt-0.5 leading-snug whitespace-pre-line">
                          {item.specs}
                        </div>
                      )}
                      {item.warranty && (
                        <div className="text-[10px] text-blue-700 font-semibold mt-0.5">
                          Warranty: {item.warranty}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[10px] text-slate-800">
                      {formatSerialLines(item.serialNo).map((sn, i) => (
                        <div key={i}>{sn}</div>
                      ))}
                    </td>
                    <td className="py-2.5 px-2 text-center font-semibold">{item.quantity}</td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {Number(item.unitPrice || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-bold text-slate-950">
                      {Number(item.amount || 0).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & In Words */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-5">
            <div className="text-[11px] text-slate-700">
              <span className="font-bold uppercase text-[10px] text-slate-500">In Words : </span>
              <strong className="text-slate-900">{numberToWordsBDT(invoice.totalAmount)}</strong>
            </div>

            <div className="w-full sm:w-64 border border-slate-300 rounded-md overflow-hidden text-[11px]">
              {invoice.discount > 0 && (
                <>
                  <div className="flex justify-between px-3 py-1.5 border-b border-slate-200">
                    <span className="text-slate-600">Subtotal</span>
                    <span className="font-mono">{Number(invoice.subtotal || 0).toLocaleString()} TK</span>
                  </div>
                  <div className="flex justify-between px-3 py-1.5 border-b border-slate-200 text-rose-700">
                    <span>Discount</span>
                    <span className="font-mono">-{Number(invoice.discount || 0).toLocaleString()} TK</span>
                  </div>
                </>
              )}
              <div className="flex justify-between px-3 py-2 bg-slate-900 text-white font-bold">
                <span>Total Amount</span>
                <span className="font-mono">{Number(invoice.totalAmount || 0).toLocaleString()} TK</span>
              </div>
            </div>
          </div>

          {/* Warranty Policy Box */}
          <div className="border border-slate-300 bg-slate-50/70 rounded-md p-3 mb-4 text-[11px]">
            <div className="font-bold text-slate-900 uppercase text-[10px] tracking-wider mb-1">
              Warranty Policy
            </div>
            <ul className="space-y-0.5 text-slate-700">
              <li>
                • {invoice.warrantyPolicyLabel} : <strong>{invoice.fullWarranty}</strong>
              </li>
              <li>
                • Service : <strong>{invoice.serviceWarranty}</strong>
              </li>
            </ul>
          </div>

          {/* Installments if present */}
          {invoice.installments && invoice.installments.length > 0 && (
            <div className="border border-slate-300 rounded-md overflow-hidden mb-4 text-[10px]">
              <div className="bg-slate-100 px-3 py-1.5 font-bold uppercase text-slate-700 border-b border-slate-300">
                Payment / Installment Schedule
              </div>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 px-3">No</th>
                    <th className="py-1.5 px-3">Due Date</th>
                    <th className="py-1.5 px-3 text-right">Amount</th>
                    <th className="py-1.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.installments.map((inst) => (
                    <tr key={inst.installmentNumber}>
                      <td className="py-1.5 px-3">#{inst.installmentNumber}</td>
                      <td className="py-1.5 px-3">{formatInvoiceDate(inst.dueDate)}</td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        {Number(inst.amount || 0).toLocaleString()} TK
                      </td>
                      <td className="py-1.5 px-3 text-center font-bold">
                        <span className={inst.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'}>
                          {inst.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer & Signatures */}
        <div className="pt-8">
          <div className="grid grid-cols-2 gap-10 mb-5">
            <div className="text-center">
              <div className="border-t border-slate-800 pt-1.5 text-[10px] font-bold text-slate-800">
                Customer Signature
              </div>
            </div>
            <div className="text-center">
              <div className="border-t border-slate-800 pt-1.5 text-[10px] font-bold text-slate-800">
                Authorized Signature
              </div>
            </div>
          </div>

          <div className="text-center space-y-1 border-t border-slate-200 pt-3">
            <p className="text-xs font-extrabold text-blue-900">Thank You For Your Purchase</p>
            <p className="text-[10px] text-slate-600 italic">
              This is a software-generated invoice. No physical signature is required.
            </p>
            <p className="text-[10px] text-slate-500">
              Software Developed By Jahid Hasan | JHF Laptop Zone
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PublicInvoiceLookupModal: React.FC = () => {
  const { isInvoiceModalOpen, setIsInvoiceModalOpen, invoiceQuery, setInvoiceQuery } = useCustomer();
  const { language, formatPrice } = useTranslation();
  const { orders } = useAdminStore();

  const [results, setResults] = useState<PublicInvoiceRecord[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<PublicInvoiceRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('jhf-print-portal-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'jhf-print-portal-root';
      document.body.appendChild(el);
    }
    setPortalTarget(el);
  }, []);

  const texts = {
    en: {
      title: 'Find Your Sales Invoice',
      subtitle: 'Search by Invoice Number, Customer Name, or Phone Number',
      placeholder: 'Enter Invoice No (e.g. JHF-...), Customer Name, or Phone Number...',
      searchBtn: 'Search Invoice',
      hintInvoice: 'Invoice No',
      hintName: 'Name',
      hintPhone: 'Phone',
      minCharsError: 'Please enter at least 3 characters (Invoice No, Name, or Phone Number).',
      initialPrompt: 'Enter your Invoice Number, Name, or Mobile Number above to view or download your official invoice.',
      noResults: (q: string) => `No invoice found matching "${q}".`,
      noResultsDesc: 'Please check the spelling of your name, phone number, or invoice number and try again.',
      resultsFound: (n: number) => `${n} invoice${n === 1 ? '' : 's'} found`,
      viewInvoice: 'View Invoice',
      downloadPdf: 'Download PDF',
      print: 'Print',
      openLink: 'Share Link',
      backToResults: 'Back to Results',
    },
    bn: {
      title: 'আপনার সেলস ইনভয়েস খুঁজুন',
      subtitle: 'ইনভয়েস নম্বর, কাস্টমারের নাম বা মোবাইল নম্বর দিয়ে সার্চ করুন',
      placeholder: 'ইনভয়েস নম্বর (যেমন JHF-...), নাম বা মোবাইল নম্বর লিখুন...',
      searchBtn: 'ইনভয়েস খুঁজুন',
      hintInvoice: 'ইনভয়েস নম্বর',
      hintName: 'নাম',
      hintPhone: 'মোবাইল নম্বর',
      minCharsError: 'অনুগ্রহ করে কমপক্ষে ৩ অক্ষর লিখুন (ইনভয়েস নম্বর, নাম বা মোবাইল নম্বর)।',
      initialPrompt: 'আপনার ইনভয়েস দেখতে বা PDF ডাউনলোড করতে উপরে ইনভয়েস নম্বর, নাম অথবা মোবাইল নম্বর লিখে সার্চ করুন।',
      noResults: (q: string) => `"${q}" দিয়ে কোনো ইনভয়েস পাওয়া যায়নি।`,
      noResultsDesc: 'অনুগ্রহ করে আপনার ইনভয়েস নম্বর, নাম বা ১১ ডিজিটের মোবাইল নম্বর সঠিকভাবে যাচাই করে আবার চেষ্টা করুন।',
      resultsFound: (n: number) => `${n}টি ইনভয়েস পাওয়া গেছে`,
      viewInvoice: 'ইনভয়েস দেখুন',
      downloadPdf: 'PDF ডাউনলোড',
      print: 'প্রিন্ট',
      openLink: 'শেয়ার লিংক',
      backToResults: 'ফলাফলে ফিরে যান',
    },
    hi: {
      title: 'अपना सेल्स इनवॉइस खोजें',
      subtitle: 'इनवॉइस नंबर, ग्राहक का नाम या फ़ोन नंबर से खोजें',
      placeholder: 'इनवॉइस नंबर (जैसे JHF-...), नाम या फ़ोन नंबर दर्ज करें...',
      searchBtn: 'इनवॉइस खोजें',
      hintInvoice: 'इनवॉइस नंबर',
      hintName: 'नाम',
      hintPhone: 'फ़ोन नंबर',
      minCharsError: 'कृपया कम से कम 3 अक्षर दर्ज करें (इनवॉइस नंबर, नाम या फ़ोन नंबर)।',
      initialPrompt: 'अपना इनवॉइस देखने या PDF डाउनलोड करने के लिए ऊपर इनवॉइस नंबर, नाम या मोबाइल नंबर दर्ज करें।',
      noResults: (q: string) => `"${q}" से कोई इनवॉइस नहीं मिला।`,
      noResultsDesc: 'कृपया अपना इनवॉइस नंबर, नाम या मोबाइल नंबर दोबारा जांचें और प्रयास करें।',
      resultsFound: (n: number) => `${n} इनवॉइस मिले`,
      viewInvoice: 'इनवॉइस देखें',
      downloadPdf: 'PDF डाउनलोड',
      print: 'प्रिंट',
      openLink: 'शेयर लिंक',
      backToResults: 'परिणामों पर वापस जाएं',
    },
  }[language] || {
    title: 'Find Your Sales Invoice',
    subtitle: 'Search by Invoice Number, Customer Name, or Phone Number',
    placeholder: 'Enter Invoice No (e.g. JHF-...), Customer Name, or Phone Number...',
    searchBtn: 'Search Invoice',
    hintInvoice: 'Invoice No',
    hintName: 'Name',
    hintPhone: 'Phone',
    minCharsError: 'Please enter at least 3 characters (Invoice No, Name, or Phone Number).',
    initialPrompt: 'Enter your Invoice Number, Name, or Mobile Number above to view or download your official invoice.',
    noResults: (q: string) => `No invoice found matching "${q}".`,
    noResultsDesc: 'Please check the spelling of your name, phone number, or invoice number and try again.',
    resultsFound: (n: number) => `${n} invoice${n === 1 ? '' : 's'} found`,
    viewInvoice: 'View Invoice',
    downloadPdf: 'Download PDF',
    print: 'Print',
    openLink: 'Share Link',
    backToResults: 'Back to Results',
  };

  if (!isInvoiceModalOpen) return null;

  const searchLocalOrdersFallback = (q: string): PublicInvoiceRecord[] => {
    const cleanQ = q.trim().toLowerCase();
    const digitsQ = cleanQ.replace(/\D/g, '');
    if (cleanQ.length < 3) return [];

    return (orders || [])
      .filter((o) => !(o as { isDeleted?: boolean }).isDeleted)
      .filter((o) => {
        const inv = String(o.orderNumber || o.id || '').toLowerCase();
        const name = String(o.customerName || '').toLowerCase();
        const company = String(o.companyName || '').toLowerCase();
        const phone = String(o.customerPhone || '').toLowerCase();
        const phoneDigits = phone.replace(/\D/g, '');
        return (
          inv.includes(cleanQ) ||
          name.includes(cleanQ) ||
          company.includes(cleanQ) ||
          phone.includes(cleanQ) ||
          (digitsQ.length >= 3 && phoneDigits.includes(digitsQ))
        );
      })
      .map((o) => {
        const token = o.publicPdfToken || `invtok_${String(o.id).replace(/[^a-zA-Z0-9]/g, '')}`;
        const itemText = (o.items || []).map((i) => `${i.productName || ''} ${i.specs || ''}`).join(' ');
        const isPc = /\b(desktop|tower|prodesk|elitedesk|optiplex|thinkcentre|thinkstation|precision|280\s*g\d*|cpu|pc)\b/i.test(itemText);
        const fullWarr =
          o.fullLaptopWarranty && !/^1\s*month$/i.test(String(o.fullLaptopWarranty).trim())
            ? String(o.fullLaptopWarranty)
            : '1 Month Replace';

        return {
          source: 'store' as const,
          id: o.id,
          invoiceNo: o.orderNumber || o.id,
          date: o.createdAt || '',
          customerName: o.customerName || 'Customer',
          companyName: o.companyName,
          customerPhone: o.customerPhone || '',
          customerAddress: o.deliveryAddress || '',
          salesBy: o.salesBy || 'Jahid Hasan',
          paymentStatus: o.paymentStatus || 'Paid',
          subtotal: Number(o.subtotal ?? o.totalAmount ?? 0),
          discount: Number(o.discount || 0),
          totalAmount: Number(o.totalAmount || 0),
          items: (o.items || []).map((it) => ({
            name: it.productName || 'Item',
            specs: it.specs || '',
            serialNo: it.serialNo || 'Not Collect Yet',
            warranty: it.warranty || '',
            quantity: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0),
            amount: Number(it.totalPrice ?? Number(it.unitPrice || 0) * Number(it.quantity || 1)),
          })),
          warrantyPolicyLabel: o.warrantyPolicyLabel || (isPc ? 'Full CPU & Spare Parts' : 'Full Laptop & Spare Parts'),
          fullWarranty: fullWarr,
          serviceWarranty: o.serviceWarranty || '5 Years',
          pdfUrl: `/invoice-pdf/${encodeURIComponent(o.id)}/${encodeURIComponent(token)}.pdf`,
        };
      });
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = invoiceQuery.trim();
    if (trimmed.length < 3) {
      setErrorMsg(texts.minCharsError);
      setSearched(false);
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    setSearched(true);
    setSelectedInvoice(null);

    let serverResults: PublicInvoiceRecord[] = [];
    try {
      const resp = await fetch(`/api/public/invoices/search?q=${encodeURIComponent(trimmed)}`);
      if (resp.ok) {
        const json = await resp.json();
        if (Array.isArray(json?.results)) {
          serverResults = json.results;
        }
      }
    } catch {
      // Fall back to local store if server lookup encounters transient error
    }

    const localResults = searchLocalOrdersFallback(trimmed);
    const mergedMap = new Map<string, PublicInvoiceRecord>();
    for (const r of serverResults) {
      mergedMap.set(r.invoiceNo.toLowerCase(), r);
    }
    for (const r of localResults) {
      const key = r.invoiceNo.toLowerCase();
      if (!mergedMap.has(key)) {
        mergedMap.set(key, r);
      }
    }

    const mergedList = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
    );
    setResults(mergedList);
    if (mergedList.length === 1) {
      setSelectedInvoice(mergedList[0]);
    }
    setLoading(false);
  };

  const handleDownloadPdf = async (inv: PublicInvoiceRecord) => {
    setDownloadingId(inv.invoiceNo);
    try {
      // Ensure store invoice snapshot exists on server before requesting PDF
      if (inv.source === 'store') {
        const token = inv.pdfUrl.split('/').pop()?.replace(/\.pdf$/i, '') || `invtok_${inv.id}`;
        await fetch('/api/invoices/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: inv.id,
            invoiceNo: inv.invoiceNo,
            publicPdfToken: decodeURIComponent(token),
            date: inv.date ? inv.date.slice(0, 10) : new Date().toISOString().slice(0, 10),
            salesBy: inv.salesBy || 'Jahid Hasan',
            customerName: inv.customerName,
            companyName: inv.companyName,
            customerPhone: inv.customerPhone,
            customerAddress: inv.customerAddress,
            paymentStatus: inv.paymentStatus,
            items: inv.items,
            subtotal: inv.subtotal,
            discount: inv.discount,
            totalAmount: inv.totalAmount,
            warrantyPolicyLabel: inv.warrantyPolicyLabel,
            fullLaptopWarranty: inv.fullWarranty,
            serviceWarranty: inv.serviceWarranty,
            watermarkOpacity: 0.12,
          }),
        }).catch(() => {});
      }

      const targetUrl = inv.source === 'store' ? `${inv.pdfUrl}?download=1` : inv.pdfUrl;
      const resp = await fetch(targetUrl);
      if (!resp.ok) throw new Error('PDF download failed');
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `Invoice_${inv.invoiceNo}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    } catch {
      window.open(inv.pdfUrl, '_blank');
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePrintInvoice = () => {
    if (typeof window === 'undefined' || !selectedInvoice) return;
    document.body.classList.add('jhf-printing-portal');
    const cleanup = () => {
      document.body.classList.remove('jhf-printing-portal');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200 print:hidden">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                  {texts.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {texts.subtitle}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsInvoiceModalOpen(false)}
              className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Search Form */}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-grow">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder={texts.placeholder}
                  value={invoiceQuery}
                  onChange={(e) => {
                    setInvoiceQuery(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{texts.searchBtn}</span>
              </button>
            </form>

            {/* 3 Search Mode Hint Labels */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold">
                <Hash className="w-3 h-3 text-emerald-500" /> {texts.hintInvoice}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold">
                <User className="w-3 h-3 text-blue-500" /> {texts.hintName}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold">
                <Phone className="w-3 h-3 text-amber-500" /> {texts.hintPhone}
              </span>
            </div>

            {errorMsg && (
              <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-50/40 dark:bg-slate-950/30">
            {loading ? (
              <div className="py-12 text-center space-y-2 text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
                <p className="text-xs font-semibold">Searching official JHF invoices...</p>
              </div>
            ) : selectedInvoice ? (
              <div className="space-y-4">
                {/* Viewer Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-2xl">
                  <button
                    onClick={() => setSelectedInvoice(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{texts.backToResults} ({results.length})</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedInvoice.shareUrl && (
                      <a
                        href={selectedInvoice.shareUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{texts.openLink}</span>
                      </a>
                    )}
                    <button
                      onClick={handlePrintInvoice}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white transition cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{texts.print}</span>
                    </button>
                    <button
                      onClick={() => handleDownloadPdf(selectedInvoice)}
                      disabled={downloadingId === selectedInvoice.invoiceNo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition cursor-pointer"
                    >
                      {downloadingId === selectedInvoice.invoiceNo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{texts.downloadPdf}</span>
                    </button>
                  </div>
                </div>

                {/* Printable / Viewable Invoice Sheet */}
                <PublicInvoicePaper invoice={selectedInvoice} />
              </div>
            ) : searched ? (
              results.length > 0 ? (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {texts.resultsFound(results.length)}
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {results.map((inv) => {
                      const isPaid = /paid|cash|bank/i.test(inv.paymentStatus || inv.paymentType || '');
                      return (
                        <div
                          key={`${inv.source}-${inv.invoiceNo}`}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-emerald-500/50 transition shadow-xs"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
                                {inv.invoiceNo}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  isPaid
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {isPaid ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                {inv.paymentStatus || inv.paymentType || 'Paid'}
                              </span>
                              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" /> {formatInvoiceDate(inv.date)}
                              </span>
                            </div>

                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {inv.customerName}
                              {inv.customerPhone ? ` • ${inv.customerPhone}` : ''}
                            </div>

                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {inv.items.map((it) => it.name).join(', ')}
                            </div>
                          </div>

                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                            <div className="text-right mr-2">
                              <div className="text-[10px] uppercase font-bold text-slate-400">Total</div>
                              <div className="text-sm font-black font-mono text-slate-900 dark:text-white">
                                {formatPrice(inv.totalAmount)}
                              </div>
                            </div>

                            <button
                              onClick={() => setSelectedInvoice(inv)}
                              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition flex items-center gap-1.5 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{texts.viewInvoice}</span>
                            </button>

                            <button
                              onClick={() => handleDownloadPdf(inv)}
                              disabled={downloadingId === inv.invoiceNo}
                              className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition flex items-center gap-1.5 cursor-pointer"
                            >
                              {downloadingId === inv.invoiceNo ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>PDF</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center space-y-2.5">
                  <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                  <h4 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    {texts.noResults(invoiceQuery)}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {texts.noResultsDesc}
                  </p>
                </div>
              )
            ) : (
              <div className="py-10 text-center space-y-2.5">
                <FileText className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {texts.initialPrompt}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print Portal */}
      {portalTarget &&
        selectedInvoice &&
        createPortal(
          <PublicInvoicePaper invoice={selectedInvoice} id="jhf-public-invoice-print" />,
          portalTarget
        )}
    </>
  );
};
