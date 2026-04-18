import { useState, useEffect } from 'react';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import { safeFormat } from '../utils/date.js';

export default function Leaderboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'singles' | 'doubles'

  useEffect(() => {
    api.get('/leaderboard').then(({ data }) => setData(data)).finally(() => setLoading(false));
  }, []);

  const filtered = data?.leaderboard?.filter((r) => filter === 'all' || r.type === filter) || [];

  const getRankIcon = (rank) => {
    if (rank === 1) return '1st';
    if (rank === 2) return '2nd';
    if (rank === 3) return '3rd';
    return null;
  };

  const isMe = (entry) => entry.id === user?.id;

  return (
    <div className="content-with-nav">
      {/* Header */}
      <div style={{ background: 'linear-gradient(135deg, var(--color-yellow), #e8d800)', padding: '20px 16px' }}>
        <h1 style={{ fontWeight: 800, fontSize: '1.4rem', marginBottom: 2 }}>Leaderboard</h1>
        {data?.weekStart && (
          <p style={{ fontSize: '0.85rem', color: '#555' }}>
            Week of {safeFormat(data.weekStart, 'MMM d')} – {safeFormat(data.weekEnd, 'MMM d, yyyy')}
          </p>
        )}
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', background: 'white', borderBottom: '1px solid var(--color-border)' }}>
        {[['all', 'All'], ['singles', 'Singles'], ['doubles', 'Doubles']].map(([val, label]) => (
          <button
            key={val}
            onClick={() => setFilter(val)}
            style={{
              flex: 1, padding: '12px 0', background: 'none', border: 'none',
              fontWeight: filter === val ? 700 : 500,
              color: filter === val ? 'var(--color-green)' : 'var(--color-text-secondary)',
              borderBottom: filter === val ? '2px solid var(--color-green)' : '2px solid transparent',
              cursor: 'pointer', fontSize: '0.9rem',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--color-text-secondary)' }}>
            <div style={{ fontWeight: 600 }}>No results yet this week</div>
          <div style={{ fontSize: '0.875rem', marginTop: 4 }}>Play Mon–Thu to appear here</div>
        </div>
      ) : (
        <div style={{ padding: '8px 0' }}>
          {/* Column headers */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '40px 1fr 32px 32px 32px 44px 44px',
            gap: 4,
            padding: '8px 16px',
            fontSize: '0.68rem',
            fontWeight: 700,
            color: 'var(--color-text-secondary)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            borderBottom: '1px solid var(--color-border)',
          }}>
            <div>#</div>
            <div>Player / Team</div>
            <div style={{ textAlign: 'center' }}>W</div>
            <div style={{ textAlign: 'center' }}>L</div>
            <div style={{ textAlign: 'center' }}>T</div>
            <div style={{ textAlign: 'center' }}>+/-</div>
            <div style={{ textAlign: 'center' }}>Win%</div>
          </div>

          {filtered.map((entry, idx) => {
            const rank = idx + 1;
            const rankIcon = getRankIcon(rank);
            const mine = isMe(entry);
            return (
              <div
                key={entry.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '40px 1fr 32px 32px 32px 44px 44px',
                  gap: 4,
                  padding: '12px 16px',
                  background: mine ? '#f0fdf4' : idx % 2 === 0 ? 'white' : '#fafafa',
                  borderBottom: '1px solid var(--color-border)',
                  alignItems: 'center',
                  borderLeft: mine ? '3px solid var(--color-green)' : '3px solid transparent',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: rank <= 3 ? '0.8rem' : '0.875rem', textAlign: 'center', color: rank <= 3 ? 'var(--color-green)' : 'inherit' }}>
                  {rankIcon || rank}
                </div>
                <div>
                  <div style={{ fontWeight: mine ? 800 : 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {entry.name}
                    {mine && <span style={{ fontSize: '0.7rem', background: 'var(--color-green)', color: 'white', borderRadius: 100, padding: '1px 6px', fontWeight: 700 }}>You</span>}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--color-text-secondary)', marginTop: 1, textTransform: 'capitalize' }}>
                    {entry.type}
                  </div>
                </div>
                <div style={{ textAlign: 'center', fontWeight: 700, color: entry.wins > 0 ? 'var(--color-green)' : 'var(--color-text-secondary)' }}>
                  {entry.wins}
                </div>
                <div style={{ textAlign: 'center', fontWeight: 600, color: entry.losses > 0 ? 'var(--color-error)' : 'var(--color-text-secondary)' }}>
                  {entry.losses}
                </div>
                <div style={{ textAlign: 'center', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {entry.ties}
                </div>
                <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.82rem', color: entry.pointDiff > 0 ? 'var(--color-green)' : entry.pointDiff < 0 ? 'var(--color-error)' : 'var(--color-text-secondary)' }}>
                  {entry.pointDiff > 0 ? '+' : ''}{entry.pointDiff}
                </div>
                <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.875rem' }}>
                  {entry.winPct}%
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Qualification note */}
      <div style={{ margin: '16px', padding: '12px 14px', background: '#fef9c3', borderRadius: 'var(--radius-sm)', border: '1px solid #fcd34d', fontSize: '0.85rem' }}>
        <strong>Tournament Qualification:</strong> Reach 3 wins (Mon–Thu) to automatically enter the weekend tournament. Ties don't count.
      </div>
    </div>
  );
}
