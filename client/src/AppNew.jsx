import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { motion } from 'framer-motion';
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

const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0));

export default function AppNew() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [token, setToken] = useState(() => getAuthToken() || ''); const [user, setUser] = useState(() => getAuthUser());
  const [activePage, setActivePage] = useState('Dashboard'); const [darkMode, setDarkMode] = useState(() => localStorage.getItem('dealdesk_theme') === 'dark');
  const [searchQuery, setSearchQuery] = useState(''); const [deals, setDeals] = useState([]); const [selectedDeal, setSelectedDeal] = useState(null);
  const selectedDealRef = useRef(null); const [messages, setMessages] = useState([]); const [chatInput, setChatInput] = useState('');
  const [socket, setSocket] = useState(null); const [notifications, setNotifications] = useState([]); const [approvals, setApprovals] = useState([]);
  const [invoices, setInvoices] = useState([]); const [approvalConfig, setApprovalConfig] = useState([]); const [chatThreads, setChatThreads] = useState([]);
  const [showCreateDeal, setShowCreateDeal] = useState(false); const [dealOptions, setDealOptions] = useState({ customers: [], products: [] });
  const [newDeal, setNewDeal] = useState({ title: '', customerId: '', productId: '', amount: '' }); const [creating, setCreating] = useState(false);
  const [discount, setDiscount] = useState(''); const [discountLoading, setDiscountLoading] = useState(false); const [loading, setLoading] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const socketRef = useRef(null);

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
  useEffect(() => { if (token && activePage === 'Approvals') fetchApprovals(); if (token && activePage === 'Invoices') fetchInvoices(); if (token && activePage === 'Messages') fetchThreads(); if (token && activePage === 'Settings') fetchConfig(); }, [activePage, token]);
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

  async function handleLogin(event) { event.preventDefault(); try { const data = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }); setAuthToken(data.token); setAuthUser(data.user); setToken(data.token); setUser(data.user); initSocket(data.token); fetchDeals(data.token); } catch (error) { alert(error.message); } }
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
      if (String(item.dealId) === String(selectedDealRef.current?._id)) {
        setMessages((items) => dedupeMessages([...items, item.message]));
      }
    });

    nextSocket.on('message_history', (item) => {
      if (String(item.dealId) === String(selectedDealRef.current?._id)) {
        setMessages(dedupeMessages(item.messages));
      }
    });

    setSocket(nextSocket);
  }
  async function fetchDeals(jwtToken = token) { setLoading(true); try { const response = await fetch(`${API_URL}/deals`, { headers: { Authorization: `Bearer ${jwtToken}` } }); const data = await response.json(); if (response.ok) setDeals(data); } finally { setLoading(false); } }
  async function fetchApprovals() { try { setApprovals(await apiRequest('/approvals/pending')); } catch (error) { alert(error.message); } }
  async function fetchInvoices() { setInvoiceLoading(true); try { setInvoices(await apiRequest('/api/billing/invoices')); } catch (error) { alert(error.message); } finally { setInvoiceLoading(false); } }
  async function fetchThreads() { try { setChatThreads(await apiRequest('/chat/threads')); } catch (error) { console.error(error); } }
  async function fetchConfig() { try { setApprovalConfig(await apiRequest('/approvals/config')); } catch (error) { console.error(error); } }
  function selectDeal(deal) { selectedDealRef.current = deal; setSelectedDeal(deal); setMessages([]); socketRef.current?.emit('join_thread', { dealId: deal._id }); }
  function sendMessage(event) { event.preventDefault(); if (!socketRef.current || !selectedDeal || !chatInput.trim()) return; socketRef.current.emit('send_message', { dealId: selectedDeal._id, message: chatInput }); setChatInput(''); }
  async function openCreateDeal() { try { setDealOptions(await apiRequest('/deals/options')); setShowCreateDeal(true); } catch (error) { alert(error.message); } }
  async function submitDeal(event) { event.preventDefault(); setCreating(true); try { await apiRequest('/deals', { method: 'POST', body: JSON.stringify({ ...newDeal, amount: Number(newDeal.amount) }) }); setNewDeal({ title: '', customerId: '', productId: '', amount: '' }); setShowCreateDeal(false); await fetchDeals(); } catch (error) { alert(error.message); } finally { setCreating(false); } }
  async function submitDiscount(event) { event.preventDefault(); if (!selectedDeal || !discount) return; setDiscountLoading(true); try { await apiRequest('/deals/discount', { method: 'POST', body: JSON.stringify({ dealId: selectedDeal._id, discount }) }); setDiscount(''); await fetchDeals(); } catch (error) { alert(error.message); } finally { setDiscountLoading(false); } }
  async function retryInvoice(invoiceId) { try { await apiRequest(`/api/billing/invoices/${invoiceId}/retry`, { method: 'POST' }); await fetchInvoices(); } catch (error) { alert(error.message); } }
  async function cancelInvoice(invoiceId) { if (!window.confirm('Cancel this invoice?')) return; try { await apiRequest(`/api/billing/invoices/${invoiceId}/cancel`, { method: 'POST' }); await fetchInvoices(); } catch (error) { alert(error.message); } }
  function logout() { socketRef.current?.disconnect(); socketRef.current = null; setSocket(null); setAuthToken(null); setAuthUser(null); setToken(''); setUser(null); setDeals([]); }

  if (!token) return <LoginPage email={email} password={password} setEmail={setEmail} setPassword={setPassword} onSubmit={handleLogin} />;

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
            <div className="stats-grid">{[['Total Deals', deals.length], ['Open Deals', openDeals], ['Pending Approvals', pendingDeals], ['Won Deals', wonDeals]].map(([label, value]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>)}</div>
            <div className="dashboard-grid"><div className="panel"><div className="panel-header"><h3>Recent Deals</h3><button className="primary-button" onClick={() => setActivePage('Deals')}>View all</button></div><ul className="deal-list scroll-list">{deals.slice(0, 8).map((deal) => <li key={deal._id} className="deal-row" onClick={() => { selectDeal(deal); setActivePage('Deals'); }}><div><div className="deal-title">{deal.title}</div><div className="deal-meta">{deal.customerId?.name}</div></div><div style={{ textAlign: 'right' }}><div className="deal-amount">{money(deal.amount)}</div><span className="status-badge">{deal.status?.replace('_', ' ')}</span></div></li>)}</ul></div>
            <div className="panel"><div className="panel-header"><h3>Pipeline Overview</h3></div><div className="stat-label">Total deal value</div><div className="stat-value">{money(deals.reduce((sum, deal) => sum + Number(deal.amount || 0), 0))}</div></div></div>
          </>}

          {activePage === 'Deals' && <div className="panel">
            <div className="panel-header"><div><h3>All Deals</h3><p className="panel-subtitle">Manage opportunities and discount requests</p></div><div className="status-badge"><span className="status-badge">{filteredDeals.length} deals</span>{user?.permissions?.includes('deal.edit') && <button className="primary-button" onClick={openCreateDeal}>+ Create Deal</button>}</div></div>
            <CreateDealModal open={showCreateDeal} options={dealOptions} value={newDeal} onChange={setNewDeal} onSubmit={submitDeal} onClose={() => setShowCreateDeal(false)} loading={creating} formatCurrency={money} />
            {loading ? <div className="empty-state">Loading deals...</div> : filteredDeals.length === 0 ? <div className="empty-state">No deals found.</div> : <ul className="deal-list scroll-list">{filteredDeals.map((deal) => <li key={deal._id} className="deal-row" onClick={() => selectDeal(deal)}><div><div className="deal-title">{deal.title}</div><div className="deal-meta">{deal.customerId?.name || 'Customer not available'}</div></div><div style={{ textAlign: 'right' }}><div className="deal-amount">{money(deal.amount)}</div><span className="status-badge">{deal.status?.replace('_', ' ')}</span></div></li>)}</ul>}
            {selectedDeal && <div className="deal-chat-section" style={{ marginTop: 20 }}>{selectedDeal.status === 'open' && String(selectedDeal.ownerId?._id || selectedDeal.ownerId) === String(user?._id || user?.id) && <DiscountRequestCard deal={selectedDeal} value={discount} onChange={setDiscount} onSubmit={submitDiscount} loading={discountLoading} formatCurrency={money} />}<ChatPanel deal={selectedDeal} messages={messages} value={chatInput} onChange={setChatInput} onSubmit={sendMessage} user={user} compact /></div>}
          </div>}

          {activePage === 'Approvals' && <div className="panel"><div className="panel-header"><h3>Pending Approvals</h3><button className="primary-button" onClick={fetchApprovals}>Refresh</button></div>{approvals.length === 0 ? <div className="empty-state">No pending approvals.</div> : <div className="scroll-list">{approvals.map((item) => <div className="deal-row" key={item.approval._id}><div><div className="deal-title">{item.deal.title}</div><div className="deal-meta">{item.deal.customerId?.name} · {item.deal.discountPercentage}% discount · {money(item.deal.amount)}</div></div><div style={{ display: 'flex', gap: 8 }}><button className="primary-button" onClick={async () => { try { await apiRequest(`/approvals/${item.approval._id}/approve`, { method: 'POST' }); await fetchApprovals(); await fetchDeals(); } catch (error) { alert(error.message); } }}>Approve</button><button className="danger-button" onClick={async () => { try { await apiRequest(`/approvals/${item.approval._id}/reject`, { method: 'POST' }); await fetchApprovals(); await fetchDeals(); } catch (error) { alert(error.message); } }}>Reject</button></div></div>)}</div>}</div>}

          {activePage === 'Invoices' && <InvoicesPage invoices={invoices} loading={invoiceLoading} user={user} onRefresh={fetchInvoices} onRetry={retryInvoice} onCancel={cancelInvoice} money={money} />}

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
              <ChatPanel deal={selectedDeal} messages={messages} value={chatInput} onChange={setChatInput} onSubmit={sendMessage} user={user} />
            </div>
          </div>}

          {activePage === 'Notifications' && <NotificationsPage notifications={notifications} onClear={() => setNotifications([])} />}

          {activePage === 'Settings' && <div className="panel"><div className="panel-header"><div><h3>Approval configuration</h3><p className="panel-subtitle">Changes apply to new discount requests.</p></div><button className="primary-button" onClick={saveConfig}>Save</button></div><div className="config-grid">{approvalConfig.map((band, index) => <div className="config-card" key={band._id || index}><div className="config-range"><input type="number" value={band.minDiscount} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, minDiscount: Number(event.target.value) } : item))} /><span>to</span><input type="number" value={band.maxDiscount} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, maxDiscount: Number(event.target.value) } : item))} /><span>%</span></div><label>Required approver roles</label><input value={(band.approverRoles || []).join(', ')} onChange={(event) => setApprovalConfig((items) => items.map((item, i) => i === index ? { ...item, approverRoles: event.target.value.split(',').map((role) => role.trim()).filter(Boolean) } : item))} /></div>)}</div></div>}
        </section>
      </main>
    </div>
  );
}
