import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowRight, Ban, CheckCircle2, CirclePlay, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import { API_URL } from '../services/api';

const BILLPORT_URL = import.meta.env.VITE_BILLPORT_URL || 'http://localhost:4001';

async function billPortRequest(path, options = {}) {
  const response = await fetch(`${BILLPORT_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `BillPort request failed (${response.status})`);
  return data;
}

const scenarios = [
  { number: '01', title: 'Branch data scope', description: 'Use Aisha’s deal ID while signed in as Ben; expect 404. Sign in as Diego and expect 200.', page: 'Deals', action: 'Open deals' },
  { number: '02', title: 'Sequential approval', description: 'A 30% discount creates manager then finance steps. Try finance first for 409, approve as manager, then finance to win the deal.', page: 'Approvals', action: 'Open approvals' },
  { number: '03', title: 'Change the chain', description: 'In Settings, add admin to the 25–40% band. The next 30% request should show three approval steps.', page: 'Settings', action: 'Open settings' },
  { number: '04', title: 'Live deal chat', description: 'Open the same deal as two participants. Messages arrive live; a user outside the thread cannot join or receive them.', page: 'Messages', action: 'Open messages' }
];

export default function AcceptanceLab({ invoices, integrationLogs, onNavigate, onRefresh, notify, canManageConfig, canTestBilling }) {
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [billPortStatus, setBillPortStatus] = useState(null);
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState('');
  const [scopeDealId, setScopeDealId] = useState('');
  const [scopeResult, setScopeResult] = useState(null);
  const [lastAction, setLastAction] = useState(null);

  const selectedInvoice = invoices.find((invoice) => invoice._id === selectedInvoiceId) || invoices.find((invoice) => invoice.externalId);
  const externalId = selectedInvoice?.externalId;
  const replayEvents = lastAction?.name === 'replay'
    ? (integrationLogs || []).filter((log) => log.payload?.eventId === lastAction.result.eventId)
    : [];

  const refreshStatus = useCallback(async () => {
    try {
      const [status, integration] = await Promise.all([
        billPortRequest('/admin/status'),
        fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/billing/integration-status`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('dealdesk_token') || ''}` }
        }).then(async (response) => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Could not load integration settings');
          return data;
        })
      ]);
      setBillPortStatus(status);
      setSettings(integration);
    } catch (error) {
      notify(error.message, 'error');
    }
  }, [notify]);

  useEffect(() => { if (canTestBilling) refreshStatus(); }, [canTestBilling, refreshStatus]);

  async function runAction(name, path, body) {
    setBusy(name);
    try {
      const result = await billPortRequest(path, body ? { method: 'POST', body: JSON.stringify(body) } : {});
      setLastAction({ name, result });
      notify(result.message || `Scenario action completed (${result.webhookStatus ? `HTTP ${result.webhookStatus}` : 'success'}).`, result.rejected === false ? 'error' : 'success');
      await refreshStatus();
      await onRefresh();
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setBusy('');
    }
  }

  async function setBillingAvailability(available) {
    await runAction(available ? 'billing-up' : 'billing-down', '/admin/billing/availability', { available });
  }

  async function checkDealScope() {
    if (!scopeDealId.trim()) return;
    setBusy('scope-check');
    setScopeResult(null);
    try {
      const response = await fetch(`${API_URL}/deals/${encodeURIComponent(scopeDealId.trim())}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('dealdesk_token') || ''}` }
      });
      const body = await response.json().catch(() => ({}));
      const result = { status: response.status, message: response.ok ? 'Deal is visible to this account.' : (body.error || body.message || 'Request denied.') };
      setScopeResult(result);
      notify(`Deal lookup returned HTTP ${response.status}.`, response.ok || response.status === 404 ? 'info' : 'error');
    } catch (error) {
      setScopeResult({ status: 'Network error', message: error.message });
      notify(error.message, 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="acceptance-lab">
      <div className="invoice-heading-row">
        <div><span className="eyebrow">Scenario walkthrough</span><h2>Acceptance lab</h2><p>Run the assignment scenarios from the client and inspect results in Invoices → Integration activity.</p></div>
        {canTestBilling && <button className="secondary-button" onClick={refreshStatus} disabled={Boolean(busy)}><RefreshCw size={15} className={busy ? 'spinning' : ''} /> Refresh status</button>}
      </div>

      {lastAction && <div className="acceptance-result" role="status"><strong>Last test result</strong>{lastAction.name === 'replay' ? <span>Event {lastAction.result.eventId}: {replayEvents.filter((log) => log.outcome === 'processed').length} processed, {replayEvents.filter((log) => log.outcome === 'ignored_duplicate').length} duplicates ignored.</span> : lastAction.name === 'tampered' ? <span>Webhook returned HTTP {lastAction.result.webhookStatus}; rejected: {String(lastAction.result.rejected)}.</span> : lastAction.name === 'out-of-order' ? <span>Sent sequence {lastAction.result.sequence}; current sequence is {lastAction.result.currentSequence}.</span> : <span>{JSON.stringify(lastAction.result)}</span>}</div>}

      <div className="acceptance-grid">
        {scenarios.map((scenario) => (
          <article className="panel acceptance-card" key={scenario.number}>
            <div className="acceptance-card-top"><span className="acceptance-number">{scenario.number}</span><ArrowRight size={17} /></div>
            <h3>{scenario.title}</h3><p>{scenario.description}</p>
            {scenario.number === '01' && <div className="acceptance-scope-check"><label htmlFor="scope-deal-id">Deal ID to check under this account</label><div><input id="scope-deal-id" value={scopeDealId} onChange={(event) => setScopeDealId(event.target.value)} placeholder="Paste a deal ID" /><button className="secondary-button" disabled={!scopeDealId.trim() || Boolean(busy)} onClick={checkDealScope}>{busy === 'scope-check' ? 'Checking…' : 'Check access'}</button></div>{scopeResult && <span className="acceptance-scope-result">HTTP {scopeResult.status}: {scopeResult.message}</span>}</div>}
            <button className="secondary-button" onClick={() => onNavigate(scenario.page)} disabled={scenario.page === 'Settings' && !canManageConfig}>{scenario.page === 'Settings' && !canManageConfig ? 'Admin login required' : scenario.action}</button>
          </article>
        ))}
      </div>

      {canTestBilling ? <section className="panel acceptance-integration">
        <div className="panel-header"><div><span className="eyebrow">Scenarios 05–09</span><h3>BillPort fault controls</h3><p className="panel-subtitle">These controls affect the local fake BillPort service.</p></div><span className={`status-badge ${billPortStatus?.billingAvailable ? 'paid' : 'failed'}`}>{billPortStatus ? (billPortStatus.billingAvailable ? 'Billing online' : 'Billing unavailable') : 'Checking…'}</span></div>

        <div className="acceptance-controls-row"><div><strong>05 · Stop and restore billing</strong><p>Convert an open deal while billing is unavailable. Local sale/invoice creation continues; restore BillPort and wait for its scheduled retry.</p></div><div className="acceptance-button-group"><button className="danger-button" disabled={Boolean(busy) || billPortStatus?.billingAvailable === false} onClick={() => setBillingAvailability(false)}><WifiOff size={15} /> Stop billing</button><button className="primary-button" disabled={Boolean(busy) || billPortStatus?.billingAvailable === true} onClick={() => setBillingAvailability(true)}><CirclePlay size={15} /> Restore billing</button><button className="secondary-button" onClick={() => onNavigate('Deals')}>Open deals</button></div></div>

        <div className="acceptance-controls-row"><div><strong>Webhook target invoice</strong><p>Replay, stale-event, and tampered-body scenarios use this invoice’s BillPort external ID.</p></div><select className="acceptance-invoice-select" value={selectedInvoiceId || selectedInvoice?._id || ''} onChange={(event) => setSelectedInvoiceId(event.target.value)}><option value="">Select an invoice</option>{invoices.filter((invoice) => invoice.externalId).map((invoice) => <option key={invoice._id} value={invoice._id}>{invoice.dealId?.title || invoice.externalId} · {invoice.status}</option>)}</select></div>

        <div className="acceptance-controls-row"><div><strong>06 · Replay duplicate webhook</strong><p>Send one event ID three times; check for two ignored-duplicate log entries.</p></div><button className="secondary-button" disabled={!externalId || Boolean(busy)} onClick={() => runAction('replay', `/admin/webhooks/${encodeURIComponent(externalId)}/replay`, { deliveries: 3 })}><RotateCcw size={15} /> Replay 3×</button></div>

        <div className="acceptance-controls-row"><div><strong>07 · Send stale VIEWED after PAID</strong><p>Use a paid invoice. The older sequence must leave it paid.</p></div><button className="secondary-button" disabled={!externalId || selectedInvoice?.status !== 'paid' || Boolean(busy)} onClick={() => runAction('out-of-order', `/admin/webhooks/${encodeURIComponent(externalId)}/out-of-order`, {})}><Activity size={15} /> Send stale event</button></div>

        <div className="acceptance-controls-row"><div><strong>08 · Tamper with a webhook body</strong><p>BillPort signs one body, changes its status, and sends the mismatched bytes; DealDesk should return 401.</p></div><button className="secondary-button" disabled={!externalId || Boolean(busy)} onClick={() => runAction('tampered', `/admin/webhooks/${encodeURIComponent(externalId)}/tampered`, {})}><ShieldAlert size={15} /> Send tampered event</button></div>

        <div className="acceptance-controls-row"><div><strong>09 · Block and restore webhooks</strong><p>Block callbacks, wait past the stale threshold, then restore them. Reconciliation should repair the invoice from BillPort’s current status.</p></div><div className="acceptance-button-group"><button className="danger-button" disabled={Boolean(busy) || billPortStatus?.webhookBlocked} onClick={() => runAction('webhooks-block', '/admin/webhooks/block', {})}><Ban size={15} /> Block callbacks</button><button className="primary-button" disabled={Boolean(busy) || !billPortStatus?.webhookBlocked} onClick={() => runAction('webhooks-unblock', '/admin/webhooks/unblock', {})}><ShieldCheck size={15} /> Restore callbacks</button></div></div>

        <div className="acceptance-reconcile-note"><CheckCircle2 size={17} /><span>Reconciliation threshold: {settings ? `${Math.round(settings.reconcileAfterMs / 1000)}s` : 'loading'} · poll interval: {settings ? `${Math.round(settings.reconcileIntervalMs / 1000)}s` : 'loading'}</span></div>
      </section> : <section className="panel acceptance-integration"><h3>Scenarios 05–09</h3><p className="panel-subtitle">BillPort controls are available to finance and admin accounts.</p><div className="acceptance-locked-list"><p><strong>05 · Outage recovery</strong> Stop billing, convert a deal, then restore service and watch the invoice retry.</p><p><strong>06 · Duplicate webhook</strong> Replay one event three times; expect two duplicate audit entries.</p><p><strong>07 · Stale webhook</strong> Send VIEWED after PAID; the invoice must remain paid.</p><p><strong>08 · Invalid signature</strong> Tamper with a webhook body; DealDesk should reject it with 401.</p><p><strong>09 · Reconciliation</strong> Block callbacks and confirm DealDesk repairs status from BillPort after the stale threshold.</p></div></section>}
    </div>
  );
}
