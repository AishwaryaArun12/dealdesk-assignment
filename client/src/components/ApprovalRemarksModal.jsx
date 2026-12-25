import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';

export default function ApprovalRemarksModal({ decision, busy, onClose, onSubmit }) {
  const [remarks, setRemarks] = useState('');
  const inputRef = useRef(null);
  const rejecting = decision?.action === 'reject';

  useEffect(() => {
    if (!decision) return;
    setRemarks('');
    inputRef.current?.focus();
  }, [decision]);

  return (
    <AnimatePresence>
      {decision && (
        <motion.div className="modal-backdrop app-dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
          <motion.section className="modal-card approval-decision-dialog" role="dialog" aria-modal="true" aria-labelledby="approval-dialog-title" initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}>
            <div className="modal-header">
              <div>
                <span className={`eyebrow ${rejecting ? 'danger-text' : ''}`}>{rejecting ? 'Decline request' : 'Review request'}</span>
                <h2 id="approval-dialog-title">{rejecting ? 'Reject discount?' : 'Approve discount?'}</h2>
                <p>{decision.title}</p>
              </div>
              <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Close dialog"><X size={18} /></button>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); onSubmit(remarks.trim()); }}>
              <label className="form-field form-field-full">
                <span>{rejecting ? 'Reason for rejection' : 'Remarks'}{rejecting ? ' *' : ' (optional)'}</span>
                <textarea ref={inputRef} value={remarks} onChange={(event) => setRemarks(event.target.value)} rows={4} maxLength={1000} required={rejecting} placeholder={rejecting ? 'Explain why this request is being rejected' : 'Add a note for the approval history'} />
              </label>
              <div className="approval-dialog-footer"><span>{remarks.length}/1000</span><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className={rejecting ? 'danger-button' : 'primary-button'} disabled={busy || (rejecting && !remarks.trim())}><Check size={15} />{busy ? 'Saving…' : rejecting ? 'Reject request' : 'Approve request'}</button></div></div>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
