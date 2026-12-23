import { motion } from 'framer-motion';
import { Bell, CheckCircle2, ReceiptText, MessageSquare, BadgeCheck, Trash2 } from 'lucide-react';

const notificationMeta = {
  DISCOUNT_REQUEST: { icon: CheckCircle2, color: 'amber', label: 'Approval request' },
  APPROVAL_UPDATE: { icon: BadgeCheck, color: 'green', label: 'Approval update' },
  INVOICE_STATUS: { icon: ReceiptText, color: 'blue', label: 'Invoice update' },
  NEW_MESSAGE: { icon: MessageSquare, color: 'purple', label: 'New message' }
};

export default function NotificationsPage({ notifications, onClear }) {
  return (
    <div className="notifications-page panel">
      <div className="panel-header"><div><span className="eyebrow">Live activity</span><h3>Notifications</h3><p className="panel-subtitle">Approval, invoice and deal updates from the live event layer.</p></div>{notifications.length > 0 && <button className="secondary-button" onClick={onClear}><Trash2 size={15} /> Clear all</button>}</div>
      {notifications.length === 0 ? <div className="notification-empty"><div><Bell size={28} /></div><h3>You're all caught up</h3><p>New workflow activity will appear here in real time.</p></div> : (
        <div className="notification-list scroll-list">
          {notifications.map((item, index) => {
            const meta = notificationMeta[item.type] || { icon: Bell, color: 'gray', label: item.type || 'Notification' };
            const Icon = meta.icon;
            return <motion.div className="notification-card" key={`${item.dealId || item.invoiceId || item.type}-${index}`} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(index * 0.04, 0.2) }}><div className={`notification-icon ${meta.color}`}><Icon size={18} /></div><div className="notification-copy"><div className="notification-title"><strong>{meta.label}</strong><span>Just now</span></div><p>{item.message}</p>{item.status && <span className={`status-badge ${item.status}`}>{item.status.replace('_', ' ')}</span>}</div></motion.div>;
          })}
        </div>
      )}
    </div>
  );
}
