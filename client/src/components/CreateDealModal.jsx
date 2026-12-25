import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Building2, Package, IndianRupee, X } from 'lucide-react';

export default function CreateDealModal({ open, options, value, onChange, onSubmit, onClose, loading, formatCurrency, editing = false }) {
  const selectedProduct = options.products.find((product) => product._id === value.productId);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return createPortal((
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            className="modal-card create-deal-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Edit deal' : 'Create new deal'}
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
          >
            <div className="modal-header">
              <div>
                <span className="eyebrow">{editing ? 'Update opportunity' : 'New opportunity'}</span>
                <h2>{editing ? 'Edit deal' : 'Create a deal'}</h2>
                <p>Set up the customer, product, and value.</p>
              </div>
              <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <form className="deal-form" onSubmit={onSubmit}>
              <label className="form-field form-field-full">
                <span>Deal title</span>
                <input
                  type="text"
                  value={value.title}
                  onChange={(event) => onChange({ ...value, title: event.target.value })}
                  placeholder="e.g. Acme annual CRM expansion"
                  required
                />
              </label>

              <label className="form-field">
                <span><Building2 size={15} /> Customer</span>
                <select
                  value={value.customerId}
                  onChange={(event) => onChange({ ...value, customerId: event.target.value })}
                  required
                >
                  <option value="">Select customer</option>
                  {options.customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>{customer.name}</option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span><Package size={15} /> Product</span>
                <select
                  value={value.productId}
                  onChange={(event) => onChange({ ...value, productId: event.target.value })}
                  required
                >
                  <option value="">Select product</option>
                  {options.products.map((product) => (
                    <option key={product._id} value={product._id}>{product.name} — {formatCurrency(product.price)}</option>
                  ))}
                </select>
              </label>

              <label className="form-field form-field-full">
                <span><IndianRupee size={15} /> Deal amount</span>
                <div className="amount-input">
                  <span>₹</span>
                  <input
                    type="number"
                    min="1"
                    value={value.amount}
                    onChange={(event) => onChange({ ...value, amount: event.target.value })}
                    placeholder="0"
                    required
                  />
                </div>
              </label>

              {selectedProduct && (
                <div className="product-summary form-field-full">
                  <div>
                    <span>Selected product</span>
                    <strong>{selectedProduct.name}</strong>
                  </div>
                  <strong>{formatCurrency(selectedProduct.price)}</strong>
                </div>
              )}

              <div className="modal-actions form-field-full">
                <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
                <button className="primary-button" type="submit" disabled={loading}>
                  {loading ? (editing ? 'Saving deal...' : 'Creating deal...') : (editing ? 'Save changes' : 'Create deal')}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  ), document.body);
}
