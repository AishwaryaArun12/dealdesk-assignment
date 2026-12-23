import { motion } from 'framer-motion';
import { RefreshCw, RotateCcw, Ban, ExternalLink, ReceiptText, CircleDollarSign, Clock3, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';

const statusMeta = {
  pending: { label: 'Pending', icon: Clock3, color: 'amber' },
  sent: { label: 'Sent', icon: ExternalLink, color: 'blue' },
  viewed: { label: 'Viewed', icon: ReceiptText, color: 'purple' },
  paid: { label: 'Paid', icon: CheckCircle2, color: 'green' },
  failed: { label: 'Failed', icon: Ban, color: 'red' },
  cancelled: { label: 'Cancelled', icon: Ban, color: 'gray' }
};

export default function InvoicesPage({ invoices, loading, user, onRefresh, onRetry, onCancel, money }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => invoices.filter((invoice) => {
    const matchesFilter = filter === 'all' || invoice.status === filter;
    const haystack = `${invoice.dealId?.title || ''} ${invoice.dealId?.customerId?.name || ''} ${invoice.externalId || ''}`.toLowerCase();
    return matchesFilter && haystack.includes(query.toLowerCase());
  }), [invoices, filter, query]);

  const counts = useMemo(() => ({
    total: invoices.length,
    paid: invoices.filter((invoice) => invoice.status === 'paid').length,
    pending: invoices.filter((invoice) => ['pending', 'sent', 'viewed'].includes(invoice.status)).length,
    failed: invoices.filter((invoice) => invoice.status === 'failed').length
  }), [invoices]);

  return (
    <div className="invoices-page">
      <div className="invoice-heading-row">
        <div><span className="eyebrow">Billing workspace</span><h2>Invoices</h2><p>Monitor BillPort sync status and external delivery.</p></div>
        <button className="secondary-button refresh-button" onClick={onRefresh} disabled={loading}><RefreshCw size={15} className={loading ? 'spinning' : ''} /> Refresh</button>
      </div>

      <div className="invoice-stats">
        <div className="invoice-stat"><div className="invoice-stat-icon blue"><ReceiptText size={18} /></div><div><span>Total invoices</span><strong>{counts.total}</strong></div></div>
        <div className="invoice-stat"><div className="invoice-stat-icon green"><CircleDollarSign size={18} /></div><div><span>Paid</span><strong>{counts.paid}</strong></div></div>
        <div className="invoice-stat"><div className="invoice-stat-icon purple"><Clock3 size={18} /></div><div><span>In progress</span><strong>{counts.pending}</strong></div></div>
        <div className="invoice-stat"><div className="invoice-stat-icon red"><Ban size={18} /></div><div><span>Failed</span><strong>{counts.failed}</strong></div></div>
      </div>

      <div className="invoice-toolbar">
        <div className="invoice-filters">
          {['all', 'pending', 'sent', 'viewed', 'paid', 'failed', 'cancelled'].map((status) => (
            <button key={status} className={filter === status ? 'active' : ''} onClick={() => setFilter(status)}>{status === 'all' ? 'All' : status}</button>
          ))}
        </div>
        <input className="invoice-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search deal, customer or external ID" />
      </div>

      {loading ? <div className="invoice-loading"><RefreshCw size={22} className="spinning" /><span>Loading invoices...</span></div> : filtered.length === 0 ? <div className="empty-state invoice-empty"><ReceiptText size={28} /><strong>No invoices found</strong><span>Try another status or search term.</span></div> : (
        <div className="invoice-list scroll-list">
          {filtered.map((invoice, index) => {
            const meta = statusMeta[invoice.status] || statusMeta.pending;
            const StatusIcon = meta.icon;
            return (
              <motion.article className="invoice-card" key={invoice._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.035, 0.2) }}>
                <div className="invoice-card-main">
                  <div className={`invoice-status-icon ${meta.color}`}><StatusIcon size={20} /></div>
                  <div className="invoice-copy"><div className="invoice-title-line"><h3>{invoice.dealId?.title || 'Unknown Deal'}</h3><span className={`status-badge ${invoice.status}`}>{meta.label}</span></div><div className="invoice-meta"><span>{invoice.dealId?.customerId?.name || 'Unknown customer'}</span><span>•</span><span>Created {new Date(invoice.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div></div>
                </div>
                <div className="invoice-card-value"><span>Invoice amount</span><strong>{money(invoice.dealId?.amount || 0)}</strong>{invoice.discountPercentage != null && <small>{invoice.dealId?.discountPercentage || 0}% discount</small>}</div>
                <div className="invoice-card-actions">
                  {invoice.externalId && <code title="BillPort external ID">{invoice.externalId}</code>}
                  {invoice.status === 'failed' && user?.permissions?.includes('invoice.issue') && <button className="secondary-button" onClick={() => onRetry(invoice._id)}><RotateCcw size={15} /> Retry</button>}
                  {!['paid', 'cancelled'].includes(invoice.status) && user?.permissions?.includes('invoice.cancel') && <button className="danger-button" onClick={() => onCancel(invoice._id)}><Ban size={15} /> Cancel</button>}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
