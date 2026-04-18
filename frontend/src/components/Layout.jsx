import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import NotificationBell from './NotificationBell.jsx';
import Logo from './Logo.jsx';

const navItems = [
  { to: '/home',     label: 'Home',     icon: HomeIcon },
  { to: '/schedule', label: 'Schedule', icon: CalendarIcon },
  { to: '/courts',   label: 'Courts',   icon: CourtIcon },
  { to: '/leaderboard', label: 'Ranks', icon: TrophyIcon },
  { to: '/profile',  label: 'Profile',  icon: UserIcon },
];

export default function Layout() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      {/* Top bar */}
      <header style={{
        background: 'white',
        borderBottom: '1px solid var(--color-border)',
        paddingTop: 'calc(var(--safe-top) + 12px)',
        paddingBottom: '10px',
        paddingLeft: '16px',
        paddingRight: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 20,
        maxWidth: '100%',
      }}>
        <Logo size="sm" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <NotificationBell />
        </div>
      </header>

      {/* Main content */}
      <main style={{ flex: 1, overflow: 'auto' }}>
        <div style={{ maxWidth: 'var(--max-width)', margin: '0 auto', width: '100%' }}>
          <Outlet />
        </div>
      </main>

      {/* Bottom navigation */}
      <nav style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        background: 'white',
        borderTop: '1px solid var(--color-border)',
        display: 'flex',
        height: 'calc(var(--nav-height) + var(--safe-bottom))',
        paddingBottom: 'var(--safe-bottom)',
        zIndex: 20,
        maxWidth: '100%',
      }}>
        <div style={{
          display: 'flex',
          width: '100%',
          maxWidth: 'var(--max-width)',
          margin: '0 auto',
        }}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              style={({ isActive }) => ({
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                textDecoration: 'none',
                color: isActive ? 'var(--color-green)' : 'var(--color-text-secondary)',
                fontSize: '0.65rem',
                fontWeight: isActive ? 700 : 500,
                padding: '6px 0',
                transition: 'color 0.15s',
              })}
            >
              {({ isActive }) => (
                <>
                  <item.icon size={22} active={isActive} />
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

function HomeIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={active ? 'var(--color-green)' : 'none'} stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      <polyline points="9,22 9,12 15,12 15,22" />
    </svg>
  );
}

function CourtIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <path d="M12 3a9 9 0 00-3 9 9 9 0 003 9" />
      <path d="M12 3a9 9 0 013 9 9 9 0 01-3 9" />
    </svg>
  );
}

function TrophyIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={active ? 'var(--color-green)' : 'none'} stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <polyline points="6,9 6,2 18,2 18,9" />
      <path d="M6 9a6 6 0 0012 0" />
      <line x1="12" y1="15" x2="12" y2="22" />
      <line x1="8" y1="22" x2="16" y2="22" />
    </svg>
  );
}

function CalendarIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function BracketIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <rect x="3" y="3" width="6" height="4" rx="1" />
      <rect x="3" y="17" width="6" height="4" rx="1" />
      <rect x="15" y="10" width="6" height="4" rx="1" />
      <line x1="9" y1="5" x2="12" y2="5" />
      <line x1="9" y1="19" x2="12" y2="19" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="12" y1="12" x2="15" y2="12" />
    </svg>
  );
}

function UserIcon({ size, active }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={active ? 'var(--color-green)' : 'none'} stroke={active ? 'var(--color-green)' : 'currentColor'} strokeWidth="2">
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}
