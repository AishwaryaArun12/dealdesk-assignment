import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Send, MessageCircle, UserRound } from 'lucide-react';

export default function ChatPanel({ deal, messages, value, onChange, onSubmit, onTyping, typingUsers = [], onlineUserIds = [], threadParticipant, user, compact = false }) {
  const endRef = useRef(null);
  const typingTimerRef = useRef(null);
  const typingStartedRef = useRef(false);
  const onTypingRef = useRef(onTyping);

  useEffect(() => {
    onTypingRef.current = onTyping;
  }, [onTyping]);

  function stopTyping(dealId = deal?._id) {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;
    if (typingStartedRef.current && dealId) onTypingRef.current?.(false, dealId);
    typingStartedRef.current = false;
  }

  useEffect(() => () => stopTyping(deal?._id), [deal?._id]);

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

  function handleMessageChange(event) {
    const nextValue = event.target.value;
    onChange(nextValue);

    if (nextValue.trim()) {
      typingStartedRef.current = true;
      onTypingRef.current?.(true, deal._id);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => stopTyping(deal._id), 1400);
    } else {
      stopTyping(deal._id);
    }
  }

  function handleSubmit(event) {
    stopTyping(deal._id);
    onSubmit(event);
  }

  return (
    <section className={`chat-panel ${compact ? 'chat-panel-compact' : ''}`}>
      <header className="chat-header">
        <div className="chat-avatar"><UserRound size={18} /></div>
        <div className="chat-header-copy">
          <h3>{deal.title}</h3>
          <p><span className={`presence-dot ${threadParticipant === false || !onlineUserIds.length ? 'offline' : ''}`} /> {threadParticipant === false ? 'Not in this conversation yet' : onlineUserIds.length ? `${onlineUserIds.length} online` : 'Offline'}</p>
        </div>
        {deal.status && <span className="status-badge">{deal.status.replace('_', ' ')}</span>}
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-no-messages">
            <div className="chat-empty-icon"><MessageCircle size={22} /></div>
            <strong>{threadParticipant === false ? 'You are not a participant yet' : 'No messages yet'}</strong>
            <span>{threadParticipant === false ? 'Send a message to join this deal conversation.' : 'Start the conversation with your team.'}</span>
          </div>
        ) : (
          <>
            {messages.map((message, index) => {
              const senderId = String(message.senderId?._id || message.senderId || '');
              const own = senderId && senderId === currentUserId;
              const senderName = message.senderId?.name || 'Team member';
              const wasRead = own && (message.readBy || []).some((readerId) => String(readerId?._id || readerId) !== senderId);

              return (
                <motion.div
                  key={message._id || index}
                  className={`message-row ${own ? 'own' : ''}`}
                  initial={{ opacity: 0, y: 7 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div className="message-content">
                    <div className="message-meta">
                      {!own && <div className="message-avatar">{senderName.charAt(0).toUpperCase()}</div>}
                      <strong>{own ? 'You' : senderName}</strong>
                      {message.createdAt && <time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
                    </div>
                    <div className="message-bubble">{message.message}</div>
                    {own && <span className={`message-read-receipt ${wasRead ? 'is-read' : ''}`}>{wasRead ? 'Read' : 'Sent'}</span>}
                  </div>
                </motion.div>
              );
            })}
            <div ref={endRef} />
          </>
        )}
      </div>

      {typingUsers.length > 0 && <div className="chat-typing-indicator" role="status">{typingUsers.map((person) => person.name).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing<span className="typing-dots"><i /><i /><i /></span></div>}

      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          value={value}
          onChange={handleMessageChange}
          onBlur={() => stopTyping(deal._id)}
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
