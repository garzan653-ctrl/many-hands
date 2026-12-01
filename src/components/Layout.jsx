import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useData, useOnline } from '../lib/data.jsx';
import { useTheme } from '../lib/theme.jsx';
import AssistantMount from '../assistant/index.jsx';
import { Avatar, Icons, Loading, Logo } from './ui.jsx';
import Notifications, { useNotifications } from './Notifications.jsx';
const LINKS = [
  { to: '/', label: 'Home', icon: Icons.home, end: true },
  { to: '/issues', label: 'Issues', icon: Icons.issues },
  { to: '/calendar', label: 'Calendar', icon: Icons.calendar },
  { to: '/members', label: 'Members', icon: Icons.members },
  { to: '/messages', label: 'Messages', icon: Icons.messages },
  { to: '/me', label: 'Me', icon: Icons.me },
];
const ADMIN_LINK = { to: '/admin', label: 'Admin', icon: Icons.admin };

// One <nav>: a bottom bar under 900px, a left sidebar from 900px up.
export default function Layout() {
  return (
    <Notifications>
      <LayoutContent />
    </Notifications>
  );
}

function LayoutContent() {
  const { unreadCount } = useNotifications();
  const { member, isAdmin } = useAuth();
  const { dark, toggle } = useTheme();
  const links = isAdmin ? [...LINKS, ADMIN_LINK] : LINKS;
  const { loading } = useData();
  const online = useOnline();
  const { pathname } = useLocation();

  // Scroll to the top on a new page, but not when a dialog opens over the current one.
  const page = pathname.replace(/\/(tasks\/.*|edit|new)$/, '');
  useEffect(() => {
    // 'instant', so the CSS smooth scrolling for in-page links doesn't animate a page change.
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [page]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand">
          <Logo size={30} />
          Many Hands
        </NavLink>
        <nav
  aria-label="Main"
  className="nav-links"
  style={{
    gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))`
  }}
>
  {links.map(({ to, label, icon: Icon, end }) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      className="nav-link"
    >
      <Icon />
      {label}

      {to === '/messages' && unreadCount > 0 && (
        <span
          className="message-unread-badge"
          aria-label={`${unreadCount} unread conversations`}
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </NavLink>
  ))}
</nav>
        <button type="button" className="sidebar-theme" role="switch" aria-checked={dark} onClick={toggle}>
          {dark ? <Icons.sun /> : <Icons.moon />}
          {dark ? 'Light mode' : 'Dark mode'}
        </button>
        {member && (
          <NavLink to="/me" className="sidebar-me">
            <Avatar id={member.id} name={member.name} size={32} />
            <span>{member.name}</span>
          </NavLink>
        )}
      </aside>
      <main className="content">
        {!online && (
          <div role="status" className="offline-pill">
            <Icons.offline />
            You're offline. What you've already seen is saved on this device.
          </div>
        )}
        {loading ? <Loading /> : <Outlet />}
      </main>
      {!loading && <AssistantMount />}
    </div>
  );
}

// The small centered title bar at the top of each mobile screen.
export function TopBar({ children }) {
  return <header className="topbar">{children}</header>;
}
