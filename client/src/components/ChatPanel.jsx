import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Send, MessageCircle, UserRound } from 'lucide-react';

export default function ChatPanel({ deal, messages, value, onChange, onSubmit, user, compact = false }) {
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  if (!deal) {
    return (
      <div className="chat-panel chat-empty">
        <div className="chat-empty-icon"><MessageCircle size={26} /></div>
        <h3>Select a conversation</h3>
        <p>Choose a deal to view its team chat.</p>
      </div>
    );
  }

  const currentUserId = String(user?._id || user?.id || '');

  return (
    <section className={`chat-panel ${compact ? 'chat-panel-compact' : ''}`}>
      <header className="chat-header">
        <div className="chat-avatar"><UserRound size={18} /></div>
        <div className="chat-header-copy">
          <h3>{deal.title}</h3>
          <p><span className="presence-dot" /> Deal conversation</p>
        </div>
        {deal.status && <span className="status-badge">{deal.status.replace('_', ' ')}</span>}
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-no-messages">
            <div className="chat-empty-icon"><MessageCircle size={22} /></div>
            <strong>No messages yet</strong>
            <span>Start the conversation with your team.</span>
          </div>
        ) : (
          <>
            {messages.map((message, index) => {
              const senderId = String(message.senderId?._id || message.senderId || '');
              const own = senderId && senderId === currentUserId;
              const senderName = message.senderId?.name || 'Team member';

              return (
                <motion.div
                  key={message._id || index}
                  className={`message-row ${own ? 'own' : ''}`}
                  initial={{ opacity: 0, y: 7 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {!own && <div className="message-avatar">{senderName.charAt(0).toUpperCase()}</div>}
                  <div className="message-content">
                    <div className="message-meta">
                      <strong>{own ? 'You' : senderName}</strong>
                      {message.createdAt && <time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
                    </div>
                    <div className="message-bubble">{message.message}</div>
                  </div>
                </motion.div>
              );
            })}
            <div ref={endRef} />
          </>
        )}
      </div>

      <form className="chat-composer" onSubmit={onSubmit}>
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Write a message..."
          aria-label="Message"
        />
        <button type="submit" className="chat-send-button" disabled={!value.trim()} aria-label="Send message">
          <Send size={17} />
        </button>
      </form>
    </section>
  );
}
