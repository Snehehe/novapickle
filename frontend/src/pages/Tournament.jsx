import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import { format } from 'date-fns';
import { safeFormat, safeDate } from '../utils/date.js';

function MatchBox({ match, userId, onNavigate }) {
  const s1Name = match.s1_team_name || match.s1_user_name || '?';
  const s2Name = match.s2_team_name || match.s2_user_name || '?';
  const isMyMatch = match.s1_user_id === userId || match.s2_user_id === userId;

  const statusColors = {
    pending: '#fef9c3',
    confirmed: '#dcfce7',
    completed: '#f3f4f6',
    expired: '#fee2e2',
  };

  return (
    <div
      onClick={() => onNavigate && onNavigate(match.id)}
      style={{
        background: isMyMatch ? '#f0fdf4' : 'white',
        border: `2px solid ${isMyMatch ? 'var(--color-green)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius-sm)',
        padding: '10px 12px',
        cursor: onNavigate ? 'pointer' : 'default',
        minWidth: 160,
        transition: 'box-shadow 0.15s',
        boxShadow: isMyMatch ? '0 0 0 2px rgba(76,175,80,0.15)' : 'none',
      }}
    >
      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-secondary)', marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{safeFormat(match.match_date, 'EEE MMM d', '?')}</span>
        {match.time_slot && <span style={{ fontWeight: 600 }}>{String(match.time_slot).slice(0, 5)}</span>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: match.s1_confirmed ? 700 : 500, fontSize: '0.85rem', flex: 1, marginRight: 6 }}>
            {s1Name}
          </span>
          {match.score_slot1 != null && match.confirmed_by_loser && (
            <span style={{ fontWeight: 800, color: match.score_slot1 > match.score_slot2 ? 'var(--color-green)' : 'var(--color-text-secondary)', fontSize: '1rem' }}>
              {match.score_slot1}
            </span>
          )}
        </div>
        <div style={{ height: 1, background: 'var(--color-border)' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: match.s2_confirmed ? 700 : 500, fontSize: '0.85rem', flex: 1, marginRight: 6 }}>
            {s2Name}
          </span>
          {match.score_slot2 != null && match.confirmed_by_loser && (
            <span style={{ fontWeight: 800, color: match.score_slot2 > match.score_slot1 ? 'var(--color-green)' : 'var(--color-text-secondary)', fontSize: '1rem' }}>
              {match.score_slot2}
            </span>
          )}
        </div>
      </div>
      {isMyMatch && (
        <div style={{ marginTop: 6, fontSize: '0.65rem', color: 'var(--color-green)', fontWeight: 700 }}>YOUR MATCH</div>
      )}
    </div>
  );
}

export default function Tournament() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const { data } = await api.get('/tournament/current');
      setTournament(data);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div className="loading-center content-with-nav"><div className="spinner" /></div>;

  if (!tournament) return (
    <div className="content-with-nav">
      <div style={{ background: 'linear-gradient(135deg, var(--color-yellow), #e8d800)', padding: '20px 16px' }}>
        <h1 style={{ fontWeight: 800, fontSize: '1.4rem' }}>Tournament Bracket</h1>
      </div>
      <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-text-secondary)' }}>
        <h2 style={{ fontWeight: 700, marginBottom: 8 }}>No Active Tournament</h2>
        <p style={{ fontSize: '0.9rem', lineHeight: 1.6 }}>
          The tournament bracket is generated every Thursday at 11 PM ET for players with 3+ wins that week.
        </p>
        <div style={{ marginTop: 24, padding: '16px', background: '#fef9c3', borderRadius: 'var(--radius)', textAlign: 'left', fontSize: '0.875rem' }}>
          <strong>Tournament Schedule:</strong>
          <ul style={{ marginTop: 8, paddingLeft: 20, lineHeight: 2 }}>
            <li>Mon–Thu: Play daily matches to qualify</li>
            <li>Thu 11 PM: Bracket generated</li>
            <li>Fri 6 PM+: Round 1 matches</li>
            <li>Sat 12–8 PM: Round 2 / Quarterfinals</li>
            <li>Sun 12–8 PM: Semifinals & Final</li>
          </ul>
        </div>
      </div>
    </div>
  );

  // Group matches by round
  const matchesByRound = {};
  for (const m of tournament.matches || []) {
    const r = m.tournament_round || 1;
    if (!matchesByRound[r]) matchesByRound[r] = [];
    matchesByRound[r].push(m);
  }
  const rounds = Object.keys(matchesByRound).map(Number).sort((a, b) => a - b);
  const totalRounds = rounds.length;

  const roundLabels = (r) => {
    if (r === totalRounds) return 'Final';
    if (r === totalRounds - 1) return 'Semifinals';
    if (r === totalRounds - 2 && totalRounds > 3) return 'Quarterfinals';
    return `Round ${r}`;
  };

  const dayLabels = (matches) => {
    if (!matches.length) return '';
    const d = safeDate(matches[0].match_date);
    if (!d) return '';
    const dow = d.getDay(); // 0=Sun, 5=Fri, 6=Sat
    if (dow === 5) return 'Friday';
    if (dow === 6) return 'Saturday';
    if (dow === 0) return 'Sunday';
    return format(d, 'EEEE');
  };

  return (
    <div className="content-with-nav">
      <div style={{ background: 'linear-gradient(135deg, var(--color-yellow), #e8d800)', padding: '20px 16px' }}>
        <h1 style={{ fontWeight: 800, fontSize: '1.4rem', marginBottom: 2 }}>
          Tournament Bracket
        </h1>
        <p style={{ fontSize: '0.85rem', color: '#555' }}>
          {safeFormat(tournament.week_start, 'MMM d')} – {safeFormat(tournament.week_end, 'MMM d, yyyy')}
          {' · '}{tournament.matches?.length || 0} matches
        </p>
      </div>

      {/* Polling indicator */}
      <div style={{ padding: '6px 16px', background: '#f0fdf4', borderBottom: '1px solid #bbf7d0', fontSize: '0.75rem', color: 'var(--color-green)', fontWeight: 600 }}>
        ↻ Live — updating every 30 seconds
      </div>

      {/* Bracket */}
      <div style={{ overflowX: 'auto', padding: '16px' }}>
        <div style={{ display: 'flex', gap: 24, minWidth: 'max-content', alignItems: 'flex-start' }}>
          {rounds.map((round) => {
            const roundMatches = matchesByRound[round];
            const label = roundLabels(round);
            const day = dayLabels(roundMatches);
            return (
              <div key={round} style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {/* Round header */}
                <div style={{ marginBottom: 12, textAlign: 'center' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', color: round === totalRounds ? 'var(--color-green)' : 'var(--color-text)' }}>
                    {label}
                  </div>
                  {day && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>{day}</div>}
                </div>

                {/* Match boxes */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-around',
                  gap: round === 1 ? 12 : Math.pow(2, round - 1) * 12,
                }}>
                  {roundMatches.map((m) => (
                    <MatchBox
                      key={m.id}
                      match={m}
                      userId={user?.id}
                      onNavigate={(id) => navigate(`/match/${id}`)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* My matches in this tournament */}
      {tournament.matches?.some((m) => m.s1_user_id === user?.id || m.s2_user_id === user?.id) && (
        <div style={{ padding: '0 16px 16px' }}>
          <h2 style={{ fontWeight: 800, fontSize: '1rem', marginBottom: 10 }}>Your Tournament Matches</h2>
          {tournament.matches
            .filter((m) => m.s1_user_id === user?.id || m.s2_user_id === user?.id)
            .map((m) => (
              <div key={m.id} onClick={() => navigate(`/match/${m.id}`)} style={{ padding: '12px 14px', marginBottom: 8, background: 'white', border: '2px solid var(--color-green)', borderRadius: 'var(--radius-sm)', cursor: 'pointer' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                      {m.s1_team_name || m.s1_user_name} vs {m.s2_team_name || m.s2_user_name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: 2 }}>
                      {safeFormat(m.match_date, 'EEEE, MMM d')}
                      {m.time_slot && ` at ${String(m.time_slot).slice(0, 5)}`}
                      {' · '}{m.court_name}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                    <span style={{ padding: '3px 8px', borderRadius: 100, fontSize: '0.7rem', fontWeight: 700, background: m.status === 'confirmed' ? '#dcfce7' : '#fef9c3', color: m.status === 'confirmed' ? '#166534' : '#854d0e' }}>
                      {m.status}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-green)', fontWeight: 700 }}>
                      {roundLabels(m.tournament_round)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Schedule info */}
      <div style={{ margin: '0 16px 16px', padding: '12px 14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
        Confirm your matches before their start time or you'll be eliminated.
        Score must be submitted within 1 hour of your time slot.
      </div>
    </div>
  );
}
