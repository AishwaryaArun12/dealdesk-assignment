import { LayoutDashboard, BriefcaseBusiness, FileText, CheckCircle, Bell, MessageSquare, Settings, LogOut, FlaskConical } from 'lucide-react';

export default function Sidebar({ activePage, setActivePage, user, onLogout }) {
  const items = [
    ['Dashboard', LayoutDashboard], ['Deals', BriefcaseBusiness], ['Approvals', CheckCircle],
    ['Invoices', FileText], ['Messages', MessageSquare], ['Notifications', Bell]
  ].filter(([name]) => name !== 'Approvals' || user?.permissions?.includes('discount.approve'));
  items.push(['Acceptance Lab', FlaskConical]);

  return (
    <aside className="sidebar">
      <div className="brand">Deal<span>Desk.</span></div>
      <div className="nav-label">Workspace</div>
      {items.map(([name, Icon]) => (
        <button key={name} type="button" className={`nav-item ${activePage === name ? 'active' : ''}`} onClick={() => setActivePage(name)}>
          <Icon size={18} /><span>{name}</span>
        </button>
      ))}
      {user?.permissions?.includes('config.manage') && (
        <>
          <div className="nav-label">Administration</div>
          <button type="button" className={`nav-item ${activePage === 'Settings' ? 'active' : ''}`} onClick={() => setActivePage('Settings')}>
            <Settings size={18} /><span>Settings</span>
          </button>
        </>
      )}
      <div style={{ flex: 1 }} />
      <button type="button" className="nav-item" onClick={onLogout}><LogOut size={18} /><span>Logout</span></button>
    </aside>
  );
}
