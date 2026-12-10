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
  TrendingUp
} from 'lucide-react';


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
 


if (!token) {
  return (
    <div className="login-page">
      <div className="login-decoration login-decoration-one"></div>
      <div className="login-decoration login-decoration-two"></div>

      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo">
            <BriefcaseBusiness size={27} />
          </div>
          <h1>Deal<span>Desk.</span></h1>
          <p>Smart sales. Simplified workflow.</p>
        </div>

        <div className="login-heading">
          <h2>Welcome back</h2>
          <p>Sign in to continue to your workspace.</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">
          <div className="login-field">
            <label htmlFor="login-email">Email address</label>
            <input
              id="login-email"
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="login-button">
            Sign In
          </button>
        </form>

        <div className="login-footer">
          Secure access to your sales workspace
        </div>
      </div>
    </div>
  );
}



return (
  <div className="app-layout">
    <aside className="sidebar">
      <div className="brand">Deal<span>Desk.</span></div>

      <div className="nav-label">Workspace</div>

      {[
        { name: 'Dashboard', icon: LayoutDashboard },
        { name: 'Deals', icon: BriefcaseBusiness },
        { name: 'Approvals', icon: CheckCircle },
        { name: 'Invoices', icon: FileText },
        { name: 'Messages', icon: MessageSquare },
        { name: 'Notifications', icon: Bell }
      ].map(item => {
        const Icon = item.icon;

        return (
          <div
            key={item.name}
            className={`nav-item ${activePage === item.name ? 'active' : ''}`}
            onClick={() => setActivePage(item.name)}
          >
            <Icon size={18} />
            <span>{item.name}</span>
          </div>
        );
      })}

      {user?.permissions?.includes('config.manage') && (
        <>
          <div className="nav-label">Administration</div>
          <div
            className={`nav-item ${activePage === 'Settings' ? 'active' : ''}`}
            onClick={() => setActivePage('Settings')}
          >
            <Settings size={18} />
            <span>Settings</span>
          </div>
        </>
      )}

      <div style={{ flex: 1 }} />

      <div className="nav-item" onClick={handleLogout}>
        <LogOut size={18} />
        <span>Logout</span>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="page-title">{activePage}</div>

        <div className="topbar-user">
          <div className="avatar">
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div>
            <div>{user?.name || 'User'}</div>
            <small>{user?.role || 'Member'}</small>
          </div>
        </div>
      </header>

      <section className="content">
        {activePage === 'Dashboard' && (
          <>
            <div className="welcome-section">
              <h2>Welcome back, {user?.name || 'User'}!</h2>
              <p>Here's what's happening with your sales workspace.</p>
            </div>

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
    <span className="status-badge">{totalDeals} deals</span>

    <button
      className="primary-button"
      onClick={openCreateDealForm}
    >
      + Create Deal
    </button>
  </div>
</div>

{showCreateDeal && (
  <div style={{
    padding: 20,
    marginBottom: 20,
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: 10
  }}>
    <h3>Create New Deal</h3>

    <form
      onSubmit={submitNewDeal}
      style={{
        display: 'grid',
        gap: 12,
        maxWidth: 500
      }}
    >
      <input
        type="text"
        placeholder="Deal title"
        value={newDeal.title}
        onChange={e => setNewDeal({ ...newDeal, title: e.target.value })}
        required
        style={{ padding: 12 }}
      />

      <select
        value={newDeal.customerId}
        onChange={e => setNewDeal({ ...newDeal, customerId: e.target.value })}
        required
        style={{ padding: 12 }}
      >
        <option value="">Select customer</option>
        {dealOptions.customers.map(customer => (
          <option key={customer._id} value={customer._id}>
            {customer.name}
          </option>
        ))}
      </select>

      <select
        value={newDeal.productId}
        onChange={e => setNewDeal({ ...newDeal, productId: e.target.value })}
        required
        style={{ padding: 12 }}
      >
        <option value="">Select product</option>
        {dealOptions.products.map(product => (
          <option key={product._id} value={product._id}>
            {product.name} — {formatCurrency(product.price)}
          </option>
        ))}
      </select>

      <input
        type="number"
        placeholder="Deal amount"
        min="1"
        value={newDeal.amount}
        onChange={e => setNewDeal({ ...newDeal, amount: e.target.value })}
        required
        style={{ padding: 12 }}
      />

      <div style={{ display: 'flex', gap: 10 }}>
        <button
          className="primary-button"
          type="submit"
          disabled={createDealLoading}
        >
          {createDealLoading ? 'Creating...' : 'Create Deal'}
        </button>

        <button
          className="warning-button"
          type="button"
          onClick={() => setShowCreateDeal(false)}
        >
          Cancel
        </button>
      </div>
    </form>
  </div>
)}

            {deals.length === 0 ? (
              <div className="empty-state">No deals found.</div>
            ) : (
              <ul className="deal-list">
                {deals.map(deal => (
                  <li
                    key={deal._id}
                    className="deal-row"
                    onClick={() => selectDeal(deal)}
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
                      <span className="status-badge">{deal.status}</span>
                    </div>
                  </li>
                ))}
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

          <form
            onSubmit={submitDiscountRequest}
            style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
          >
            <input
              type="number"
              min="0.01"
              max="100"
              step="0.01"
              placeholder="Discount percentage"
              value={discountPercentage}
              onChange={e => setDiscountPercentage(e.target.value)}
              required
              style={{
                padding: 12,
                border: '1px solid #dce1eb',
                borderRadius: 7,
                width: 200
              }}
            />

            <button
              className="primary-button"
              type="submit"
              disabled={discountLoading}
            >
              {discountLoading ? 'Submitting...' : 'Submit Discount Request'}
            </button>
          </form>
        </div>
      )}

    <h3>{selectedDeal.title} — Chat</h3>
                <div style={{
                  border: '1px solid #e9edf4',
                  padding: 15,
                  minHeight: 120,
                  maxHeight: 250,
                  overflowY: 'auto',
                  marginTop: 12
                }}>
                  {messages.map((msg, index) => (
                    <p key={index} style={{ marginBottom: 10 }}>
                      <strong>{msg.senderId?.name || 'User'}:</strong> {msg.message}
                    </p>
                  ))}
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

        <span className={`status-badge ${invoice.status}`}>
          {invoice.status}
        </span>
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

      {deals.length === 0 ? (
        <div className="empty-state">No deals available.</div>
      ) : (
        deals.map(deal => (
          <div
            key={deal._id}
            className="deal-row"
            onClick={() => selectDeal(deal)}
            style={{
              cursor: 'pointer',
              background:
                selectedDeal?._id === deal._id
                  ? '#eff6ff'
                  : 'transparent'
            }}
          >
            <div>
              <div className="deal-title">{deal.title}</div>
              <div className="deal-meta">
                {deal.customerId?.name || 'Unknown Customer'}
              </div>
            </div>
          </div>
        ))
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
          <div
            style={{
              minHeight: 300,
              maxHeight: 400,
              overflowY: 'auto',
              padding: 12
            }}
          >
            {messages.length === 0 ? (
              <div className="empty-state">
                No messages yet. Start the conversation!
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  key={message._id || index}
                  style={{
                    padding: 12,
                    marginBottom: 10,
                    background: '#f1f5f9',
                    borderRadius: 8
                  }}
                >
                  <strong>
                    {message.senderId?.name || 'User'}
                  </strong>
                  <div>{message.message}</div>
                  <small>
                    {message.createdAt
                      ? new Date(message.createdAt).toLocaleString()
                      : ''}
                  </small>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={sendMessage}
            style={{
              display: 'flex',
              gap: 10,
              marginTop: 12
            }}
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

            <button
              className="primary-button"
              type="submit"
              disabled={!chatInput.trim()}
            >
              Send
            </button>
          </form>
        </>
      )}
    </div>
  </div>
)}

</section>
    </main>
  </div>
);
}