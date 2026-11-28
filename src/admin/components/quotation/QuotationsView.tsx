import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Plus,
  Search,
  Download,
  Eye,
  Edit3,
  Printer,
  Copy,
  ArrowRightLeft,
  Trash2,
  Laptop,
  Monitor,
  Server,
  Database,
  Calendar,
  ArrowUpDown,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { Order, Quotation, QuotationCategory, QuotationStatus } from '../../types';
import { useAdminStore } from '../../adminStore';
import { useAdminAuth } from '../../authContext';
import { SalesInvoiceModal } from '../SalesInvoiceModal';
import { QuotationBuilderModal } from './QuotationBuilderModal';
import { QuotationDocumentModal } from './QuotationDocumentModal';
import { BrandDesktopModelsModal } from './BrandDesktopModelsModal';
import {
  ensureQuotationPdfRegistered,
  formatBDT,
  getQuotationPdfRelativePath,
  QUOTATION_CATEGORY_META,
  QUOTATION_STATUS_META,
} from './quotationHelpers';

export const QuotationsView: React.FC = () => {
  const {
    quotations,
    orders,
    updateQuotationStatus,
    duplicateQuotation,
    deleteQuotation,
    convertQuotationToOrder,
    exportDataAsCsv,
  } = useAdminStore();
  const { hasPermission } = useAdminAuth();

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'highest'>('newest');

  // Modals state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderCategory, setBuilderCategory] = useState<QuotationCategory>('laptop');
  const [editingQuotation, setEditingQuotation] = useState<Quotation | null>(null);

  const [viewingQuotation, setViewingQuotation] = useState<Quotation | null>(null);
  const [autoPrintDoc, setAutoPrintDoc] = useState(false);
  const [modelsManagerOpen, setModelsManagerOpen] = useState(false);

  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Quotation | null>(null);
  const [confirmConvertTarget, setConfirmConvertTarget] = useState<Quotation | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canWrite = hasPermission('Sales', 'write') || hasPermission('Orders', 'write');
  const canDelete = hasPermission('Sales', 'delete') || hasPermission('Orders', 'delete');

  const todayStr = new Date().toISOString().slice(0, 10);

  // 8 Dashboard Metrics
  const stats = useMemo(() => {
    const total = quotations.length;
    const today = quotations.filter(
      (q) => q.quotationDate === todayStr || (q.createdAt || '').slice(0, 10) === todayStr
    ).length;
    const pending = quotations.filter((q) => q.status === 'pending' || q.status === 'draft').length;
    const sent = quotations.filter((q) => q.status === 'sent').length;
    const approved = quotations.filter((q) => q.status === 'approved' || q.status === 'converted').length;
    const rejected = quotations.filter((q) => q.status === 'rejected').length;
    const expired = quotations.filter((q) => q.status === 'expired').length;
    const totalValue = quotations.reduce((sum, q) => sum + (Number(q.grandTotal) || 0), 0);
    return { total, today, pending, sent, approved, rejected, expired, totalValue };
  }, [quotations, todayStr]);

  const filteredQuotations = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    const list = quotations.filter((q) => {
      if (dateFilter && q.quotationDate !== dateFilter) return false;
      if (statusFilter !== 'all' && q.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && q.category !== categoryFilter) return false;
      if (!qLower) return true;
      return (
        (q.quotationNumber || '').toLowerCase().includes(qLower) ||
        (q.customerName || '').toLowerCase().includes(qLower) ||
        (q.customerPhone || '').toLowerCase().includes(qLower) ||
        (q.companyName || '').toLowerCase().includes(qLower)
      );
    });

    list.sort((a, b) => {
      if (sortOrder === 'highest') {
        return (b.grandTotal || 0) - (a.grandTotal || 0);
      }
      const ta = new Date(a.createdAt || a.quotationDate || 0).getTime();
      const tb = new Date(b.createdAt || b.quotationDate || 0).getTime();
      return sortOrder === 'oldest' ? ta - tb : tb - ta;
    });
    return list;
  }, [quotations, search, dateFilter, statusFilter, categoryFilter, sortOrder]);

  const handleCreateNew = (cat: QuotationCategory) => {
    setEditingQuotation(null);
    setBuilderCategory(cat);
    setBuilderOpen(true);
  };

  const handleDownloadRowPdf = async (q: Quotation) => {
    const token = q.publicPdfToken || `qtok${q.id.replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`;
    await ensureQuotationPdfRegistered({ ...q, publicPdfToken: token });
    const a = document.createElement('a');
    a.href = getQuotationPdfRelativePath(q.id, token, true);
    a.download = `${q.quotationNumber || q.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDuplicate = async (q: Quotation) => {
    const cloned = await duplicateQuotation(q.id);
    if (cloned) {
      setToast({
        type: 'success',
        text: `Duplicated ${q.quotationNumber} as new draft ${cloned.quotationNumber}.`,
      });
      setEditingQuotation(cloned);
      setBuilderCategory(cloned.category);
      setBuilderOpen(true);
    }
  };

  const handleConvertRequest = (q: Quotation) => {
    if (q.convertedOrderId || q.status === 'converted') {
      const existing = orders.find((o) => o.id === q.convertedOrderId);
      if (existing) {
        setInvoiceOrder(existing);
        return;
      }
      setToast({
        type: 'error',
        text: `Quotation ${q.quotationNumber} was already converted to Invoice ${q.convertedInvoiceNo || ''}.`,
      });
      return;
    }
    setConfirmConvertTarget(q);
  };

  const executeConversion = () => {
    if (!confirmConvertTarget) return;
    const res = convertQuotationToOrder(confirmConvertTarget.id);
    setConfirmConvertTarget(null);
    if (res.success && res.order) {
      setViewingQuotation(null);
      setInvoiceOrder(res.order);
      setToast({ type: 'success', text: res.message });
    } else {
      setToast({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="space-y-5 font-sans">
      {/* HEADER & QUICK ACTIONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-blue-400" />
            <span>Quotation Management System</span>
          </h1>
          <p className="text-xs text-slate-400">
            Prepare official Laptop, Custom Desktop PC &amp; Brand Desktop / Tower PC Quotations, check live BD retailer market prices, share A4 PDFs, and convert approved quotes to Sales Invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => handleCreateNew('laptop')}
                className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>+ New Laptop Quote</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateNew('desktop')}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>+ New Desktop PC Quote</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateNew('brand_desktop')}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold px-3.5 py-2 rounded-xl shadow flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Server className="w-3.5 h-3.5" />
                <span>+ New Brand Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setModelsManagerOpen(true)}
                className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/35 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Brand Desktop Models</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => exportDataAsCsv('quotations')}
            className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-xl border border-slate-700 font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* TOAST FEEDBACK */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            )}
            <span>{toast.text}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 8 QUOTATION DASHBOARD KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Total Quotations', value: stats.total, color: 'text-white', filterVal: 'all' },
          { label: "Today's", value: stats.today, color: 'text-blue-400', filterVal: 'all' },
          { label: 'Pending / Draft', value: stats.pending, color: 'text-amber-400', filterVal: 'pending' },
          { label: 'Sent', value: stats.sent, color: 'text-sky-400', filterVal: 'sent' },
          { label: 'Approved / Conv.', value: stats.approved, color: 'text-emerald-400', filterVal: 'approved' },
          { label: 'Rejected', value: stats.rejected, color: 'text-rose-400', filterVal: 'rejected' },
          { label: 'Expired', value: stats.expired, color: 'text-orange-400', filterVal: 'expired' },
          {
            label: 'Total Quote Value',
            value: formatBDT(stats.totalValue),
            color: 'text-emerald-300',
            filterVal: 'all',
            isCurrency: true,
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setStatusFilter(card.filterVal)}
            className="text-left bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-3 transition"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
              {card.label}
            </div>
            <div
              className={`mt-1 font-extrabold font-mono tabular-nums ${
                card.isCurrency ? 'text-sm sm:text-base' : 'text-lg'
              } ${card.color}`}
            >
              {card.value}
            </div>
          </button>
        ))}
      </div>

      {/* SEARCH, FILTER & SORT BAR */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 text-xs">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Quotation ID, Customer Name, Phone..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="lg:col-span-2 relative">
          <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-2 py-2 text-white"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="pending">Pending</option>
            <option value="sent">Sent</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="expired">Expired</option>
            <option value="converted">Converted to Invoice</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-semibold"
          >
            <option value="all">All Categories</option>
            <option value="laptop">Laptop Quotation</option>
            <option value="desktop">Custom Desktop PC</option>
            <option value="brand_desktop">Brand Desktop / Tower PC</option>
            <option value="mixed">Mixed (Laptop + PC)</option>
          </select>
        </div>

        <div className="lg:col-span-2 flex items-center gap-1.5">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'highest')}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-white font-semibold"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="highest">Highest Amount</option>
          </select>
        </div>
      </div>

      {/* QUOTATIONS DATA TABLE */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/75 text-slate-400 text-[11px] uppercase border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Quotation ID</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Date / Valid Until</th>
                <th className="py-3 px-3">Items</th>
                <th className="py-3 px-3 text-right">Total Amount</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredQuotations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    {quotations.length === 0
                      ? 'No quotations created yet. Click "+ New Laptop Quote" or "+ New Desktop PC Quote" above to create your first official quotation.'
                      : 'No quotations match your current search or filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredQuotations.map((q) => {
                  const statusMeta = QUOTATION_STATUS_META[q.status] || QUOTATION_STATUS_META.draft;
                  return (
                    <tr key={q.id} className="hover:bg-slate-800/35 transition">
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-extrabold text-white">{q.quotationNumber}</div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              (QUOTATION_CATEGORY_META[q.category] || QUOTATION_CATEGORY_META.laptop).badgeClass
                            }`}
                          >
                            {(QUOTATION_CATEGORY_META[q.category] || QUOTATION_CATEGORY_META.laptop).shortLabel}
                          </span>
                          {q.convertedInvoiceNo && (
                            <span className="text-[10px] font-mono text-purple-300">
                              → {q.convertedInvoiceNo}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-bold text-white">{q.customerName}</div>
                        {q.companyName && (
                          <div className="text-[10px] text-blue-300">{q.companyName}</div>
                        )}
                        <div className="font-mono text-[11px] text-slate-400">{q.customerPhone}</div>
                      </td>

                      <td className="py-3 px-3 align-top font-mono text-[11px]">
                        <div className="text-slate-200">{q.quotationDate}</div>
                        <div className="text-slate-400">Valid: {q.validUntil}</div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-bold text-slate-200">{(q.items || []).length} item(s)</div>
                        <div className="text-[10px] text-slate-400 max-w-[200px] truncate">
                          {(q.items || []).map((it) => it.productName).join(', ')}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono font-extrabold text-emerald-400 tabular-nums">
                        {formatBDT(q.grandTotal)}
                      </td>

                      <td className="py-3 px-3 align-top">
                        {q.status === 'converted' ? (
                          <span
                            className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase px-2.5 py-1 rounded-lg border ${statusMeta.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                            <span>Converted</span>
                          </span>
                        ) : (
                          <select
                            value={q.status}
                            disabled={!canWrite}
                            onChange={(e) =>
                              updateQuotationStatus(q.id, e.target.value as QuotationStatus)
                            }
                            className={`text-[11px] font-bold px-2 py-1 rounded-lg border bg-slate-950 focus:outline-none ${statusMeta.badgeClass}`}
                          >
                            <option value="draft">Draft</option>
                            <option value="pending">Pending</option>
                            <option value="sent">Sent</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                            <option value="expired">Expired</option>
                          </select>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAutoPrintDoc(false);
                              setViewingQuotation(q);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 transition"
                            title="View Quotation Document"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {canWrite && q.status !== 'converted' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuotation(q);
                                setBuilderCategory(q.category);
                                setBuilderOpen(true);
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition"
                              title="Edit Quotation"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDownloadRowPdf(q)}
                            className="p-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30 transition"
                            title="Download Quotation PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAutoPrintDoc(true);
                              setViewingQuotation(q);
                            }}
                            className="p-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 transition"
                            title="Print Quotation"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleDuplicate(q)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
                              title="Duplicate Quotation"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleConvertRequest(q)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border transition ${
                                q.status === 'converted' || q.convertedOrderId
                                  ? 'bg-purple-600/20 text-purple-300 border-purple-500/35 hover:bg-purple-600/30'
                                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                              }`}
                              title={
                                q.convertedInvoiceNo
                                  ? `Open Sales Invoice ${q.convertedInvoiceNo}`
                                  : 'Convert Quotation to Sales Invoice'
                              }
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>{q.convertedInvoiceNo ? 'Invoice' : 'Convert'}</span>
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTarget(q)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition"
                              title="Delete Quotation"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* QUOTATION BUILDER MODAL */}
      {builderOpen && (
        <QuotationBuilderModal
          initialQuotation={editingQuotation}
          initialCategory={builderCategory}
          onClose={() => {
            setBuilderOpen(false);
            setEditingQuotation(null);
          }}
          onSaved={(savedQ) => {
            setBuilderOpen(false);
            setEditingQuotation(null);
            setAutoPrintDoc(false);
            setViewingQuotation(savedQ);
            setToast({
              type: 'success',
              text: `Quotation ${savedQ.quotationNumber} saved & PDF generated.`,
            });
          }}
        />
      )}

      {/* QUOTATION DOCUMENT & PDF MODAL */}
      {viewingQuotation && (
        <QuotationDocumentModal
          quotation={viewingQuotation}
          autoPrintOnMount={autoPrintDoc}
          onClose={() => {
            setViewingQuotation(null);
            setAutoPrintDoc(false);
          }}
          onEditQuotation={(q) => {
            setViewingQuotation(null);
            setEditingQuotation(q);
            setBuilderCategory(q.category);
            setBuilderOpen(true);
          }}
          onConvertToInvoice={handleConvertRequest}
        />
      )}

      {/* SALES INVOICE MODAL (Opened upon Conversion) */}
      {invoiceOrder && (
        <SalesInvoiceModal
          order={invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
        />
      )}

      {/* CONVERT TO SALES INVOICE CONFIRMATION MODAL */}
      {confirmConvertTarget && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center gap-2.5 text-amber-300 font-bold text-sm">
              <ArrowRightLeft className="w-5 h-5" />
              <span>Convert Quotation to Sales Invoice?</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              This will convert <strong className="font-mono text-white">{confirmConvertTarget.quotationNumber}</strong> for{' '}
              <strong>{confirmConvertTarget.customerName}</strong> ({formatBDT(confirmConvertTarget.grandTotal)}) into an official Order &amp; Sales Invoice, update inventory stock for catalog items, and permanently link the quotation to the invoice.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmConvertTarget(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConversion}
                className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold"
              >
                Confirm &amp; Create Sales Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE QUOTATION CONFIRMATION MODAL */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center gap-2.5 text-rose-400 font-bold text-sm">
              <Trash2 className="w-5 h-5" />
              <span>Delete Quotation {confirmDeleteTarget.quotationNumber}?</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Are you sure you want to permanently remove quotation{' '}
              <strong className="font-mono text-white">{confirmDeleteTarget.quotationNumber}</strong> for{' '}
              <strong>{confirmDeleteTarget.customerName}</strong>?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const num = confirmDeleteTarget.quotationNumber;
                  deleteQuotation(confirmDeleteTarget.id);
                  setConfirmDeleteTarget(null);
                  setToast({ type: 'success', text: `Deleted quotation ${num}.` });
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
      {/* BRAND DESKTOP MODEL DATABASE MANAGER MODAL */}
      {modelsManagerOpen && (
        <BrandDesktopModelsModal onClose={() => setModelsManagerOpen(false)} />
      )}
    </div>
  );
};
