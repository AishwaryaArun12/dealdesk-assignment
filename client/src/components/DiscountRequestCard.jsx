import { motion } from 'framer-motion';
import { Percent, Send } from 'lucide-react';

export default function DiscountRequestCard({ deal, value, onChange, onSubmit, loading, formatCurrency }) {
  const discountAmount = Number(deal.amount || 0) * (Number(value || 0) / 100);

  return (
    <motion.div className="discount-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="discount-heading">
        <div className="discount-icon"><Percent size={19} /></div>
        <div>
          <span className="eyebrow">Approval workflow</span>
          <h3>Request a discount</h3>
          <p>Choose a discount to route {deal.title} through the approval chain.</p>
        </div>
      </div>

      <form className="discount-form" onSubmit={onSubmit}>
        <label className="form-field">
          <span>Discount percentage</span>
          <div className="discount-input">
            <input
              type="number"
              min="0.01"
              max="100"
              step="0.01"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="0.00"
              required
            />
            <span>%</span>
          </div>
        </label>

        <div className="discount-preview">
          <div><span>Current value</span><strong>{formatCurrency(deal.amount)}</strong></div>
          <div><span>Estimated discount</span><strong>{formatCurrency(discountAmount)}</strong></div>
          <div><span>Final value</span><strong>{formatCurrency(Number(deal.amount) - discountAmount)}</strong></div>
        </div>

        <button className="primary-button discount-submit" type="submit" disabled={loading || !value}>
          <Send size={16} />
          {loading ? 'Submitting...' : 'Submit for approval'}
        </button>
      </form>
    </motion.div>
  );
}
