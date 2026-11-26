import React, { useEffect, useState } from 'react';
import {
  Printer,
  Download,
  Eye,
  Share2,
  RefreshCw,
  Edit3,
  Check,
  X,
  Copy,
  CheckCheck,
  FileCheck2,
  ArrowRightLeft,
  History,
  MessageCircle,
  Mail,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import { Quotation } from '../../types';
import { useAdminStore } from '../../adminStore';
import { numberToWordsBDT } from '../SalesInvoiceModal';
import {
  ensureQuotationPdfRegistered,
  getQuotationPdfRelativePath,
  QUOTATION_CATEGORY_META,
  QUOTATION_STATUS_META,
} from './quotationHelpers';

interface QuotationDocumentModalProps {
  quotation: Quotation;
  autoPrintOnMount?: boolean;
  onClose: () => void;
  onEditQuotation?: (q: Quotation) => void;
  onConvertToInvoice?: (q: Quotation) => void;
}

export const QuotationDocumentModal: React.FC<QuotationDocumentModalProps> = ({
  quotation,
  autoPrintOnMount = false,
  onClose,
  onEditQuotation,
  onConvertToInvoice,
}) => {
  const { updateQuotation, quotations } = useAdminStore();

  // Always prefer live store version so edits/status/conversion reflect immediately
  const liveQuotation = quotations.find((q) => q.id === quotation.id) || quotation;

  const [isEditingTerms, setIsEditingTerms] = useState(false);
  const [termsDraft, setTermsDraft] = useState<string[]>(liveQuotation.termsAndConditions || []);
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(
    typeof liveQuotation.watermarkOpacity === 'number' ? liveQuotation.watermarkOpacity : 0.07
  );
  const [pdfPreviewMode, setPdfPreviewMode] = useState(false);
  const [pdfRevision, setPdfRevision] = useState(1);
  const [shareOpen, setShareOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const token = liveQuotation.publicPdfToken || `qtok${liveQuotation.id.replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`;
  const pdfInlinePath = `${getQuotationPdfRelativePath(liveQuotation.id, token, false)}?v=${pdfRevision}`;
  const pdfDownloadPath = getQuotationPdfRelativePath(liveQuotation.id, token, true);
  const fullPdfUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${getQuotationPdfRelativePath(liveQuotation.id, token, false)}`
      : getQuotationPdfRelativePath(liveQuotation.id, token, false);

  useEffect(() => {
    setTermsDraft(liveQuotation.termsAndConditions || []);
  }, [liveQuotation.id, liveQuotation.updatedAt]);

  // Ensure snapshot is registered on server for PDF Preview/Download/Share links
  useEffect(() => {
    ensureQuotationPdfRegistered({ ...liveQuotation, publicPdfToken: token, watermarkOpacity }).catch(() => {});
  }, [liveQuotation.id, liveQuotation.updatedAt, token, watermarkOpacity]);

  useEffect(() => {
    if (autoPrintOnMount) {
      const t = setTimeout(() => {
        window.print();
      }, 280);
      return () => clearTimeout(t);
    }
  }, [autoPrintOnMount]);

  const handleSaveInlineEdits = async () => {
    const cleanTerms = termsDraft.map((t) => t.trim()).filter(Boolean);
    updateQuotation(
      liveQuotation.id,
      { termsAndConditions: cleanTerms, watermarkOpacity },
      'Document Formatting Updated',
      `Updated Terms & Conditions (${cleanTerms.length} items) / watermark opacity.`
    );
    setIsEditingTerms(false);
    setFeedbackBanner({ type: 'success', text: 'Terms & Conditions saved and PDF updated.' });
    setPdfRevision((r) => r + 1);
  };

  const handleDownloadPdf = async () => {
    setBusyAction('download');
    setFeedbackBanner(null);
    await ensureQuotationPdfRegistered({ ...liveQuotation, publicPdfToken: token, watermarkOpacity });
    const a = document.createElement('a');
    a.href = pdfDownloadPath;
    a.download = `${liveQuotation.quotationNumber || liveQuotation.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setBusyAction(null);
  };

  const handleTogglePdfPreview = async () => {
    if (!pdfPreviewMode) {
      setBusyAction('preview');
      await ensureQuotationPdfRegistered({ ...liveQuotation, publicPdfToken: token, watermarkOpacity });
      setPdfRevision((r) => r + 1);
      setBusyAction(null);
    }
    setPdfPreviewMode((prev) => !prev);
  };

  const handleRegeneratePdf = async () => {
    setBusyAction('regenerate');
    setFeedbackBanner(null);
    const registered = await ensureQuotationPdfRegistered({
      ...liveQuotation,
      publicPdfToken: token,
      watermarkOpacity,
    });
    setPdfRevision((r) => r + 1);
    setBusyAction(null);
    if (registered) {
      setFeedbackBanner({
        type: 'success',
        text: `PDF document regenerated for ${liveQuotation.quotationNumber}. Link is ready to view & share.`,
      });
    } else {
      setFeedbackBanner({
        type: 'error',
        text: 'Could not reach PDF server right now. Check connection and try again.',
      });
    }
  };

  const handleCopyPdfLink = () => {
    navigator.clipboard.writeText(fullPdfUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopySummaryText = () => {
    const text = `*JHF LAPTOP ZONE - QUOTATION*
Quotation No: ${liveQuotation.quotationNumber}
Date: ${liveQuotation.quotationDate}
Valid Until: ${liveQuotation.validUntil}
Customer: ${liveQuotation.customerName}${liveQuotation.companyName ? ` (${liveQuotation.companyName})` : ''}
Mobile: ${liveQuotation.customerPhone}

ITEMS:
${liveQuotation.items
  .map(
    (it, idx) =>
      `${idx + 1}. ${it.componentCategory ? `[${it.componentCategory}] ` : ''}${it.productName} — Qty: ${it.quantity} × ৳${Math.round(
        it.unitPrice
      ).toLocaleString()} = ৳${Math.round(it.totalPrice).toLocaleString()}`
  )
  .join('\n')}

Grand Total: ৳${Math.round(liveQuotation.grandTotal).toLocaleString()}
In Words: ${numberToWordsBDT(liveQuotation.grandTotal)}
PDF Link: ${fullPdfUrl}`;

    navigator.clipboard.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const cleanPhone = (liveQuotation.customerPhone || '').replace(/\D/g, '');
  const waNumber = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
  const waShareHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Assalamu Alaikum ${liveQuotation.customerName},\nPlease find your official Quotation (${liveQuotation.quotationNumber}) from JHF Laptop Zone.\nTotal Amount: BDT ${Math.round(
      liveQuotation.grandTotal
    ).toLocaleString()}\nValid Until: ${liveQuotation.validUntil}\n\nView / Download Quotation PDF:\n${fullPdfUrl}`
  )}`;

  const mailtoHref = `mailto:${encodeURIComponent(liveQuotation.customerEmail || '')}?subject=${encodeURIComponent(
    `Quotation ${liveQuotation.quotationNumber} - JHF Laptop Zone`
  )}&body=${encodeURIComponent(
    `Dear ${liveQuotation.customerName},\n\nThank you for your inquiry with JHF Laptop Zone.\nPlease view or download your official Quotation (${liveQuotation.quotationNumber}) totaling BDT ${Math.round(
      liveQuotation.grandTotal
    ).toLocaleString()} at the link below:\n${fullPdfUrl}\n\nValid Until: ${liveQuotation.validUntil}\n\nBest regards,\nJHF Laptop Zone`
  )}`;

  const statusMeta = QUOTATION_STATUS_META[liveQuotation.status] || QUOTATION_STATUS_META.draft;
  const activeTerms = isEditingTerms ? termsDraft : liveQuotation.termsAndConditions || [];

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-2 sm:p-5 print:p-0 print:bg-white print:static print:inset-auto">
      <div className="w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden print:border-none print:shadow-none print:bg-white print:rounded-none">
        {/* TOP ACTION BAR (Hidden during Print) */}
        <div className="bg-slate-950 px-4 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCheck2 className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-white font-mono truncate">
              QUOTATION — {liveQuotation.quotationNumber}
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onEditQuotation && liveQuotation.status !== 'converted' && (
              <button
                type="button"
                onClick={() => onEditQuotation(liveQuotation)}
                className="text-xs px-2.5 py-1.5 rounded-lg border bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 font-semibold flex items-center gap-1.5 transition"
              >
                <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                <span>Edit Builder</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsEditingTerms(!isEditingTerms)}
              className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition ${
                isEditingTerms
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {isEditingTerms ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span>{isEditingTerms ? 'Editing Terms' : 'Terms / Watermark'}</span>
            </button>

            <button
              type="button"
              onClick={handleTogglePdfPreview}
              disabled={busyAction === 'preview'}
              className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition ${
                pdfPreviewMode
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{pdfPreviewMode ? 'Document View' : 'Preview PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={busyAction === 'download'}
              className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition shadow"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyAction === 'download' ? 'Preparing...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition shadow"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Quotation</span>
            </button>

            <button
              type="button"
              onClick={() => setShareOpen((s) => !s)}
              className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition ${
                shareOpen
                  ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Share PDF</span>
            </button>

            <button
              type="button"
              onClick={handleRegeneratePdf}
              disabled={busyAction === 'regenerate'}
              className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition"
              title="Regenerate & refresh backend PDF snapshot"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'regenerate' ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">Regenerate PDF</span>
            </button>

            {onConvertToInvoice && (
              <button
                type="button"
                onClick={() => onConvertToInvoice(liveQuotation)}
                className={`text-xs px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition ${
                  liveQuotation.status === 'converted' || liveQuotation.convertedOrderId
                    ? 'bg-purple-600/25 text-purple-200 border border-purple-500/40 hover:bg-purple-600/35'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>
                  {liveQuotation.convertedInvoiceNo
                    ? `Invoice: ${liveQuotation.convertedInvoiceNo}`
                    : 'Convert to Invoice'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAuditOpen((a) => !a)}
              className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition"
              title="Quotation Audit Trail"
            >
              <History className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition ml-1"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FEEDBACK BANNER */}
        {feedbackBanner && (
          <div
            className={`px-5 py-2 text-xs font-semibold flex items-center justify-between print:hidden ${
              feedbackBanner.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border-b border-emerald-500/30'
                : 'bg-rose-950/80 text-rose-300 border-b border-rose-500/30'
            }`}
          >
            <span>{feedbackBanner.text}</span>
            <button onClick={() => setFeedbackBanner(null)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* SHARE PDF DRAWER */}
        {shareOpen && (
          <div className="bg-slate-900/95 border-b border-slate-800 p-4 text-xs space-y-3 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-white flex items-center gap-2">
                <Share2 className="w-4 h-4 text-emerald-400" />
                <span>Share Official Quotation PDF</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Customer</span>
                </a>
                <a
                  href={mailtoHref}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send Email</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopySummaryText}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition"
                >
                  {copiedSummary ? <CheckCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSummary ? 'Summary Copied' : 'Copy Text Summary'}</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <input
                type="text"
                readOnly
                value={fullPdfUrl}
                className="flex-1 min-w-[200px] bg-transparent text-slate-300 font-mono text-[11px] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyPdfLink}
                className="bg-slate-800 hover:bg-slate-700 text-white px-3 py-1 rounded-lg font-semibold flex items-center gap-1"
              >
                {copiedLink ? <CheckCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy PDF Link'}</span>
              </button>
              <a
                href={pdfInlinePath}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 border border-indigo-500/40 px-3 py-1 rounded-lg font-semibold flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open PDF</span>
              </a>
            </div>
          </div>
        )}

        {/* INLINE TERMS & WATERMARK EDITOR */}
        {isEditingTerms && (
          <div className="bg-slate-800/80 border-b border-slate-700 p-4 text-xs space-y-3 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-bold text-amber-300">Customize Quotation Terms &amp; Watermark</span>
              <div className="flex items-center gap-3">
                <label className="text-slate-300 flex items-center gap-2">
                  <span>Watermark: {Math.round(watermarkOpacity * 100)}%</span>
                  <input
                    type="range"
                    min="0.02"
                    max="0.22"
                    step="0.01"
                    value={watermarkOpacity}
                    onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                    className="w-24 accent-blue-500 cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setTermsDraft((prev) => [...prev, ''])}
                  className="bg-slate-700 hover:bg-slate-600 text-white px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Term</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveInlineEdits}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded-lg font-bold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save &amp; Sync PDF</span>
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {termsDraft.map((term, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-slate-400 font-mono w-5 text-right">{idx + 1}.</span>
                  <input
                    type="text"
                    value={term}
                    onChange={(e) => {
                      const next = [...termsDraft];
                      next[idx] = e.target.value;
                      setTermsDraft(next);
                    }}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setTermsDraft((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-400 hover:text-rose-300 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AUDIT TRAIL DRAWER */}
        {auditOpen && (
          <div className="bg-slate-950/90 border-b border-slate-800 p-4 text-xs print:hidden">
            <div className="font-bold text-slate-200 mb-2 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-400" />
              <span>Quotation Activity &amp; Conversion Audit Trail</span>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5">
              {(liveQuotation.auditTrail || []).length === 0 ? (
                <div className="text-slate-500">No audit entries recorded yet.</div>
              ) : (
                liveQuotation.auditTrail.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5"
                  >
                    <div>
                      <span className="font-bold text-blue-300">{entry.action}</span>
                      <span className="text-slate-400"> — {entry.details}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {entry.performedBy} • {new Date(entry.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* EMBEDDED SERVER PDF PREVIEW OR PRINTABLE HTML A4 DOCUMENT */}
        {pdfPreviewMode ? (
          <div className="bg-slate-950 p-4 print:hidden">
            <div className="flex items-center justify-between mb-2 text-xs text-slate-300">
              <span>Live Multi-Page Backend A4 PDF Preview ({liveQuotation.quotationNumber}.pdf)</span>
              <a
                href={pdfInlinePath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Full PDF in Tab</span>
              </a>
            </div>
            <iframe
              title={`Quotation PDF ${liveQuotation.quotationNumber}`}
              src={pdfInlinePath}
              className="w-full h-[780px] rounded-xl border border-slate-800 bg-white"
            />
          </div>
        ) : (
          <div
            id="quotation-printable"
            className="relative bg-white text-black p-8 sm:p-12 mx-auto min-h-[960px] font-sans selection:bg-slate-200 overflow-hidden"
            style={{
              width: '100%',
              maxWidth: '840px',
              color: '#000',
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            {/* DIAGONAL TRANSPARENT WATERMARK */}
            <div
              className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
              aria-hidden="true"
              style={{ opacity: watermarkOpacity, userSelect: 'none' }}
            >
              <div
                className="text-center transform -rotate-[32deg] tracking-[0.15em] font-black leading-tight"
                style={{
                  fontSize: '5rem',
                  color: '#000000',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                JHF Laptop Zone
              </div>
            </div>

            <div className="relative z-10">
              {/* CENTERED HEADER MATCHING SALES INVOICE DNA */}
              <div className="text-center space-y-0.5 mb-3">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-black" style={{ fontWeight: 800 }}>
                  JHF Laptop Zone
                </h1>
                <p className="text-[12px] font-medium text-black">
                  Best Laptop Buy , Sell &amp; Accessories Importer, Traders &amp; Suppliers
                </p>
                <p className="text-[11px] text-black">Branch Office : Baroipara Bazar, Chandra, Gazipur</p>
                <p className="text-[11px] text-black">Main Office : Sonali Trade, Shop No : 1001 &amp; 1040</p>
                <p className="text-[11px] text-black">
                  ECS Computer City Centre, Multiplan, New Elephant Road, Dhaka
                </p>
                <p className="text-[11px] text-black font-medium">Mobile : 01935-693071 , 01731-693071</p>
                <p className="text-[11px] text-black">Email : jhflaptopzone@gmail.com</p>
                <p className="text-[11px] text-black">Facebook : www.facebook.com/jhflaptopzone</p>
                <p className="text-[11px] text-black">Web : www.jhflaptopzone.com</p>
              </div>

              {/* HORIZONTAL SEPARATOR LINE */}
              <div className="w-full border-b-2 border-black my-4"></div>

              {/* MAIN DOCUMENT TITLE: QUOTATION */}
              <div className="text-center my-3">
                <h2
                  className="text-xl sm:text-2xl font-black tracking-widest uppercase text-black"
                  style={{ fontWeight: 900 }}
                >
                  QUOTATION
                </h2>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-black mt-0.5">
                  {QUOTATION_CATEGORY_META[liveQuotation.category]?.docSubtitle ||
                    'Official Product Quotation'}
                </p>
              </div>

              {/* TWO-COLUMN CUSTOMER & QUOTATION METADATA */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 text-[12px] text-black leading-relaxed my-4 border border-black p-3">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-bold">Customer : </span>
                    <span>{liveQuotation.customerName}</span>
                  </div>
                  {liveQuotation.companyName && (
                    <div>
                      <span className="font-bold">Company : </span>
                      <span>{liveQuotation.companyName}</span>
                    </div>
                  )}
                  <div>
                    <span className="font-bold">Mobile : </span>
                    <span>{liveQuotation.customerPhone}</span>
                  </div>
                  {liveQuotation.customerEmail && (
                    <div>
                      <span className="font-bold">Email : </span>
                      <span>{liveQuotation.customerEmail}</span>
                    </div>
                  )}
                  <div>
                    <span className="font-bold">Address : </span>
                    <span>{liveQuotation.customerAddress || 'Dhaka, Bangladesh'}</span>
                  </div>
                </div>

                <div className="space-y-0.5 sm:text-right">
                  <div>
                    <span className="font-bold">Quotation No : </span>
                    <span className="font-mono font-bold">{liveQuotation.quotationNumber}</span>
                  </div>
                  <div>
                    <span className="font-bold">Quotation Date : </span>
                    <span>{liveQuotation.quotationDate}</span>
                  </div>
                  <div>
                    <span className="font-bold">Valid Until : </span>
                    <span className="font-bold">{liveQuotation.validUntil}</span>
                  </div>
                  <div>
                    <span className="font-bold">Prepared By : </span>
                    <span>{liveQuotation.salesBy || 'Jahid Hasan'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Status : </span>
                    <span className="uppercase font-bold">{liveQuotation.status}</span>
                  </div>
                </div>
              </div>

              {liveQuotation.referenceNotes && (
                <div className="text-[11px] text-black mb-3 px-2 py-1 border border-black/40 bg-neutral-50">
                  <span className="font-bold">Reference / Notes : </span>
                  <span>{liveQuotation.referenceNotes}</span>
                </div>
              )}

              {/* ITEMS TABLE: SL | Product Description | Specification | Qty | Unit Price | Total */}
              <div className="my-4">
                <table className="w-full text-left text-[11.5px] border-collapse" style={{ border: '1px solid #000' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #000', backgroundColor: '#f3f4f6' }}>
                      <th
                        className="py-2 px-2 text-center font-bold"
                        style={{ borderRight: '1px solid #000', width: '38px' }}
                      >
                        SL
                      </th>
                      <th className="py-2 px-2.5 font-bold" style={{ borderRight: '1px solid #000', width: '30%' }}>
                        Product Description
                      </th>
                      <th className="py-2 px-2.5 font-bold" style={{ borderRight: '1px solid #000' }}>
                        Specification
                      </th>
                      <th
                        className="py-2 px-2 text-center font-bold"
                        style={{ borderRight: '1px solid #000', width: '48px' }}
                      >
                        Qty
                      </th>
                      <th
                        className="py-2 px-2.5 text-right font-bold"
                        style={{ borderRight: '1px solid #000', width: '92px' }}
                      >
                        Unit Price
                      </th>
                      <th className="py-2 px-2.5 text-right font-bold" style={{ width: '96px' }}>
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveQuotation.items.map((item, idx) => (
                      <tr
                        key={item.id || idx}
                        style={{
                          borderBottom: idx === liveQuotation.items.length - 1 ? 'none' : '1px solid #000',
                        }}
                      >
                        <td
                          className="py-2.5 px-2 text-center align-top font-medium"
                          style={{ borderRight: '1px solid #000' }}
                        >
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-2.5 align-top" style={{ borderRight: '1px solid #000' }}>
                          {item.itemType === 'brand_desktop' ? (
                            <div className="text-[10px] font-bold uppercase tracking-wide text-black">
                              [Brand Desktop / Tower PC]
                            </div>
                          ) : (
                            item.componentCategory && (
                              <div className="text-[10px] font-bold uppercase tracking-wide text-black">
                                [{item.componentCategory}]
                              </div>
                            )
                          )}
                          <div className="font-bold text-black">{item.productName}</div>
                          {(item.brand || item.model) && (
                            <div className="text-[10.5px] text-black">
                              {[item.brand, item.model].filter(Boolean).join(' • ')}
                            </div>
                          )}
                          {item.brandDesktopMeta?.formFactor && (
                            <div className="text-[10px] font-semibold text-black mt-0.5">
                              Form Factor: {item.brandDesktopMeta.formFactor}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 align-top text-[11px]" style={{ borderRight: '1px solid #000' }}>
                          {item.itemType === 'brand_desktop' && item.brandDesktopMeta ? (
                            <div className="leading-snug space-y-0.5">
                              {item.brandDesktopMeta.processor && (
                                <div>
                                  <span className="font-bold">Processor: </span>
                                  <span>
                                    {item.brandDesktopMeta.processor}
                                    {item.brandDesktopMeta.processorGeneration
                                      ? ` (${item.brandDesktopMeta.processorGeneration})`
                                      : ''}
                                  </span>
                                </div>
                              )}
                              {(item.brandDesktopMeta.ram ||
                                item.brandDesktopMeta.ssd ||
                                item.brandDesktopMeta.hdd) && (
                                <div>
                                  {item.brandDesktopMeta.ram && (
                                    <>
                                      <span className="font-bold">RAM: </span>
                                      <span>{item.brandDesktopMeta.ram}</span>
                                    </>
                                  )}
                                  {(item.brandDesktopMeta.ssd || item.brandDesktopMeta.hdd) && (
                                    <>
                                      {item.brandDesktopMeta.ram ? ' | ' : ''}
                                      <span className="font-bold">Storage: </span>
                                      <span>
                                        {[item.brandDesktopMeta.ssd, item.brandDesktopMeta.hdd]
                                          .filter(Boolean)
                                          .join(' + ')}
                                      </span>
                                    </>
                                  )}
                                </div>
                              )}
                              {item.brandDesktopMeta.graphics && (
                                <div>
                                  <span className="font-bold">Graphics: </span>
                                  <span>{item.brandDesktopMeta.graphics}</span>
                                </div>
                              )}
                              {(item.brandDesktopMeta.motherboard ||
                                item.brandDesktopMeta.casing ||
                                item.brandDesktopMeta.powerSupply) && (
                                <div>
                                  {[
                                    item.brandDesktopMeta.motherboard
                                      ? `Motherboard: ${item.brandDesktopMeta.motherboard}`
                                      : '',
                                    item.brandDesktopMeta.casing
                                      ? `Casing: ${item.brandDesktopMeta.casing}`
                                      : '',
                                    item.brandDesktopMeta.powerSupply
                                      ? `PSU: ${item.brandDesktopMeta.powerSupply}`
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' | ')}
                                </div>
                              )}
                              {(item.brandDesktopMeta.operatingSystem ||
                                item.condition ||
                                item.warranty) && (
                                <div className="text-[10px] mt-1 font-medium">
                                  {[
                                    item.brandDesktopMeta.operatingSystem
                                      ? `OS: ${item.brandDesktopMeta.operatingSystem}`
                                      : '',
                                    item.condition ? `Condition: ${item.condition}` : '',
                                    item.warranty ? `Warranty: ${item.warranty}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' | ')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              <div className="leading-snug">
                                {item.specification || 'Standard Configuration'}
                              </div>
                              {(item.condition || item.warranty) && (
                                <div className="text-[10px] mt-1 font-medium">
                                  {[
                                    item.condition ? `Condition: ${item.condition}` : '',
                                    item.warranty ? `Warranty: ${item.warranty}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' | ')}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td
                          className="py-2.5 px-2 text-center align-top font-medium"
                          style={{ borderRight: '1px solid #000' }}
                        >
                          {item.quantity}
                        </td>
                        <td
                          className="py-2.5 px-2.5 text-right align-top font-mono"
                          style={{ borderRight: '1px solid #000' }}
                        >
                          {Math.round(item.unitPrice).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-2.5 text-right align-top font-mono font-semibold">
                          {Math.round(item.totalPrice).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* PRICE SUMMARY BREAKDOWN BOX */}
                <div className="flex justify-end mt-3">
                  <table className="text-[11.5px] border-collapse" style={{ border: '1px solid #000', minWidth: '280px' }}>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #000' }}>
                        <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                          Product Subtotal
                        </td>
                        <td className="py-1 px-3 text-right font-mono">
                          {Math.round(liveQuotation.productSubtotal).toLocaleString()} TK
                        </td>
                      </tr>
                      {(liveQuotation.additionalAccessories || 0) > 0 && (
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                            Additional Accessories
                          </td>
                          <td className="py-1 px-3 text-right font-mono">
                            {Math.round(liveQuotation.additionalAccessories).toLocaleString()} TK
                          </td>
                        </tr>
                      )}
                      {(liveQuotation.assemblyCharge || 0) > 0 && (
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                            Assembly Charge
                          </td>
                          <td className="py-1 px-3 text-right font-mono">
                            {Math.round(liveQuotation.assemblyCharge).toLocaleString()} TK
                          </td>
                        </tr>
                      )}
                      {(liveQuotation.deliveryCharge || 0) > 0 && (
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                            Delivery Charge
                          </td>
                          <td className="py-1 px-3 text-right font-mono">
                            {Math.round(liveQuotation.deliveryCharge).toLocaleString()} TK
                          </td>
                        </tr>
                      )}
                      {(liveQuotation.discountAmount || 0) > 0 && (
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                            Discount{' '}
                            {liveQuotation.discountType === 'percent' ? `(${liveQuotation.discountValue}%)` : ''}
                          </td>
                          <td className="py-1 px-3 text-right font-mono">
                            -{Math.round(liveQuotation.discountAmount).toLocaleString()} TK
                          </td>
                        </tr>
                      )}
                      {liveQuotation.vatEnabled && (liveQuotation.vatAmount || 0) > 0 && (
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td className="py-1 px-3 font-medium" style={{ borderRight: '1px solid #000' }}>
                            VAT ({liveQuotation.vatPercent}%)
                          </td>
                          <td className="py-1 px-3 text-right font-mono">
                            {Math.round(liveQuotation.vatAmount).toLocaleString()} TK
                          </td>
                        </tr>
                      )}
                      <tr style={{ backgroundColor: '#f3f4f6' }}>
                        <td className="py-1.5 px-3 font-bold text-[12.5px]" style={{ borderRight: '1px solid #000' }}>
                          Grand Total
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-extrabold text-[12.5px]">
                          {Math.round(liveQuotation.grandTotal).toLocaleString()} TK
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* IN WORDS */}
              <div className="text-[12px] text-black font-semibold my-3">
                <span>In Words : </span>
                <span className="font-medium">{numberToWordsBDT(liveQuotation.grandTotal)}</span>
              </div>

              {/* TERMS & CONDITIONS */}
              <div className="text-[11.5px] text-black my-4 space-y-1 leading-relaxed border-t border-black pt-3">
                <div className="font-bold uppercase tracking-wide">Terms &amp; Conditions</div>
                <ol className="list-decimal pl-5 space-y-0.5">
                  {activeTerms.map((term, idx) => (
                    <li key={idx}>{term.replace(/^\d+\.\s*/, '')}</li>
                  ))}
                </ol>
              </div>

              {/* SIGNATURES SECTION */}
              <div className="pt-14 pb-5 flex justify-between items-center text-[12px] text-black">
                <div className="text-center">
                  <div className="w-48 border-t border-black mb-1 mx-auto"></div>
                  <div className="font-medium">Customer Acceptance Signature</div>
                </div>

                <div className="text-center">
                  <div className="w-48 border-t border-black mb-1 mx-auto"></div>
                  <div className="font-medium">Authorized Signature</div>
                </div>
              </div>

              {/* FOOTER GREETING */}
              <div className="text-center text-[13px] font-bold text-black my-2">
                Thank you for choosing JHF LAPTOP ZONE.
              </div>

              <div className="text-center text-[10px] text-black pt-8 pb-1">
                Software Developed By Jahid Hasan | JHF Laptop Zone
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Print Scope CSS matching SalesInvoiceModal */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #quotation-printable, #quotation-printable * {
            visibility: visible;
          }
          #quotation-printable {
            position: absolute;
            left: 0;
            top: 0;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 16mm !important;
            box-shadow: none !important;
            border: none !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );
};
