
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/auth.jsx';
import { useData } from '../lib/data.jsx';
import { subscribeToConversations } from '../lib/chat.js';

const NotificationContext = createContext({
  unreadCount: 0,
  unreadIds: [],
});

export function useNotifications() {
  return useContext(NotificationContext);
}

export default function Notifications({ children }) {
  const { user } = useAuth();
  const { nameOf } = useData();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [conversations, setConversations] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [readIds, setReadIds] = useState({});
  const [visible, setVisible] = useState(
    !document.hidden
  );

  const alertTimersRef = useRef(new Map());
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const storageKey = `many-hands-read-${user?.uid}`;

  useEffect(() => {
    function handleVisibility() {
      setVisible(!document.hidden);
    }

    document.addEventListener(
      'visibilitychange',
      handleVisibility
    );

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibility
      );
    };
  }, []);

  useEffect(() => {
    if (!user?.uid) return;

    setAlerts([]);
    setConversations([]);

    try {
      setReadIds(
        JSON.parse(localStorage.getItem(storageKey) || '{}')
      );
    } catch {
      setReadIds({});
    }

    let initialized = false;
    const previousMessages = new Map();

    return subscribeToConversations(
      user.uid,
      (rows) => {
        const incoming = [];

        rows.forEach((conversation) => {
          const previousId = previousMessages.get(
            conversation.id
          );

          const messageId = conversation.lastMessageId;

          const isIncoming =
            messageId &&
            conversation.lastSenderId &&
            conversation.lastSenderId !== user.uid;

          const isOpen =
            pathRef.current ===
              `/messages/${conversation.id}` &&
            !document.hidden;

          if (
            initialized &&
            isIncoming &&
            previousId !== messageId &&
            !isOpen
          ) {
            incoming.push({
              id: messageId,
              conversationId: conversation.id,
              senderId: conversation.lastSenderId,
              text: conversation.lastMessage,
            });
          }

          previousMessages.set(
            conversation.id,
            messageId
          );
        });

        if (incoming.length) {
          setAlerts((current) =>
            [...incoming, ...current].slice(0, 3)
          );
        }

        initialized = true;
        setConversations(rows);
      },
      (error) => {
        console.error('Notification error:', error);
      }
    );
  }, [user?.uid, storageKey]);

  useEffect(() => {
    if (!visible) return;

    const opened = conversations.find(
      (conversation) =>
        pathname === `/messages/${conversation.id}`
    );

    if (!opened?.lastMessageId) return;

    setReadIds((current) => {
      if (current[opened.id] === opened.lastMessageId) {
        return current;
      }

      const updated = {
        ...current,
        [opened.id]: opened.lastMessageId,
      };

      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify(updated)
        );
      } catch (error) {
        console.error(error);
      }

      return updated;
    });

    setAlerts((current) =>
      current.filter(
        (alert) => alert.conversationId !== opened.id
      )
    );
  }, [pathname, conversations, storageKey, visible]);

  // Automatically dismiss notifications after five seconds.
useEffect(() => {
  const timers = alertTimersRef.current;
  const activeIds = new Set(
    alerts.map((alert) => alert.id)
  );

  for (const [id, timer] of timers) {
    if (!activeIds.has(id)) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  alerts.forEach((alert) => {
    if (!timers.has(alert.id)) {
      const timer = setTimeout(() => {
        timers.delete(alert.id);

        setAlerts((current) =>
          current.filter(
            (item) => item.id !== alert.id
          )
        );
      }, 8000);

      timers.set(alert.id, timer);
    }
  });
}, [alerts]);

// Clean up notification timers when leaving the app.
useEffect(() => {
  const timers = alertTimersRef.current;

  return () => {
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
  };
}, []);
  const unreadIds = conversations
    .filter(
      (conversation) =>
        conversation.lastMessageId &&
        conversation.lastSenderId &&
        conversation.lastSenderId !== user?.uid &&
        readIds[conversation.id] !==
          conversation.lastMessageId
    )
    .map((conversation) => conversation.id);

  function dismiss(id) {
    setAlerts((current) =>
      current.filter((alert) => alert.id !== id)
    );
  }

  function openMessage(alert) {
    dismiss(alert.id);
    navigate(`/messages/${alert.conversationId}`);
  }

 
  return (
    <NotificationContext.Provider
      value={{
        unreadCount: unreadIds.length,
        unreadIds,
      }}
    >
      {children}

      {createPortal(
        <div
          className="message-notifications"
          aria-live="polite"
        >
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="message-notification"
            >
              <button
                type="button"
                className="notification-open"
                onClick={() => openMessage(alert)}
              >
                <strong>
                  New message from {nameOf(alert.senderId)}
                </strong>

                <span>{alert.text}</span>

                <small>Tap to open conversation</small>
              </button>

              <button
                type="button"
                className="notification-close"
                aria-label="Dismiss notification"
                onClick={() => dismiss(alert.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </NotificationContext.Provider>
  );
}


