import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import ChampionBanner from '../components/ChampionBanner.jsx';
import { safeFormat } from '../utils/date.js';

function StatusBadge({ status }) {
  const labels = {
    pending: { text: 'Awaiting Confirmation', bg: '#fef9c3', color: '#854d0e' },
    confirmed: { text: 'Confirmed', bg: '#dcfce7', color: '#166534' },
    up_for_grabs: { text: 'Up for Grabs', bg: '#fef3c7', color: '#92400e' },
    claimed: { text: 'Claimed', bg: '#dbeafe', color: '#1d4ed8' },
    expired: { text: 'Expired', bg: '#fee2e2', color: '#991b1b' },
    completed: { text: 'Completed', bg: '#f3f4f6', color: '#374151' },
  };
  const s = labels[status] || labels.pending;
  return (
    <span style={{ padding: '3px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 700, background: s.bg, color: s.color }}>
      {s.text}
    </span>
  );
}

function MatchCard({ match, userId }) {
  const navigate = useNavigate();
  const isSlot1 = match?.slot1?.userId === userId;
  const mySlot = isSlot1 ? match.slot1 : match.slot2;
  const opponentSlot = isSlot1 ? match.slot2 : match.slot1;
  const canConfirm = match.status === 'pending' && mySlot && !mySlot.confirmed && !mySlot.forfeited;
  const canForfeit = ['pending', 'confirmed'].includes(match.status) && mySlot && !mySlot.forfeited;

  async function confirm() {
    try { await api.post(`/matches/${match.id}/confirm`); window.location.reload(); }
    catch (e) { alert(e.response?.data?.error || 'Failed to confirm'); }
  }
  async function forfeit() {
    if (!window.confirm('Are you sure you want to forfeit this match?')) return;
    try { await api.post(`/matches/${match.id}/forfeit`); window.location.reload(); }
    catch (e) { alert(e.response?.data?.error || 'Failed to forfeit'); }
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {match.isTournament ? 'Tournament' : match.type ? `${match.type.charAt(0).toUpperCase() + match.type.slice(1)}` : 'Match'}
          </span>
          <div style={{ fontWeight: 700, fontSize: '1rem', marginTop: 2 }}>
            {safeFormat(match.matchDate, 'EEEE, MMM d')}
            {match.timeSlot && <span style={{ color: 'var(--color-text-secondary)', fontWeight: 400 }}> · {String(match.timeSlot).slice(0, 5)}</span>}
          </div>
        </div>
        <StatusBadge status={match.status} />
      </div>

      {/* Players */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{match.slot1?.name || 'TBD'}</div>
          {match.slot1?.confirmed && <div style={{ fontSize: '0.7rem', color: 'var(--color-green)', fontWeight: 600 }}>✓ Confirmed</div>}
          {match.slot1?.forfeited && <div style={{ fontSize: '0.7rem', color: 'var(--color-error)', fontWeight: 600 }}>Forfeited</div>}
        </div>
        <div style={{ fontWeight: 800, color: 'var(--color-text-secondary)', fontSize: '1rem' }}>vs</div>
        <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{match.slot2?.name || 'TBD'}</div>
          {match.slot2?.confirmed && <div style={{ fontSize: '0.7rem', color: 'var(--color-green)', fontWeight: 600 }}>✓ Confirmed</div>}
          {match.slot2?.forfeited && <div style={{ fontSize: '0.7rem', color: 'var(--color-error)', fontWeight: 600 }}>Forfeited</div>}
        </div>
      </div>

      {/* Court */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginBottom: 12 }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
        {match.court?.name || 'Court TBD'}
      </div>

      {/* Score */}
      {match.score && (
        <div style={{ background: '#f0fdf4', borderRadius: 'var(--radius-sm)', padding: '8px 12px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-green)', fontWeight: 700 }}>
            Score: {match.score.scoreSlot1} – {match.score.scoreSlot2}
            {match.score.confirmedByLoser ? ' ✓' : ' (pending confirmation)'}
          </span>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8 }}>
        <Link to={`/match/${match.id}`} className="btn btn-outline btn-sm" style={{ flex: 1 }}>View Details</Link>
        {canConfirm && <button className="btn btn-green btn-sm" onClick={confirm} style={{ flex: 1 }}>Confirm</button>}
        {canForfeit && <button className="btn btn-danger btn-sm" onClick={forfeit} style={{ flex: 1 }}>Forfeit</button>}
      </div>
    </div>
  );
}

export default function Home() {
  const { user } = useAuth();
  const [todayMatch, setTodayMatch] = useState(null);
  const [matches, setMatches] = useState([]);
  const [openMatches, setOpenMatches] = useState([]);
  const [stats, setStats] = useState({ wins: 0, losses: 0, ties: 0 });
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(null);
  const [claimMsg, setClaimMsg] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      try {
        const [todayRes, matchesRes, statsRes, scheduleRes] = await Promise.all([
          api.get('/matches/today').catch(() => ({ data: null })),
          api.get('/matches').catch(() => ({ data: [] })),
          api.get('/leaderboard/my-stats').catch(() => ({ data: { wins: 0, losses: 0, ties: 0 } })),
          api.get('/matches/schedule').catch(() => ({ data: [] })),
        ]);
        setTodayMatch(todayRes.data);
        setMatches(Array.isArray(matchesRes.data) ? matchesRes.data : []);
        setStats(statsRes.data || { wins: 0, losses: 0, ties: 0 });
        setOpenMatches((Array.isArray(scheduleRes.data) ? scheduleRes.data : []).filter(m => m.status === 'up_for_grabs'));
      } finally { setLoading(false); }
    }
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, []);

  async function claimSlot(matchId, slotNum) {
    const key = `${matchId}:${slotNum}`;
    setClaiming(key);
    setClaimMsg('');
    try {
      await api.post(`/matches/${matchId}/claim/${slotNum}`);
      setClaimMsg('Slot claimed! Check below for your match details.');
      const [todayRes, matchesRes, statsRes, scheduleRes] = await Promise.all([
        api.get('/matches/today').catch(() => ({ data: null })),
        api.get('/matches').catch(() => ({ data: [] })),
        api.get('/leaderboard/my-stats').catch(() => ({ data: { wins: 0, losses: 0, ties: 0 } })),
        api.get('/matches/schedule').catch(() => ({ data: [] })),
      ]);
      setTodayMatch(todayRes.data);
      setMatches(Array.isArray(matchesRes.data) ? matchesRes.data : []);
      setStats(statsRes.data || { wins: 0, losses: 0, ties: 0 });
      setOpenMatches((Array.isArray(scheduleRes.data) ? scheduleRes.data : []).filter(m => m.status === 'up_for_grabs'));
    } catch (e) {
      setClaimMsg(e.response?.data?.error || 'Failed to claim slot');
    } finally { setClaiming(null); }
  }

  if (loading) return <div className="loading-center content-with-nav"><div className="spinner" /></div>;

  return (
    <div className="content-with-nav">
      <ChampionBanner />

      {/* Stats bar */}
      <div style={{ background: 'var(--color-yellow)', padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#555' }}>This Week</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>
              {stats.wins}W {stats.losses}L {stats.ties}T
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.75rem', color: '#555', fontWeight: 600 }}>Welcome back</div>
            <div style={{ fontWeight: 700 }}>{user?.firstName} {user?.lastName}</div>
          </div>
        </div>
        {stats.wins >= 1 && stats.wins < 3 && (
          <div style={{ fontSize: '0.8rem', color: '#555', marginTop: 4 }}>
            {3 - stats.wins} more win{3 - stats.wins !== 1 ? 's' : ''} to qualify for the tournament!
          </div>
        )}
        {stats.wins >= 3 && (
          <div style={{ fontSize: '0.8rem', color: '#166534', fontWeight: 700, marginTop: 4 }}>
            Tournament qualified!
          </div>
        )}
      </div>

      <div style={{ padding: '16px' }}>
        {/* Today's match */}
        <section style={{ marginBottom: 24 }}>
          <h2 style={{ fontWeight: 800, fontSize: '1.1rem', marginBottom: 12 }}>
            Today's Match
          </h2>
          {todayMatch ? (
            <MatchCard match={todayMatch} userId={user?.id} />
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--color-text-secondary)' }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>No match today</div>
              <div style={{ fontSize: '0.875rem' }}>
                Matchmaking runs Mon–Thu at 6 AM ET
              </div>
              <button className="btn btn-outline btn-sm" style={{ marginTop: 12 }}
                onClick={() => navigate('/courts')}>
                Browse Courts
              </button>
            </div>
          )}
        </section>

        {/* Open matches — claim a slot */}
        {openMatches.length > 0 && (
          <section style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ fontWeight: 800, fontSize: '1.1rem', margin: 0 }}>Open Slots</h2>
              <button onClick={() => navigate('/schedule')}
                style={{ background: 'none', border: 'none', color: 'var(--color-green)', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
                View All
              </button>
            </div>
            {claimMsg && (
              <div className={`alert ${claimMsg.includes('claimed') ? 'alert-success' : 'alert-error'}`} style={{ marginBottom: 10 }}>
                {claimMsg}
              </div>
            )}
            {openMatches.slice(0, 3).map((m) => {
              const slot1Open = !m.slot1.userId && !m.slot1.teamId;
              const slot2Open = !m.slot2.userId && !m.slot2.teamId;
              const dateStr = String(m.matchDate).slice(0, 10);
              return (
                <div key={m.id} className="card" style={{ marginBottom: 10, padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        {safeFormat(m.matchDate, 'EEE, MMM d')}
                        {m.timeSlot && <span style={{ color: 'var(--color-text-secondary)', fontWeight: 400 }}> · {String(m.timeSlot).slice(0, 5)}</span>}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                        {m.courtName} · {m.type}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, background: '#fff7ed', color: '#ea580c', padding: '2px 8px', borderRadius: 100, border: '1px solid #fb923c' }}>
                      Open
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 8, padding: '6px 10px', textAlign: 'center', fontSize: '0.82rem', fontWeight: 600 }}>
                      {m.slot1.name || (slot1Open ? 'Open' : 'TBD')}
                    </div>
                    <span style={{ fontWeight: 800, color: 'var(--color-text-secondary)', fontSize: '0.85rem' }}>vs</span>
                    <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 8, padding: '6px 10px', textAlign: 'center', fontSize: '0.82rem', fontWeight: 600 }}>
                      {m.slot2.name || (slot2Open ? 'Open' : 'TBD')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {slot1Open && (
                      <button disabled={!!claiming} onClick={() => claimSlot(m.id, 1)}
                        style={{ flex: 1, padding: '8px', fontWeight: 700, fontSize: '0.82rem', background: claiming === `${m.id}:1` ? '#d1d5db' : 'var(--color-green)', color: 'white', border: 'none', borderRadius: 8, cursor: claiming ? 'not-allowed' : 'pointer' }}>
                        {claiming === `${m.id}:1` ? 'Claiming...' : 'Claim Slot 1'}
                      </button>
                    )}
                    {slot2Open && (
                      <button disabled={!!claiming} onClick={() => claimSlot(m.id, 2)}
                        style={{ flex: 1, padding: '8px', fontWeight: 700, fontSize: '0.82rem', background: claiming === `${m.id}:2` ? '#d1d5db' : 'var(--color-green)', color: 'white', border: 'none', borderRadius: 8, cursor: claiming ? 'not-allowed' : 'pointer' }}>
                        {claiming === `${m.id}:2` ? 'Claiming...' : 'Claim Slot 2'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {openMatches.length > 3 && (
              <button className="btn btn-outline btn-block" onClick={() => navigate('/schedule')}>
                +{openMatches.length - 3} more open slot{openMatches.length - 3 !== 1 ? 's' : ''}
              </button>
            )}
          </section>
        )}

        {/* Recent matches */}
        {matches.length > 0 && (
          <section>
            <h2 style={{ fontWeight: 800, fontSize: '1.1rem', marginBottom: 12 }}>Recent Matches</h2>
            {matches.slice(0, 5).map((m) => (
              <div key={m.id} onClick={() => navigate(`/match/${m.id}`)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--color-border)', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    {m.slot1Name} vs {m.slot2Name}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                    {safeFormat(m.matchDate, 'MMM d')} · {m.courtName}
                  </div>
                </div>
                <StatusBadge status={m.status} />
              </div>
            ))}
            {matches.length > 5 && (
              <button className="btn btn-outline btn-block" style={{ marginTop: 12 }}
                onClick={() => navigate('/profile')}>
                View All Matches
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
