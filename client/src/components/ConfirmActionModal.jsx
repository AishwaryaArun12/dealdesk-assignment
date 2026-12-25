import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmActionModal({ action, busy, onClose, onConfirm }) {
  return (
    <AnimatePresence>
      {action && (
        <motion.div className="modal-backdrop app-dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
          <motion.section className="modal-card approval-decision-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-action-title" initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}>
            <div className="modal-header">
              <div>
                <span className="eyebrow danger-text">Please confirm</span>
                <h2 id="confirm-action-title">{action.title}</h2>
                <p>{action.message}</p>
              </div>
              <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Close dialog"><X size={18} /></button>
            </div>
            <div className="modal-actions confirm-action-footer"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Keep invoice</button><button type="button" className="danger-button" onClick={onConfirm} disabled={busy}><AlertTriangle size={15} />{busy ? 'Cancelling…' : 'Cancel invoice'}</button></div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
