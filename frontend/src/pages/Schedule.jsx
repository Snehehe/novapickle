import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import { format, isToday, isTomorrow } from 'date-fns';
import { safeFormat, safeDate } from '../utils/date.js';

const STATUS_COLORS = {
  pending:      { bg: '#fef9c3', color: '#854d0e', label: 'Awaiting' },
  confirmed:    { bg: '#dcfce7', color: '#166534', label: 'Confirmed' },
  up_for_grabs: { bg: '#fed7aa', color: '#9a3412', label: 'Open' },
  claimed:      { bg: '#dbeafe', color: '#1d4ed8', label: 'Claimed' },
  completed:    { bg: '#f3f4f6', color: '#374151', label: 'Done' },
  expired:      { bg: '#fee2e2', color: '#991b1b', label: 'Expired' },
};

function StatusBadge({ status }) {
  const s = STATUS_COLORS[status] || STATUS_COLORS.pending;
  return (
    <span style={{
      padding: '2px 10px', borderRadius: 100, fontSize: '0.7rem',
      fontWeight: 700, background: s.bg, color: s.color, whiteSpace: 'nowrap',
    }}>
      {s.label}
    </span>
  );
}

function dateLabel(dateStr) {
  const d = safeDate(dateStr);
  if (!d) return '';
  if (isToday(d)) return 'Today';
  if (isTomorrow(d)) return 'Tomorrow';
  return format(d, 'EEEE, MMM d');
}

export default function Schedule() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending'); // 'pending' | 'open' | 'completed'
  const [claiming, setClaiming] = useState(null); // `${matchId}:${slot}`
  const [claimError, setClaimError] = useState('');
  const [claimSuccess, setClaimSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/matches/schedule');
      setMatches(Array.isArray(data) ? data : []);
    } catch {
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function claimSlot(matchId, slotNum) {
    const key = `${matchId}:${slotNum}`;
    setClaiming(key);
    setClaimError('');
    setClaimSuccess('');
    try {
      await api.post(`/matches/${matchId}/claim/${slotNum}`);
      setClaimSuccess('Slot claimed! Check your Home page for match details.');
      await load();
    } catch (e) {
      setClaimError(e.response?.data?.error || 'Failed to claim slot');
    } finally {
      setClaiming(null);
    }
  }

  // Apply filter
  const filtered = matches.filter((m) => {
    if (filter === 'open') return m.status === 'up_for_grabs';
    if (filter === 'completed') return m.status === 'completed';
    // pending = everything that hasn't happened yet (pending, confirmed, claimed)
    return ['pending', 'confirmed', 'claimed'].includes(m.status);
  });

  // Group by date
  const grouped = filtered.reduce((acc, m) => {
    const key = String(m.matchDate).slice(0, 10);
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {});
  const dates = Object.keys(grouped).sort();

  return (
    <div className="content-with-nav">
      {/* Header */}
      <div style={{
        background: 'white', borderBottom: '1px solid var(--color-border)',
        padding: '14px 16px', position: 'sticky', top: 0, zIndex: 10,
      }}>
        <h1 style={{ fontWeight: 800, fontSize: '1.15rem', margin: 0 }}>Schedule</h1>
        <p style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', margin: '2px 0 0' }}>
          All matches · next 14 days
        </p>
      </div>

      {/* Filter tabs */}
      <div style={{
        display: 'flex', background: 'white', borderBottom: '1px solid var(--color-border)',
        overflowX: 'auto',
      }}>
        {[
          { key: 'pending',   label: 'Pending' },
          { key: 'open',      label: 'Open Slots' },
          { key: 'completed', label: 'Completed' },
        ].map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} style={{
            flex: '0 0 auto', padding: '10px 18px', background: 'none', border: 'none',
            fontWeight: filter === f.key ? 700 : 500,
            color: filter === f.key ? 'var(--color-green)' : 'var(--color-text-secondary)',
            borderBottom: filter === f.key ? '2px solid var(--color-green)' : '2px solid transparent',
            cursor: 'pointer', fontSize: '0.875rem', whiteSpace: 'nowrap',
          }}>
            {f.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '12px 16px' }}>
        {claimError && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>{claimError}</div>
        )}
        {claimSuccess && (
          <div className="alert alert-success" style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{claimSuccess}</span>
            <button onClick={() => navigate('/home')} style={{ background: 'none', border: 'none', fontWeight: 700, color: 'var(--color-green)', cursor: 'pointer', fontSize: '0.875rem' }}>
              View →
            </button>
          </div>
        )}

        {loading ? (
          <div className="loading-center" style={{ paddingTop: 48 }}>
            <div className="spinner" />
          </div>
        ) : dates.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--color-text-secondary)' }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: 6 }}>No matches found</div>
            <div style={{ fontSize: '0.875rem' }}>
              {filter === 'open' ? 'No open slots right now.' : filter === 'completed' ? 'No completed matches yet.' : 'No pending matches scheduled yet.'}
            </div>
          </div>
        ) : (
          dates.map((dateStr) => (
            <div key={dateStr} style={{ marginBottom: 24 }}>
              {/* Date header */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8,
              }}>
                <span style={{
                  fontWeight: 800, fontSize: '0.9rem',
                  color: dateStr === format(new Date(), 'yyyy-MM-dd') ? 'var(--color-green)' : 'var(--color-text)',
                }}>
                  {dateLabel(dateStr)}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', fontWeight: 500 }}>
                  {safeFormat(dateStr, 'MMM d, yyyy')}
                </span>
                <div style={{ flex: 1, height: 1, background: 'var(--color-border)' }} />
                <span style={{
                  fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-text-secondary)',
                  background: 'var(--color-bg)', padding: '2px 8px', borderRadius: 100,
                }}>
                  {grouped[dateStr].length} match{grouped[dateStr].length !== 1 ? 'es' : ''}
                </span>
              </div>

              {/* Matches for this date */}
              {grouped[dateStr].map((m) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  userId={user?.id}
                  claiming={claiming}
                  onClaim={claimSlot}
                  onNavigate={(id) => navigate(`/match/${id}`)}
                />
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function MatchRow({ match: m, userId, claiming, onClaim, onNavigate }) {
  const slot1Open = m.status === 'up_for_grabs' && !m.slot1.userId && !m.slot1.teamId;
  const slot2Open = m.status === 'up_for_grabs' && !m.slot2.userId && !m.slot2.teamId;
  const hasOpenSlot = slot1Open || slot2Open;

  const isMyMatch = m.isMyMatch;

  return (
    <div
      onClick={() => onNavigate(m.id)}
      style={{
        background: isMyMatch ? '#f0fdf4' : 'white',
        border: `1px solid ${isMyMatch ? '#86efac' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius)',
        padding: '12px 14px',
        marginBottom: 8,
        cursor: 'pointer',
        transition: 'box-shadow 0.15s',
        boxShadow: isMyMatch ? '0 0 0 2px rgba(76,175,80,0.12)' : 'none',
      }}
    >
      {/* Top row: time + type + badges */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        {m.timeSlot ? (
          <span style={{
            fontWeight: 700, fontSize: '0.8rem', color: 'white',
            background: 'var(--color-green)', padding: '2px 8px', borderRadius: 6,
          }}>
            {String(m.timeSlot).slice(0, 5)}
          </span>
        ) : (
          <span style={{
            fontWeight: 600, fontSize: '0.78rem', color: 'var(--color-text-secondary)',
            background: 'var(--color-bg)', padding: '2px 8px', borderRadius: 6,
          }}>
            Time TBD
          </span>
        )}
        <span style={{
          fontSize: '0.72rem', fontWeight: 600, color: 'var(--color-text-secondary)',
          textTransform: 'uppercase', letterSpacing: '0.04em',
        }}>
          {m.isTournament ? 'Tournament' : m.type}
        </span>
        {isMyMatch && (
          <span style={{
            fontSize: '0.68rem', fontWeight: 700, background: '#dcfce7', color: '#166534',
            padding: '1px 8px', borderRadius: 100,
          }}>
            Your Match
          </span>
        )}
        <div style={{ marginLeft: 'auto' }}>
          <StatusBadge status={m.status} />
        </div>
      </div>

      {/* Players row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <PlayerSlot slot={m.slot1} slotNum={1} isOpen={slot1Open} />
        <span style={{ fontWeight: 800, color: 'var(--color-text-secondary)', fontSize: '0.9rem', flexShrink: 0 }}>vs</span>
        <PlayerSlot slot={m.slot2} slotNum={2} isOpen={slot2Open} />
      </div>

      {/* Score (if completed) */}
      {m.score && m.score.confirmed && (
        <div style={{
          fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-green)',
          background: '#f0fdf4', padding: '4px 10px', borderRadius: 6,
          display: 'inline-block', marginBottom: 6,
        }}>
          Final: {m.score.slot1} – {m.score.slot2}
        </div>
      )}

      {/* Court */}
      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" />
        </svg>
        {m.courtName}{m.courtAddress ? ` · ${m.courtAddress}` : ''}
      </div>

      {/* Claim buttons — stop propagation so card click doesn't fire */}
      {hasOpenSlot && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}
        >
          {slot1Open && (
            <button
              disabled={!!claiming}
              onClick={() => onClaim(m.id, 1)}
              style={{
                flex: 1, padding: '8px 12px', fontWeight: 700, fontSize: '0.85rem',
                background: claiming === `${m.id}:1` ? '#d1d5db' : 'var(--color-green)',
                color: 'white', border: 'none', borderRadius: 8, cursor: claiming ? 'not-allowed' : 'pointer',
              }}
            >
              {claiming === `${m.id}:1` ? 'Claiming...' : '+ Claim Slot 1'}
            </button>
          )}
          {slot2Open && (
            <button
              disabled={!!claiming}
              onClick={() => onClaim(m.id, 2)}
              style={{
                flex: 1, padding: '8px 12px', fontWeight: 700, fontSize: '0.85rem',
                background: claiming === `${m.id}:2` ? '#d1d5db' : 'var(--color-green)',
                color: 'white', border: 'none', borderRadius: 8, cursor: claiming ? 'not-allowed' : 'pointer',
              }}
            >
              {claiming === `${m.id}:2` ? 'Claiming...' : '+ Claim Slot 2'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PlayerSlot({ slot, isOpen }) {
  if (isOpen) {
    return (
      <div style={{
        flex: 1, background: '#fff7ed', border: '1.5px dashed #fb923c',
        borderRadius: 8, padding: '7px 10px', textAlign: 'center',
      }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#ea580c' }}>Open Slot</span>
      </div>
    );
  }
  return (
    <div style={{
      flex: 1, background: 'var(--color-bg)', borderRadius: 8,
      padding: '7px 10px', textAlign: 'center',
    }}>
      <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
        {slot.name || 'TBD'}
      </div>
      {slot.confirmed && (
        <div style={{ fontSize: '0.65rem', color: 'var(--color-green)', fontWeight: 600 }}>✓ Confirmed</div>
      )}
      {slot.forfeited && (
        <div style={{ fontSize: '0.65rem', color: 'var(--color-error)', fontWeight: 600 }}>Forfeited</div>
      )}
    </div>
  );
}
