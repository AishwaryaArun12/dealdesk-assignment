import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info
};

export default function Toast({ toast, onDismiss }) {
  const Icon = icons[toast?.type] || Info;

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          className={`app-toast ${toast.type || 'info'}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
        >
          <Icon size={19} aria-hidden="true" />
          <div className="app-toast-copy">
            <strong>{toast.type === 'error' ? 'Something went wrong' : toast.type === 'success' ? 'Done' : 'Update'}</strong>
            <span>{toast.message}</span>
          </div>
          <button type="button" className="app-toast-close" onClick={onDismiss} aria-label="Dismiss notification"><X size={16} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
