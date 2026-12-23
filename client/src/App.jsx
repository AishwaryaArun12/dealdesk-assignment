import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import './App.css';
import {
  API_URL,
  apiRequest,
  setAuthToken,
  getAuthToken,
  setAuthUser,
  getAuthUser
} from './services/api';
import {
  LayoutDashboard,
  BriefcaseBusiness,
  FileText,
  CheckCircle,
  Bell,
  MessageSquare,
  Settings,
  LogOut,
  Plus,
  Search,
  TrendingUp,
  Moon,
  Sun
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import CreateDealModal from './components/CreateDealModal';
import DiscountRequestCard from './components/DiscountRequestCard';
import LoginPage from './components/LoginPage';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';


export default function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(() => getAuthToken() || '');
  const [user, setUser] = useState(() => getAuthUser());
  const [deals, setDeals] = useState([]);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const selectedDealRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [socket, setSocket] = useState(null);
  const [activePage, setActivePage] = useState('Dashboard');
  const [approvals, setApprovals] = useState([]);
  const [invoices, setInvoices] = useState([]);
const [invoiceLoading, setInvoiceLoading] = useState(false);
const [invoiceError, setInvoiceError] = useState('');
const [approvalLoading, setApprovalLoading] = useState(false);
const [approvalError, setApprovalError] = useState('');
const [discountPercentage, setDiscountPercentage] = useState('');
const [discountLoading, setDiscountLoading] = useState(false);
const [showCreateDeal, setShowCreateDeal] = useState(false);
const [dealOptions, setDealOptions] = useState({
  customers: [],
  products: []
});
const [newDeal, setNewDeal] = useState({
  title: '',
  customerId: '',
  productId: '',
  amount: ''
});
const [createDealLoading, setCreateDealLoading] = useState(false);
const [chatThreads, setChatThreads] = useState([]);
const [chatLoading, setChatLoading] = useState(false);
const [approvalConfig, setApprovalConfig] = useState([]);
const [configLoading, setConfigLoading] = useState(false);
const [configSaving, setConfigSaving] = useState(false);
const [searchQuery, setSearchQuery] = useState('');
const [darkMode, setDarkMode] = useState(() => localStorage.getItem('dealdesk_theme') === 'dark');

useEffect(() => {
  const savedToken = getAuthToken();

  if (savedToken) {
    fetchDeals(savedToken);
    initSocket(savedToken);
  }
}, []);

  useEffect(() => {
    if (token && activePage === 'Approvals') {
      fetchApprovals();
    }
  }, [token, activePage]);

  useEffect(() => {
    if (token && activePage === 'Invoices') {
      fetchInvoices();
    }
  }, [token, activePage]);

  useEffect(() => {
    if (token && activePage === 'Messages') {
      fetchChatThreads();
    }
  }, [token, activePage]);

  useEffect(() => {
    if (token && activePage === 'Settings') {
      fetchApprovalConfig();
    }
  }, [token, activePage]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('dealdesk_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Login handler
  const handleLogin = async (e) => {
    e.preventDefault();
  
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
  
      setAuthToken(data.token);
      setAuthUser(data.user);
      setToken(data.token);
      setUser(data.user);

      initSocket(data.token);
      fetchDeals(data.token);
  
    } catch (error) {
      alert(error.message || 'Login failed');
    }
  };

  // Initialize Socket.io
  const initSocket = (jwtToken) => {
    const s = io(API_URL, {
      auth: { token: jwtToken }
    });
  
    s.on('connect', () => {
      console.log('Socket connected:', s.id);
    });
  
    s.on('connect_error', (error) => {
      console.error('Socket connection failed:', error.message);
    });
  
    s.on('error', (error) => {
      console.error('Socket error:', error);
    });
  
    s.on('system_notification', (notif) => {
      setNotifications(prev => [notif, ...prev]);
    });
  
    s.on('new_message', (data) => {
      if (
        String(data.dealId) ===
        String(selectedDealRef.current?._id)
      ) {
        setMessages(prev => [...prev, data.message]);
      }
    });
    
    s.on('message_history', (data) => {
      if (
        String(data.dealId) ===
        String(selectedDealRef.current?._id)
      ) {
        setMessages(data.messages);
      }
    });
    setSocket(s);
  };

  // Fetch Deals based on user's data scope
  const fetchDeals = async (jwtToken) => {
    const res = await fetch(`${API_URL}/deals`, {
      headers: { 'Authorization': `Bearer ${jwtToken}` }
    });
    const data = await res.json();
    if (res.ok) setDeals(data);
  };

  const fetchApprovals = async () => {
    setApprovalLoading(true);
    setApprovalError('');
  
    try {
      const data = await apiRequest('/approvals/pending');
      setApprovals(data);
    } catch (error) {
      setApprovalError(error.message || 'Failed to load approvals');
    } finally {
      setApprovalLoading(false);
    }
  };

  const fetchInvoices = async () => {
    try {
      setInvoiceLoading(true);
      setInvoiceError('');
  
      const response = await apiRequest('/api/billing/invoices');
  
      setInvoices(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error('Fetch invoices error:', error);
      setInvoiceError('Unable to load invoices');
    } finally {
      setInvoiceLoading(false);
    }
  };

  const fetchChatThreads = async () => {
    setChatLoading(true);
    try {
      const data = await apiRequest('/chat/threads');
      setChatThreads(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Fetch chat threads error:', error);
    } finally {
      setChatLoading(false);
    }
  };

  const fetchApprovalConfig = async () => {
    setConfigLoading(true);
    try {
      const data = await apiRequest('/approvals/config');
      setApprovalConfig(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Fetch approval config error:', error);
    } finally {
      setConfigLoading(false);
    }
  };

  const updateApprovalConfig = async () => {
    setConfigSaving(true);
    try {
      const data = await apiRequest('/approvals/config', {
        method: 'PUT',
        body: JSON.stringify({ bands: approvalConfig })
      });
      setApprovalConfig(data.bands || approvalConfig);
      alert(data.message || 'Approval configuration updated');
    } catch (error) {
      alert(error.message || 'Unable to update approval configuration');
    } finally {
      setConfigSaving(false);
    }
  };

  const submitDiscountRequest = async (e) => {
    e.preventDefault();
  
    if (!selectedDeal || !discountPercentage) return;
  
    setDiscountLoading(true);
  
    try {
      const data = await apiRequest(
        `/deals/${selectedDeal._id}/discount-request`,
        {
          method: 'POST',
          body: JSON.stringify({
            discountPercentage: Number(discountPercentage)
          })
        }
      );
  
      alert(data.message || 'Discount request submitted successfully');
  
      setDiscountPercentage('');
      setSelectedDeal(null);
  
      await fetchDeals(token);
    } catch (error) {
      alert(error.message || 'Unable to submit discount request');
    } finally {
      setDiscountLoading(false);
    }
  };

  const openCreateDealForm = async () => {
    try {
      const data = await apiRequest('/deals/options');
      setDealOptions(data);
      setShowCreateDeal(true);
    } catch (error) {
      alert(error.message || 'Unable to load customers and products');
    }
  };
  
  const submitNewDeal = async (e) => {
    e.preventDefault();
    setCreateDealLoading(true);
  
    try {
      const data = await apiRequest('/deals', {
        method: 'POST',
        body: JSON.stringify({
          ...newDeal,
          amount: Number(newDeal.amount)
        })
      });
  
      alert(data.message || 'Deal created successfully');
  
      setNewDeal({
        title: '',
        customerId: '',
        productId: '',
        amount: ''
      });
  
      setShowCreateDeal(false);
      await fetchDeals(token);
    } catch (error) {
      alert(error.message || 'Unable to create deal');
    } finally {
      setCreateDealLoading(false);
    }
  };

  // Join deal chat thread
  const selectDeal = (deal) => {
    selectedDealRef.current = deal;
    setSelectedDeal(deal);
    setMessages([]);
  
    if (socket) {
      socket.emit('join_thread', { dealId: deal._id });
    }
  };

  // Send message
  const sendMessage = (e) => {
    e.preventDefault();
    console.log('Sending message:', chatInput);
    console.log('Selected deal:', selectedDeal);
    console.log('Socket:', socket);
    if (!socket || !selectedDeal) return;
    socket.emit('send_message', { dealId: selectedDeal._id, message: chatInput });
    setChatInput('');
  };

  const handleLogout = () => {
    if (socket) {
      socket.disconnect();
    }
  
    setAuthToken(null);
    setAuthUser(null);
    setToken('');
    setUser(null);
    setDeals([]);
    setSelectedDeal(null);
    setMessages([]);
    setNotifications([]);
    setSocket(null);
  };
  
  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(Number(amount || 0));
  };
  const totalDeals = deals.length;

const openDeals = deals.filter(
  deal => deal.status === 'open'
).length;

const pendingDeals = deals.filter(
  deal => deal.status === 'pending_approval'
).length;

const wonDeals = deals.filter(
  deal => deal.status === 'won'
).length;

const pipelineValue = deals.reduce(
  (total, deal) => total + Number(deal.amount || 0),
  0
);
const filteredDeals = deals.filter((deal) => {
  const query = searchQuery.trim().toLowerCase();
  if (!query) return true;
  return [deal.title, deal.customerId?.name, deal.status]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(query));
});
 


if (!token) {
  return (
    <LoginPage
      email={email}
      password={password}
      setEmail={setEmail}
      setPassword={setPassword}
      onSubmit={handleLogin}
    />
  );
}



return (
  <div className="app-layout">
    <Sidebar
      activePage={activePage}
      setActivePage={setActivePage}
      user={user}
      onLogout={handleLogout}
    />

    <main className="main-area">
      <Topbar
        activePage={activePage}
        setActivePage={setActivePage}
        user={user}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
      />

      <section className="content">
        {activePage === 'Dashboard' && (
          <>
            <motion.div
              className="welcome-section"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
            >
              <h2>Welcome back, {user?.name || 'User'}!</h2>
              <p>Here's what's happening with your sales workspace.</p>
            </motion.div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-label">Total Deals</div>
                <div className="stat-value">{totalDeals}</div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Open Deals</div>
                <div className="stat-value">{openDeals}</div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Pending Approvals</div>
                <div className="stat-value">{pendingDeals}</div>
              </div>

              <div className="stat-card">
                <div className="stat-label">Won Deals</div>
                <div className="stat-value">{wonDeals}</div>
              </div>
            </div>

            <div className="dashboard-grid">
              <div className="panel">
                <div className="panel-header">
                  <h3>Recent Deals</h3>
                  <button
                    className="primary-button"
                    onClick={() => setActivePage('Deals')}
                  >
                    View all
                  </button>
                </div>

                {deals.length === 0 ? (
                  <div className="empty-state">No deals found.</div>
                ) : (
                  <ul className="deal-list">
                    {deals.slice(0, 6).map(deal => (
                      <li
                        key={deal._id}
                        className="deal-row"
                        onClick={() => {
                          selectDeal(deal);
                          setActivePage('Deals');
                        }}
                      >
                        <div>
                          <div className="deal-title">{deal.title}</div>
                          <div className="deal-meta">
                            {deal.customerId?.name || 'Customer not available'}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div className="deal-amount">
                            {formatCurrency(deal.amount)}
                          </div>
                          <span className="status-badge">
                            {deal.status?.replace('_', ' ')}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="panel">
                <div className="panel-header">
                  <h3>Pipeline Overview</h3>
                  <TrendingUp size={20} />
                </div>

                <div className="stat-label">Total deal value</div>
                <div className="stat-value">
                  {formatCurrency(pipelineValue)}
                </div>

                <div style={{ marginTop: 25 }}>
                  <div className="deal-meta">Open deals: {openDeals}</div>
                  <div className="deal-meta" style={{ marginTop: 10 }}>
                    Pending approvals: {pendingDeals}
                  </div>
                  <div className="deal-meta" style={{ marginTop: 10 }}>
                    Won deals: {wonDeals}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {activePage === 'Deals' && (
          <div className="panel">
            <div className="panel-header">
  <h3>All Deals</h3>

  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
    <span className="status-badge">{totalDeals}</span>

    <button
      className="primary-button"
      onClick={openCreateDealForm}
    >
      + Create Deal
    </button>
  </div>
</div>

{showCreateDeal && (
  <CreateDealModal
    open={showCreateDeal}
    options={dealOptions}
    value={newDeal}
    onChange={setNewDeal}
    onSubmit={submitNewDeal}
    onClose={() => setShowCreateDeal(false)}
    loading={createDealLoading}
    formatCurrency={formatCurrency}
  />
)}

            {deals.length === 0 ? (
              <div className="empty-state">No deals found.</div>
            ) : (
              <ul className="deal-list scroll-list">
                {filteredDeals.length === 0 ? (
                  <div className="empty-state">{searchQuery ? 'No matching deals found.' : 'No deals found.'}</div>
                ) : (
                  <ul className="deal-list scroll-list">
                    {filteredDeals.map(deal => (
                      <li key={deal._id} className="deal-row" onClick={() => selectDeal(deal)}>
                        <div>
                          <div className="deal-title">{deal.title}</div>
                          <div className="deal-meta">{deal.customerId?.name || 'Customer not available'}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="deal-amount">{formatCurrency(deal.amount)}</div>
                          <span className="status-badge">{deal.status?.replace('_', ' ')}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </ul>
            )}

{selectedDeal && (
  <div style={{ marginTop: 25 }}>

    {selectedDeal.status === 'open' &&
      String(selectedDeal.ownerId?._id || selectedDeal.ownerId) ===
String(user?._id || user?.id) && (
        <div style={{
          padding: 20,
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          marginBottom: 20
        }}>
          <h3>Request Discount</h3>

          <p style={{ margin: '8px 0 15px', color: '#64748b' }}>
            Submit a discount request for {selectedDeal.title}.
          </p>

          <DiscountRequestCard
          deal={selectedDeal}
          value={discountPercentage}
          onChange={setDiscountPercentage}
          onSubmit={submitDiscountRequest}
          loading={discountLoading}
          formatCurrency={formatCurrency}
        />
        </div>
      )}

    <h3>{selectedDeal.title} — Chat</h3>
                <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="empty-state">No messages yet. Start the conversation!</div>
            ) : (
              messages.map((message, index) => (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={message._id || index}
                  className={`message-bubble ${String(message.senderId?._id || message.senderId) === String(user?._id || user?.id) ? 'own' : ''}`}
                >
                  <strong>{message.senderId?.name || 'User'}</strong>
                  <div>{message.message}</div>
                  <small>{message.createdAt ? new Date(message.createdAt).toLocaleString() : ''}</small>
                </motion.div>
              ))
            )}
          </div>

                <form
                  onSubmit={sendMessage}
                  style={{ display: 'flex', gap: 10, marginTop: 12 }}
                >
                  <input
                    value={chatInput}
                    onChange={e => setChatInput(e.target.value)}
                    placeholder="Type a message..."
                    style={{
                      flex: 1,
                      padding: 12,
                      border: '1px solid #dce1eb',
                      borderRadius: 7
                    }}
                  />
                  <button className="primary-button" type="submit">
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {activePage === 'Notifications' && (
          <div className="panel">
            <h3>Live Notifications</h3>
            {notifications.length === 0 ? (
              <div className="empty-state">No new notifications.</div>
            ) : (
              notifications.map((n, index) => (
                <div key={index} className="deal-row">
                  <div>
                    <div className="deal-title">{n.type}</div>
                    <div className="deal-meta">{n.message}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

       {activePage === 'Approvals' && (
  <div className="panel">
    <div className="panel-header">
      <h3>Pending Approvals</h3>
      <button className="primary-button" onClick={fetchApprovals}>
        Refresh
      </button>
    </div>

    {approvalLoading && <div className="empty-state">Loading approvals...</div>}

    {approvalError && <div className="empty-state">{approvalError}</div>}

    {!approvalLoading && !approvalError && approvals.length === 0 && (
      <div className="empty-state">No pending approvals.</div>
    )}

    {!approvalLoading && approvals.map((item) => (
      <div className="deal-row" key={item.approval._id}>
        <div>
          <div className="deal-title">{item.deal.title}</div>
          <div className="deal-meta">
            Customer: {item.deal.customerId?.name || 'N/A'}
          </div>
          <div className="deal-meta">
            Discount: {item.deal.discountPercentage}%
          </div>
          <div className="deal-meta">
            Amount: {formatCurrency(item.deal.amount)}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="primary-button"
            onClick={async () => {
              try {
                await apiRequest(`/approvals/${item.approval._id}/approve`, {
                  method: 'POST'
                });
                alert('Approval successful');
                fetchApprovals();
                fetchDeals(token);
              } catch (error) {
                alert(error.message || 'Approval failed');
              }
            }}
          >
            Approve
          </button>

          <button
            className="primary-button"
            style={{ background: '#dc2626' }}
            onClick={async () => {
              try {
                await apiRequest(`/approvals/${item.approval._id}/reject`, {
                  method: 'POST'
                });
                alert('Approval rejected');
                fetchApprovals();
                fetchDeals(token);
              } catch (error) {
                alert(error.message || 'Rejection failed');
              }
            }}
          >
            Reject
          </button>
        </div>
      </div>
    ))}
  </div>
)}

{activePage === 'Invoices' && (
  <div className="panel">
    <div className="panel-header">
      <h3>Invoices</h3>
      <button
        className="primary-button"
        onClick={fetchInvoices}
      >
        Refresh
      </button>
    </div>

    {invoiceLoading && (
      <div className="empty-state">Loading invoices...</div>
    )}

    {invoiceError && (
      <div className="empty-state">{invoiceError}</div>
    )}

    {!invoiceLoading && !invoiceError && invoices.length === 0 && (
      <div className="empty-state">No invoices found.</div>
    )}

    {!invoiceLoading && invoices.map((invoice) => (
      <div className="deal-row" key={invoice._id}>
        <div>
          <div className="deal-title">
            {invoice.dealId?.title || 'Unknown Deal'}
          </div>

          <div className="deal-meta">
            Customer: {invoice.dealId?.customerId?.name || 'N/A'}
          </div>

          <div className="deal-meta">
            Amount: {formatCurrency(invoice.dealId?.amount || 0)}
          </div>

          <div className="deal-meta">
            Discount: {invoice.dealId?.discountPercentage || 0}%
          </div>

          <div className="deal-meta">
            Created: {new Date(invoice.createdAt).toLocaleDateString()}
          </div>
        </div>

        <div className="invoice-actions">
          <span className={`status-badge ${invoice.status}`}>
            {invoice.status}
          </span>
          {invoice.status === 'failed' && user?.permissions?.includes('invoice.issue') && (
            <button className="secondary-button" onClick={() => retryInvoice(invoice._id)}>Retry</button>
          )}
          {!['paid', 'cancelled'].includes(invoice.status) && user?.permissions?.includes('invoice.cancel') && (
            <button className="danger-button" onClick={() => cancelInvoice(invoice._id)}>Cancel</button>
          )}
        </div>
      </div>
    ))}
  </div>
)}


{activePage === 'Messages' && (
  <div
    className="dashboard-grid"
    style={{
      gridTemplateColumns: 'minmax(220px, 1fr) 2fr',
      gap: 20
    }}
  >
    {/* Conversation List */}
    <div className="panel">
      <h3>Conversations</h3>

      {chatLoading ? (
        <div className="empty-state">Loading conversations...</div>
      ) : chatThreads.length === 0 ? (
        <div className="empty-state">No conversations available.</div>
      ) : (
        <div className="conversation-list scroll-list">
          {chatThreads.map(thread => (
            <button
              key={thread.threadId}
              className={`conversation-row ${selectedDeal?._id === thread.dealId ? 'active' : ''}`}
              onClick={() => selectDeal({ _id: thread.dealId, title: thread.title, status: thread.status })}
            >
              <div className="conversation-copy">
                <div className="deal-title">{thread.title}</div>
                <div className="deal-meta conversation-preview">
                  {thread.lastMessage
                    ? `${thread.lastMessage.sender}: ${thread.lastMessage.text}`
                    : 'Start a conversation'}
                </div>
              </div>
              {thread.unread > 0 && <span className="unread-count">{thread.unread}</span>}
            </button>
          ))}
        </div>
      )}
    </div>

    {/* Chat Window */}
    <div className="panel">
      <h3>
        {selectedDeal
          ? `Messages - ${selectedDeal.title}`
          : 'Select a conversation'}
      </h3>

      {!selectedDeal ? (
        <div className="empty-state">
          Select a deal to view its conversation.
        </div>
      ) : (
        <>
          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="empty-state">No messages yet. Start the conversation!</div>
            ) : (
              messages.map((message, index) => (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={message._id || index}
                  className={`message-bubble ${String(message.senderId?._id || message.senderId) === String(user?._id || user?.id) ? 'own' : ''}`}
                >
                  <strong>{message.senderId?.name || 'User'}</strong>
                  <div>{message.message}</div>
                  <small>{message.createdAt ? new Date(message.createdAt).toLocaleString() : ''}</small>
                </motion.div>
              ))
            )}
          </div>

          <form
            onSubmit={sendMessage}
            style={{ display: 'flex', gap: 10, marginTop: 12 }}
          >
            <input
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              placeholder="Type a message..."
              style={{
                flex: 1,
                padding: 12,
                border: '1px solid #dce1eb',
                borderRadius: 7
              }}
            />
            <button className="primary-button" type="submit">
              Send
            </button>
          </form>
        </>
      )}
    </div>
  </div>
)}

{activePage === 'Settings' && (
  <div className="panel settings-panel">
    <div className="panel-header">
      <div>
        <h3>Approval configuration</h3>
        <p className="panel-subtitle">Changes apply to new discount requests immediately.</p>
      </div>
      <button className="primary-button" onClick={updateApprovalConfig} disabled={configSaving || configLoading}>
        {configSaving ? 'Saving...' : 'Save configuration'}
      </button>
    </div>

    {configLoading ? (
      <div className="empty-state">Loading configuration...</div>
    ) : (
      <div className="config-grid">
        {approvalConfig.map((band, index) => (
          <div className="config-card" key={band._id || index}>
            <div className="config-range">
              <input
                type="number"
                value={band.minDiscount}
                onChange={(e) => setApprovalConfig(prev => prev.map((item, i) => i === index ? { ...item, minDiscount: Number(e.target.value) } : item))}
              />
              <span>to</span>
              <input
                type="number"
                value={band.maxDiscount}
                onChange={(e) => setApprovalConfig(prev => prev.map((item, i) => i === index ? { ...item, maxDiscount: Number(e.target.value) } : item))}
              />
              <span>%</span>
            </div>
            <label>Required approver roles</label>
            <input
              value={(band.approverRoles || []).join(', ')}
              onChange={(e) => setApprovalConfig(prev => prev.map((item, i) => i === index ? { ...item, approverRoles: e.target.value.split(',').map(role => role.trim()).filter(Boolean) } : item))}
              placeholder="sales_manager, finance"
            />
            <div className="config-flow">
              {(band.approverRoles || []).length === 0 ? 'Automatic approval' : band.approverRoles.join('  →  ')}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
)}

</section>
    </main>
  </div>
);
}