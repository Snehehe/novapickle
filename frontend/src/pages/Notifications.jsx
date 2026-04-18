import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import { safeDistance } from '../utils/date.js';

const TYPE_ICONS = {
  match_assigned: '🏓',
  match_confirmed: '✅',
  score_submitted: '📊',
  score_confirmed: '✅',
  score_disputed: '⚠️',
  partner_request: '🤝',
  partner_accepted: '🎉',
  team_dissolved: '💔',
  tournament_qualified: '🏆',
  court_approved: '📍',
  court_rejected: '❌',
  up_for_grabs: '🔔',
};

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnread(data.unread || 0);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  async function markRead(id) {
    await api.put(`/notifications/${id}/read`).catch(() => {});
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
    setUnread((prev) => Math.max(0, prev - 1));
  }

  async function markAllRead() {
    await api.put('/notifications/read-all').catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }

  function handleClick(notif) {
    if (!notif.read) markRead(notif.id);
    try {
      const data = notif.data ? JSON.parse(notif.data) : {};
      if (data.matchId) navigate(`/match/${data.matchId}`);
      else if (data.courtId) navigate('/courts');
      else if (data.teamId) navigate('/profile');
      else if (data.tournamentWeekId) navigate('/tournament');
    } catch {}
  }

  return (
    <div className="content-with-nav">
      {/* Header */}
      <div style={{ padding: '16px', background: 'white', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 5 }}>
        <div>
          <h1 style={{ fontWeight: 800, fontSize: '1.2rem' }}>Notifications</h1>
          {unread > 0 && <span style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>{unread} unread</span>}
        </div>
        {unread > 0 && (
          <button className="btn btn-outline btn-sm" onClick={markAllRead} style={{ fontSize: '0.8rem' }}>
            Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : notifications.length === 0 ? (
        <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          <div style={{ fontSize: '3rem', marginBottom: 12 }}>🔔</div>
          <div style={{ fontWeight: 600 }}>No notifications yet</div>
          <div style={{ fontSize: '0.875rem', marginTop: 4 }}>You'll hear here when matches are assigned, scores submitted, and more.</div>
        </div>
      ) : (
        <div>
          {notifications.map((n) => {
            const icon = TYPE_ICONS[n.type] || '📢';
            const timeAgo = safeDistance(n.created_at);
            return (
              <div
                key={n.id}
                onClick={() => handleClick(n)}
                style={{
                  display: 'flex',
                  gap: 12,
                  padding: '14px 16px',
                  background: n.read ? 'white' : '#f0fdf4',
                  borderBottom: '1px solid var(--color-border)',
                  cursor: 'pointer',
                  transition: 'background 0.15s',
                  borderLeft: n.read ? '3px solid transparent' : '3px solid var(--color-green)',
                }}
              >
                <div style={{
                  width: 40, height: 40, borderRadius: '50%',
                  background: n.read ? 'var(--color-bg)' : 'var(--color-yellow)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '1.2rem', flexShrink: 0,
                }}>
                  {icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{
                    margin: 0,
                    fontSize: '0.9rem',
                    fontWeight: n.read ? 400 : 600,
                    color: 'var(--color-text)',
                    lineHeight: 1.4,
                  }}>
                    {n.message}
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                    {timeAgo}
                  </p>
                </div>
                {!n.read && (
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-green)', flexShrink: 0, marginTop: 6 }} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
