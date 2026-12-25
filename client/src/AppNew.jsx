import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { motion } from 'framer-motion';
import { RefreshCw } from 'lucide-react';
import './App.css';
import { API_URL, apiRequest, getAuthToken, getAuthUser, setAuthToken, setAuthUser } from './services/api';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import LoginPage from './components/LoginPage';
import CreateDealModal from './components/CreateDealModal';
import DiscountRequestCard from './components/DiscountRequestCard';
import InvoicesPage from './components/InvoicesPage';
import NotificationsPage from './components/NotificationsPage';
import ChatPanel from './components/ChatPanel';
import Toast from './components/Toast';
import ApprovalRemarksModal from './components/ApprovalRemarksModal';
import ConfirmActionModal from './components/ConfirmActionModal';
import AcceptanceLab from './components/AcceptanceLab';

const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0));

export default function AppNew() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [token, setToken] = useState(() => getAuthToken() || ''); const [user, setUser] = useState(() => getAuthUser());
  const [activePage, setActivePage] = useState('Dashboard'); const [darkMode, setDarkMode] = useState(() => localStorage.getItem('dealdesk_theme') === 'dark');
  const [searchQuery, setSearchQuery] = useState(''); const [deals, setDeals] = useState([]); const [selectedDeal, setSelectedDeal] = useState(null);
  const [approvalHistory, setApprovalHistory] = useState([]);
  const selectedDealRef = useRef(null); const [messages, setMessages] = useState([]); const [chatInput, setChatInput] = useState('');
  const [socket, setSocket] = useState(null); const [notifications, setNotifications] = useState([]); const [approvals, setApprovals] = useState([]);
  const [invoices, setInvoices] = useState([]); const [integrationLogs, setIntegrationLogs] = useState([]); const [approvalConfig, setApprovalConfig] = useState([]); const [roles, setRoles] = useState([]); const [chatThreads, setChatThreads] = useState([]);
  const [showCreateDeal, setShowCreateDeal] = useState(false); const [dealOptions, setDealOptions] = useState({ customers: [], products: [] });
  const [editingDeal, setEditingDeal] = useState(false);
  const [newDeal, setNewDeal] = useState({ title: '', customerId: '', productId: '', amount: '' }); const [creating, setCreating] = useState(false);
  const [discount, setDiscount] = useState(''); const [discountLoading, setDiscountLoading] = useState(false); const [loading, setLoading] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [onlineByThread, setOnlineByThread] = useState({});
  const [typingByThread, setTypingByThread] = useState({});
  const [threadAccessByDeal, setThreadAccessByDeal] = useState({});
  const [toast, setToast] = useState(null);
  const [approvalDecision, setApprovalDecision] = useState(null);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const socketRef = useRef(null);
  const typingTimersRef = useRef(new Map());
  const activePageRef = useRef(activePage);
  const userRef = useRef(user);
  activePageRef.current = activePage;
  userRef.current = user;

  const notify = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => { document.documentElement.classList.toggle('dark', darkMode); localStorage.setItem('dealdesk_theme', darkMode ? 'dark' : 'light'); }, [darkMode]);
  useEffect(() => {
    if (!token) return;
    fetchDeals(token);
    initSocket(token);

    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);
  useEffect(() => { if (token && activePage === 'Approvals' && user?.permissions?.includes('discount.approve')) fetchApprovals(); if (token && (activePage === 'Invoices' || (activePage === 'Acceptance Lab' && user?.permissions?.includes('invoice.issue')))) fetchInvoices(); if (token && activePage === 'Messages') fetchThreads(); if (token && activePage === 'Settings') fetchConfig(); }, [activePage, token, user]);
  useEffect(() => {
    if (!notifications.length) return;
    const latest = notifications[0];
    if (latest?.type === 'DISCOUNT_REQUEST' || latest?.type === 'APPROVAL_UPDATE') {
      if (activePage === 'Approvals') fetchApprovals();
      fetchDeals();
    }
    if (latest?.type === 'INVOICE_STATUS') {
      fetchInvoices();
      fetchDeals();
    }
  }, [notifications, activePage]);

  async function handleLogin(event) { event.preventDefault(); try { const data = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }); setAuthToken(data.token); setAuthUser(data.user); setToken(data.token); setUser(data.user); initSocket(data.token); fetchDeals(data.token); } catch (error) { notify(error.message, 'error'); } }
  function dedupeMessages(items) {
    const seen = new Set();
    return items.filter((message) => {
      const senderId = String(message.senderId?._id || message.senderId || '');
      const key = message._id
        ? String(message._id)
        : `${senderId}:${message.message}:${message.createdAt || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function initSocket(jwtToken) {
    socketRef.current?.disconnect();

    const nextSocket = io(API_URL, { auth: { token: jwtToken } });
    socketRef.current = nextSocket;

    nextSocket.on('system_notification', (item) => {
      setNotifications((items) => {
        const duplicate = items.some((existing) =>
          existing.type === item.type &&
          existing.message === item.message &&
          existing.dealId === item.dealId &&
          existing.invoiceId === item.invoiceId
        );
        return duplicate ? items : [item, ...items];
      });
    });

    nextSocket.on('new_message', (item) => {
      const dealId = String(item.dealId);
      const senderId = String(item.message?.senderId?._id || item.message?.senderId || '');
      const currentUserId = String(userRef.current?._id || userRef.current?.id || '');
      const isCurrentThread = dealId === String(selectedDealRef.current?._id || '');
      const isChatVisible = isCurrentThread && ['Deals', 'Messages'].includes(activePageRef.current);

      setChatThreads((threads) => threads.map((thread) => thread.dealId === dealId ? {
        ...thread,
        lastMessage: {
          text: item.message?.message || '',
          sender: item.message?.senderId?.name || 'User',
          createdAt: item.message?.createdAt
        },
        unread: senderId !== currentUserId && !isChatVisible ? Number(thread.unread || 0) + 1 : thread.unread
      } : thread));

      if (isCurrentThread) {
        setMessages((items) => dedupeMessages([...items, item.message]));
      }

      if (senderId !== currentUserId && isChatVisible) {
        nextSocket.emit('mark_read', { dealId });
      }
    });

    nextSocket.on('thread_read', () => fetchThreads());

    nextSocket.on('read_receipt', ({ dealId, readerId, messageIds }) => {
      if (String(dealId) !== String(selectedDealRef.current?._id || '')) return;
      const readIds = new Set((messageIds || []).map(String));
      setMessages((items) => items.map((message) => readIds.has(String(message._id))
        ? { ...message, readBy: [...(message.readBy || []).map((id) => String(id?._id || id)), String(readerId)] }
        : message));
    });

    nextSocket.on('presence_snapshot', ({ dealId, onlineUserIds }) => {
      setOnlineByThread((current) => ({ ...current, [String(dealId)]: (onlineUserIds || []).map(String) }));
    });

    nextSocket.on('thread_access', ({ dealId, isParticipant }) => {
      setThreadAccessByDeal((current) => ({ ...current, [String(dealId)]: Boolean(isParticipant) }));
    });

    nextSocket.on('presence_update', ({ dealId, userId, online }) => {
      setOnlineByThread((current) => {
        const existing = new Set(current[String(dealId)] || []);
        if (online) existing.add(String(userId));
        else existing.delete(String(userId));
        return { ...current, [String(dealId)]: [...existing] };
      });
    });

    nextSocket.on('typing_update', ({ dealId, userId, name, isTyping }) => {
      const key = `${String(dealId)}:${String(userId)}`;
      const existingTimer = typingTimersRef.current.get(key);
      if (existingTimer) window.clearTimeout(existingTimer);

      setTypingByThread((current) => {
        const threadUsers = new Map((current[String(dealId)] || []).map((person) => [person.id, person]));
        if (isTyping) threadUsers.set(String(userId), { id: String(userId), name });
        else threadUsers.delete(String(userId));
        return { ...current, [String(dealId)]: [...threadUsers.values()] };
      });

      if (isTyping) {
        const timer = window.setTimeout(() => {
          setTypingByThread((current) => ({
            ...current,
            [String(dealId)]: (current[String(dealId)] || []).filter((person) => person.id !== String(userId))
          }));
          typingTimersRef.current.delete(key);
        }, 2500);
        typingTimersRef.current.set(key, timer);
      } else {
        typingTimersRef.current.delete(key);
      }
    });

    nextSocket.on('disconnect', () => {
      setOnlineByThread({});
      setTypingByThread({});
      setThreadAccessByDeal({});
      typingTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      typingTimersRef.current.clear();
    });

    nextSocket.on('message_history', (item) => {
      if (String(item.dealId) === String(selectedDealRef.current?._id)) {
        setMessages(dedupeMessages(item.messages));
      }
    });

    setSocket(nextSocket);
  }
  async function fetchDeals(jwtToken = token) { setLoading(true); try { const response = await fetch(`${API_URL}/deals`, { headers: { Authorization: `Bearer ${jwtToken}` } }); const data = await response.json(); if (!response.ok) throw new Error(data.error || data.message || 'Unable to load deals'); setDeals(data); } catch (error) { notify(error.message, 'error'); } finally { setLoading(false); } }
  async function fetchApprovals() { setApprovals([]); setApprovalsLoading(true); try { setApprovals(await apiRequest('/approvals/pending')); } catch (error) { notify(error.message, 'error'); } finally { setApprovalsLoading(false); } }
  async function fetchInvoices() { setInvoiceLoading(true); try { const results = await Promise.all([apiRequest('/api/billing/invoices'), user?.permissions?.includes('invoice.issue') ? apiRequest('/api/billing/integration-logs') : Promise.resolve([])]); setInvoices(results[0]); setIntegrationLogs(results[1]); } catch (error) { notify(error.message, 'error'); } finally { setInvoiceLoading(false); } }
  async function fetchThreads() { try { setChatThreads(await apiRequest('/chat/threads')); } catch (error) { notify(error.message, 'error'); } }
  async function fetchConfig() { try { const [bands, roleData] = await Promise.all([apiRequest('/approvals/config'), apiRequest('/approvals/roles')]); setApprovalConfig(bands); setRoles(roleData); } catch (error) { notify(error.message, 'error'); } }
  async function saveConfig() {
    try {
      const result = await apiRequest('/approvals/config', {
        method: 'PUT',
        body: JSON.stringify({ bands: approvalConfig.map(({ minDiscount, maxDiscount, approverRoles }) => ({ minDiscount, maxDiscount, approverRoles })) })
      });
      setApprovalConfig(result.bands || approvalConfig);
      notify('Approval configuration saved.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  }
  async function saveRoles() {
    try {
      const result = await apiRequest('/approvals/roles', {
        method: 'PUT',
        body: JSON.stringify({ roles: roles.map(({ name, permissions, dataScope }) => ({ name, permissions, dataScope })) })
      });
      setRoles(result.roles || roles);
      notify('Roles and permissions saved.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  }
  async function selectDeal(deal) { selectedDealRef.current = deal; setSelectedDeal(deal); setMessages([]); socketRef.current?.emit('join_thread', { dealId: deal._id }); try { const detail = await apiRequest(`/deals/${deal._id}`); setSelectedDeal(detail.deal); setApprovalHistory(detail.history || []); } catch (error) { setApprovalHistory([]); notify(error.message, 'error'); } }
  function setChatTyping(isTyping, dealId = selectedDealRef.current?._id) { if (socketRef.current && dealId) socketRef.current.emit('typing', { dealId, isTyping }); }
  function sendMessage(event) { event.preventDefault(); if (!socketRef.current || !selectedDeal || !chatInput.trim()) return; setChatTyping(false); socketRef.current.emit('send_message', { dealId: selectedDeal._id, message: chatInput }); setChatInput(''); }
  async function openCreateDeal() { try { setDealOptions(await apiRequest('/deals/options')); setEditingDeal(false); setNewDeal({ title: '', customerId: '', productId: '', amount: '' }); setShowCreateDeal(true); } catch (error) { notify(error.message, 'error'); } }
  async function openEditDeal(deal) { try { setDealOptions(await apiRequest('/deals/options')); setEditingDeal(true); setNewDeal({ title: deal.title, customerId: deal.customerId?._id || deal.customerId, productId: deal.productId?._id || deal.productId, amount: deal.amount }); setShowCreateDeal(true); } catch (error) { notify(error.message, 'error'); } }
  async function submitDeal(event) { event.preventDefault(); setCreating(true); try { if (editingDeal && selectedDeal) { await apiRequest(`/deals/${selectedDeal._id}`, { method: 'PUT', body: JSON.stringify({ ...newDeal, amount: Number(newDeal.amount) }) }); } else { await apiRequest('/deals', { method: 'POST', body: JSON.stringify({ ...newDeal, amount: Number(newDeal.amount) }) }); } setNewDeal({ title: '', customerId: '', productId: '', amount: '' }); setShowCreateDeal(false); notify(editingDeal ? 'Deal updated.' : 'Deal created.', 'success'); await fetchDeals(); if (editingDeal) { const updated = await apiRequest(`/deals/${selectedDeal._id}`); setSelectedDeal(updated.deal); } } catch (error) { notify(error.message, 'error'); } finally { setCreating(false); } }
  async function submitDiscount(event) { event.preventDefault(); if (!selectedDeal || !discount) return; setDiscountLoading(true); try { const result = await apiRequest(`/deals/${selectedDeal._id}/discount-request`, { method: 'POST', body: JSON.stringify({ discountPercentage: Number(discount) }) }); setDiscount(''); notify(result.message || 'Discount request submitted.', 'success'); await fetchDeals(); } catch (error) { notify(error.message, 'error'); } finally { setDiscountLoading(false); } }
  async function retryInvoice(invoiceId) { try { const result = await apiRequest(`/api/billing/invoices/${invoiceId}/retry`, { method: 'POST' }); notify(result.message || 'Invoice push scheduled.', 'success'); await fetchInvoices(); } catch (error) { notify(error.message, 'error'); } }
  function cancelInvoice(invoice) { setConfirmAction({ invoiceId: invoice._id, title: 'Cancel this invoice?', message: `This will stop further processing for ${invoice.dealId?.title || 'this deal'}.` }); }
  async function confirmCancelInvoice() {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      const result = await apiRequest(`/api/billing/invoices/${confirmAction.invoiceId}/cancel`, { method: 'POST' });
      setConfirmAction(null);
      notify(result.message || 'Invoice cancelled.', 'success');
      await fetchInvoices();
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setConfirmBusy(false);
    }
  }
  async function submitApprovalDecision(remarks) {
    if (!approvalDecision) return;
    setDecisionBusy(true);
    try {
      const result = await apiRequest(`/approvals/${approvalDecision.approvalId}/${approvalDecision.action}`, { method: 'POST', body: JSON.stringify({ remarks }) });
      setApprovalDecision(null);
      notify(result.message || (approvalDecision.action === 'approve' ? 'Approval saved.' : 'Request rejected.'), 'success');
      await fetchApprovals();
      await fetchDeals();
    } catch (error) {
      setApprovalDecision(null);
      notify(error.message, 'error');
    } finally {
      setDecisionBusy(false);
    }
  }
  function logout() { socketRef.current?.disconnect(); socketRef.current = null; setSocket(null); setAuthToken(null); setAuthUser(null); setToken(''); setUser(null); setDeals([]); setActivePage('Dashboard'); }

  if (!token) return <><LoginPage email={email} password={password} setEmail={setEmail} setPassword={setPassword} onSubmit={handleLogin} /><Toast toast={toast} onDismiss={() => setToast(null)} /></>;

  const filteredDeals = deals.filter((deal) => [deal.title, deal.customerId?.name, deal.status].filter(Boolean).join(' ').toLowerCase().includes(searchQuery.toLowerCase()));
  const openDeals = deals.filter((deal) => deal.status === 'open').length; const pendingDeals = deals.filter((deal) => deal.status === 'pending_approval').length; const wonDeals = deals.filter((deal) => deal.status === 'won').length;

  return (
    <div className="app-layout">
      <Sidebar activePage={activePage} setActivePage={setActivePage} user={user} onLogout={logout} />
      <main className="main-area">
        <Topbar
          activePage={activePage}
          user={user}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
          deals={deals}
          onSelectDeal={(deal) => {
            selectDeal(deal);
            setActivePage('Deals');
          }}
        />
        <section className="content">
          {activePage === 'Dashboard' && <>
            <motion.div className="welcome-section" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><h2>Welcome back, {user?.name}</h2><p>Here's what's happening with your sales workspace.</p></motion.div>
            {loading ? <div className="panel dashboard-loading loading-state" role="status"><RefreshCw size={19} className="spinning" /><span>Loading dashboard data…</span></div> : <>
              <div className="stats-grid">{[['Total Deals', deals.length], ['Open Deals', openDeals], ['Pending Approvals', pendingDeals], ['Won Deals', wonDeals]].map(([label, value]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>)}</div>
              <div className="dashboard-grid"><div className="panel"><div className="panel-header"><h3>Recent Deals</h3><button className="primary-button" onClick={() => setActivePage('Deals')}>View all</button></div>{deals.length === 0 ? <div className="empty-state">No deals yet.</div> : <ul className="deal-list scroll-list">{deals.slice(0, 8).map((deal) => <li key={deal._id} className="deal-row" onClick={() => { selectDeal(deal); setActivePage('Deals'); }}><div><div className="deal-title">{deal.title}</div><div className="deal-meta">{deal.customerId?.name}</div></div><div style={{ textAlign: 'right' }}><div className="deal-amount">{money(deal.amount)}</div><span className="status-badge">{deal.status?.replace('_', ' ')}</span></div></li>)}</ul>}</div>
              <div className="panel"><div className="panel-header"><h3>Pipeline Overview</h3></div><div className="stat-label">Total deal value</div><div className="stat-value">{money(deals.reduce((sum, deal) => sum + Number(deal.amount || 0), 0))}</div></div></div>
            </>}
          </>}

          {activePage === 'Deals' && <div className="panel">
            <div className="panel-header deals-panel-header"><div><h3>All Deals</h3><p className="panel-subtitle">Manage opportunities and discount requests</p></div><div className="deals-header-actions"><span className="status-badge">{filteredDeals.length} deals</span>{user?.permissions?.includes('deal.edit') && <button className="primary-button" onClick={openCreateDeal}>+ Create Deal</button>}</div></div>
            <CreateDealModal open={showCreateDeal} options={dealOptions} value={newDeal} onChange={setNewDeal} onSubmit={submitDeal} onClose={() => setShowCreateDeal(false)} loading={creating} formatCurrency={money} editing={editingDeal} />
            {loading ? <div className="empty-state">Loading deals...</div> : filteredDeals.length === 0 ? <div className="empty-state">No deals found.</div> : <ul className="deal-list scroll-list">{filteredDeals.map((deal) => <li key={deal._id} className="deal-row" onClick={() => selectDeal(deal)}><div><div className="deal-title">{deal.title}</div><div className="deal-meta">{deal.customerId?.name || 'Customer not available'}</div><div className="deal-id-copy" title="Copy this ID into Acceptance Lab under another account">Deal ID: <code>{deal._id}</code></div></div><div style={{ textAlign: 'right' }}><div className="deal-amount">{money(deal.amount)}</div><span className="status-badge">{deal.status?.replace('_', ' ')}</span></div></li>)}</ul>}
            {selectedDeal && <div className="deal-chat-section" style={{ marginTop: 20 }}>{selectedDeal.status === 'open' && user?.permissions?.includes('deal.edit') && <button className="secondary-button" onClick={() => openEditDeal(selectedDeal)}>Edit deal</button>}{selectedDeal.status === 'open' && String(selectedDeal.ownerId?._id || selectedDeal.ownerId) === String(user?._id || user?.id) && <DiscountRequestCard deal={selectedDeal} value={discount} onChange={setDiscount} onSubmit={submitDiscount} loading={discountLoading} formatCurrency={money} />}<ChatPanel deal={selectedDeal} messages={messages} value={chatInput} onChange={setChatInput} onTyping={setChatTyping} typingUsers={typingByThread[String(selectedDeal._id)] || []} onlineUserIds={onlineByThread[String(selectedDeal._id)] || []} threadParticipant={threadAccessByDeal[String(selectedDeal._id)]} onSubmit={sendMessage} user={user} compact />{approvalHistory.length > 0 && <div className="panel" style={{ marginTop: 16 }}><h3>Approval history</h3><div className="scroll-list">{approvalHistory.map((event) => <div className="deal-row" key={event._id}><div><strong>Step {event.step} · {event.approverRole}</strong><div className="deal-meta">{event.remarks || 'No remarks'}</div></div><div style={{ textAlign: 'right' }}><span className={`status-badge ${event.action}`}>{event.action}</span><div className="deal-meta">{new Date(event.createdAt).toLocaleString()}</div></div></div>)}</div></div>}</div>}
          </div>}

          {activePage === 'Approvals' && <div className="panel"><div className="panel-header"><h3>Pending Approvals</h3><button className="primary-button refresh-button" onClick={fetchApprovals} disabled={approvalsLoading}><RefreshCw size={15} className={approvalsLoading ? 'spinning' : ''} />{approvalsLoading ? 'Refreshing…' : 'Refresh'}</button></div>{approvalsLoading && approvals.length === 0 ? <div className="empty-state loading-state" role="status"><RefreshCw size={18} className="spinning" /><span>Loading approvals…</span></div> : approvals.length === 0 ? <div className="empty-state">No pending approvals.</div> : <div className="scroll-list">{approvals.map((item) => <div className="deal-row" key={item.approval._id}><div><div className="deal-title">{item.deal.title}</div><div className="deal-meta">{item.deal.customerId?.name} · {item.deal.discountPercentage}% discount · {money(item.deal.amount)}</div><div className="deal-meta">Step {item.approval.step}: {item.approval.approverRole}</div>{item.canAct === false && <div className="deal-meta" role="status">Waiting for step {item.blockedByStep}. An early decision will be rejected.</div>}</div><div style={{ display: 'flex', gap: 8 }}><button className="primary-button" onClick={() => setApprovalDecision({ approvalId: item.approval._id, action: 'approve', title: item.deal.title })}>Approve</button><button className="danger-button" onClick={() => setApprovalDecision({ approvalId: item.approval._id, action: 'reject', title: item.deal.title })}>Reject</button></div></div>)}</div>}</div>}

          {activePage === 'Invoices' && <InvoicesPage invoices={invoices} integrationLogs={integrationLogs} loading={invoiceLoading} user={user} onRefresh={fetchInvoices} onRetry={retryInvoice} onCancel={cancelInvoice} money={money} />}

          {activePage === 'Messages' && <div className="messages-layout">
            <aside className="panel conversation-panel">
              <div className="conversation-heading"><div><span className="eyebrow">Inbox</span><h3>Conversations</h3></div><span className="status-badge">{chatThreads.length}</span></div>
              <div className="conversation-list scroll-list">
                {chatThreads.length === 0 ? <div className="empty-state">No conversations available.</div> : chatThreads.map((thread) => (
                  <button
                    type="button"
                    className={`conversation-row ${selectedDeal?._id === thread.dealId ? 'active' : ''}`}
                    key={thread.threadId}
                    onClick={() => selectDeal({ _id: thread.dealId, title: thread.title, status: thread.status })}
                  >
                    <div className="conversation-avatar">{thread.title?.charAt(0)?.toUpperCase() || 'D'}</div>
                    <div className="conversation-copy">
                      <div className="conversation-title"><strong>{thread.title}</strong>{thread.unread > 0 && <span className="unread-count">{thread.unread}</span>}</div>
                      <div className="deal-meta conversation-preview">{thread.lastMessage?.text || 'Start a conversation'}</div>
                    </div>
                  </button>
                ))}
              </div>
            </aside>
            <div className="panel chat-panel-container">
              <ChatPanel deal={selectedDeal} messages={messages} value={chatInput} onChange={setChatInput} onTyping={setChatTyping} typingUsers={typingByThread[String(selectedDeal?._id)] || []} onlineUserIds={onlineByThread[String(selectedDeal?._id)] || []} threadParticipant={threadAccessByDeal[String(selectedDeal?._id)]} onSubmit={sendMessage} user={user} />
            </div>
          </div>}

          {activePage === 'Notifications' && <NotificationsPage notifications={notifications} onClear={() => setNotifications([])} />}

          {activePage === 'Acceptance Lab' && <AcceptanceLab invoices={invoices} integrationLogs={integrationLogs} onNavigate={setActivePage} onRefresh={fetchInvoices} notify={notify} canManageConfig={user?.permissions?.includes('config.manage')} canTestBilling={user?.permissions?.includes('invoice.issue')} />}

          {activePage === 'Settings' && <div className="settings-stack"><div className="panel"><div className="panel-header"><div><h3>Approval configuration</h3><p className="panel-subtitle">Changes apply to new discount requests. Bands must cover 0–100 without gaps.</p></div><button className="primary-button" onClick={saveConfig}>Save bands</button></div><div className="config-grid">{approvalConfig.map((band, index) => <div className="config-card" key={band._id || index}><div className="config-range"><input type="number" value={band.minDiscount} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, minDiscount: Number(event.target.value) } : item))} /><span>to</span><input type="number" value={band.maxDiscount} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, maxDiscount: Number(event.target.value) } : item))} /><span>%</span></div><label>Required approver roles (comma separated)</label><input value={(band.approverRoles || []).join(', ')} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, approverRoles: event.target.value.split(',').map((role) => role.trim()).filter(Boolean) } : item))} /></div>)}</div></div><div className="panel"><div className="panel-header"><div><h3>Roles and permissions</h3><p className="panel-subtitle">Role names, permissions, and data scope are stored in the database.</p></div><button className="primary-button" onClick={saveRoles}>Save roles</button></div><div className="config-grid">{roles.map((role, index) => <div className="config-card" key={role._id || index}><label>Role name</label><input value={role.name} onChange={(event) => setRoles((items) => items.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} /><label>Data scope</label><select value={role.dataScope} onChange={(event) => setRoles((items) => items.map((item, i) => i === index ? { ...item, dataScope: event.target.value } : item))}><option value="own">Own records</option><option value="branch">Own branch</option><option value="all">All records</option></select><label>Permissions (comma separated)</label><input value={(role.permissions || []).join(', ')} onChange={(event) => setRoles((items) => items.map((item, i) => i === index ? { ...item, permissions: event.target.value.split(',').map((permission) => permission.trim()).filter(Boolean) } : item))} /></div>)}</div><button className="secondary-button" onClick={() => setRoles((items) => [...items, { name: '', permissions: ['deal.view'], dataScope: 'own' }])}>+ Add role</button></div></div>}
        </section>
      </main>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <ApprovalRemarksModal decision={approvalDecision} busy={decisionBusy} onClose={() => !decisionBusy && setApprovalDecision(null)} onSubmit={submitApprovalDecision} />
      <ConfirmActionModal action={confirmAction} busy={confirmBusy} onClose={() => !confirmBusy && setConfirmAction(null)} onConfirm={confirmCancelInvoice} />
    </div>
  );
}
