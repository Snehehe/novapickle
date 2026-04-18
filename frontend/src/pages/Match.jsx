import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import CourtMap from '../components/CourtMap.jsx';
import { safeFormat } from '../utils/date.js';

export default function Match() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scoreSlot1, setScoreSlot1] = useState('');
  const [scoreSlot2, setScoreSlot2] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const { data } = await api.get(`/matches/${id}`);
      setMatch(data);
    } catch { setError('Match not found'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [id]);

  const isMyMatch = match?.userSlot != null;
  const mySlot = match?.userSlot === 1 ? match.slot1 : match?.userSlot === 2 ? match.slot2 : null;
  const opponentSlot = match?.userSlot === 1 ? match?.slot2 : match?.slot1;

  async function action(type) {
    setSubmitting(true); setMsg(''); setError('');
    try {
      await api.post(`/matches/${id}/${type}`);
      await load();
      setMsg(type === 'confirm' ? 'Match confirmed!' : 'You have forfeited this match.');
    } catch (e) {
      setError(e.response?.data?.error || `Failed to ${type}`);
    } finally { setSubmitting(false); }
  }

  async function claimSlot(slotNum) {
    setSubmitting(true); setMsg(''); setError('');
    try {
      await api.post(`/matches/${id}/claim/${slotNum}`);
      await load();
      setMsg('Slot claimed!');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to claim slot');
    } finally { setSubmitting(false); }
  }

  async function submitScore() {
    if (scoreSlot1 === '' || scoreSlot2 === '') { setError('Enter both scores'); return; }
    setSubmitting(true); setMsg(''); setError('');
    try {
      await api.post(`/matches/${id}/score`, { scoreSlot1: parseInt(scoreSlot1), scoreSlot2: parseInt(scoreSlot2) });
      await load();
      setMsg('Score submitted!');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to submit score');
    } finally { setSubmitting(false); }
  }

  async function confirmScore() {
    setSubmitting(true); setMsg(''); setError('');
    try {
      await api.post(`/matches/${id}/confirm-score`);
      await load();
      setMsg('Score confirmed!');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to confirm score');
    } finally { setSubmitting(false); }
  }

  async function disputeScore() {
    setSubmitting(true); setMsg(''); setError('');
    try {
      await api.post(`/matches/${id}/dispute-score`);
      await load();
      setMsg('Score disputed. Admin will review.');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to dispute');
    } finally { setSubmitting(false); }
  }

  if (loading) return <div className="loading-center content-with-nav"><div className="spinner" /></div>;
  if (error && !match) return <div style={{ padding: 24 }}><div className="alert alert-error">{error}</div></div>;

  const canConfirm = isMyMatch && match.status === 'pending' && mySlot && !mySlot.confirmed && !mySlot.forfeited;
  const canForfeit = isMyMatch && ['pending', 'confirmed'].includes(match.status) && mySlot && !mySlot.forfeited;
  const canSubmitScore = isMyMatch && ['confirmed', 'claimed'].includes(match.status) && !match.score;
  const canConfirmScore = isMyMatch && match.score && !match.score.confirmedByLoser && match.score.submittedBy !== user?.id;
  const canDisputeScore = canConfirmScore;

  const statusColors = {
    pending: '#fef9c3', confirmed: '#dcfce7', up_for_grabs: '#fef3c7',
    claimed: '#dbeafe', expired: '#fee2e2', completed: '#f3f4f6',
  };

  return (
    <div className="content-with-nav">
      {/* Header */}
      <div style={{ background: statusColors[match.status] || 'white', padding: '16px', borderBottom: '1px solid var(--color-border)' }}>
        <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-text-secondary)', fontSize: '0.875rem', fontWeight: 600, padding: 0 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15,18 9,12 15,6" /></svg>
          Back
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)', letterSpacing: '0.05em' }}>
              {match.isTournament ? 'Tournament Match' : `${match.type} match`}
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 2 }}>
              {safeFormat(match.matchDate, 'EEEE, MMM d', 'Match')}
              {match.timeSlot && ` at ${String(match.timeSlot).slice(0, 5)}`}
            </div>
          </div>
          <span style={{ padding: '4px 12px', borderRadius: 100, fontSize: '0.8rem', fontWeight: 700, background: 'white', opacity: 0.9 }}>
            {match.status.replace('_', ' ').toUpperCase()}
          </span>
        </div>
      </div>

      <div style={{ padding: '16px' }}>
        {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}
        {msg && <div className="alert alert-success" style={{ marginBottom: 16 }}>{msg}</div>}

        {/* Players */}
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 12, fontSize: '0.95rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Players</h3>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
            {[match.slot1, match.slot2].map((slot, i) => (
              <div key={i} style={{
                flex: 1, padding: '12px', borderRadius: 'var(--radius-sm)', textAlign: 'center',
                background: slot?.userId === user?.id ? '#f0fdf4' : 'var(--color-bg)',
                border: slot?.userId === user?.id ? '2px solid var(--color-green)' : '2px solid transparent',
              }}>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                  {slot?.name || (match.status === 'up_for_grabs' ? '—' : 'TBD')}
                </div>
                {slot?.userId === user?.id && <div style={{ fontSize: '0.7rem', color: 'var(--color-green)', fontWeight: 700 }}>You</div>}
                {slot?.confirmed && <div style={{ fontSize: '0.75rem', color: 'var(--color-green)', fontWeight: 600, marginTop: 4 }}>✓ Confirmed</div>}
                {slot?.forfeited && <div style={{ fontSize: '0.75rem', color: 'var(--color-error)', fontWeight: 600, marginTop: 4 }}>Forfeited</div>}
              </div>
            ))}
          </div>
        </div>

        {/* Up for grabs bracket */}
        {match.status === 'up_for_grabs' && (
          <div className="card" style={{ marginBottom: 16 }}>
            <h3 style={{ fontWeight: 700, marginBottom: 4, fontSize: '0.95rem' }}>Open Match — Claim a Slot!</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
              Both slots are open until 3:00 PM. Claim one to play!
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              {[1, 2].map((slotNum) => {
                const slot = slotNum === 1 ? match.slot1 : match.slot2;
                const isFilled = slot?.userId || slot?.teamId;
                return (
                  <div
                    key={slotNum}
                    className={`bracket-slot${isFilled ? ' filled' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => !isFilled && !isMyMatch && claimSlot(slotNum)}
                  >
                    {isFilled ? (slot?.name || 'Claimed') : '+ Claim Slot'}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Court */}
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 12, fontSize: '0.95rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Court</h3>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{match.court?.name}</div>
          {match.court?.address && (
            <div style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: 12 }}>{match.court.address}</div>
          )}
          {match.court?.lat && match.court?.lng && (
            <CourtMap
              courts={[{ id: 'single', lat: match.court.lat, lng: match.court.lng, name: match.court.name }]}
              selectedIds={['single']}
              height={180}
              center={[match.court.lat, match.court.lng]}
              zoom={15}
            />
          )}
        </div>

        {/* Score */}
        {match.score ? (
          <div className="card" style={{ marginBottom: 16, background: '#f0fdf4' }}>
            <h3 style={{ fontWeight: 700, marginBottom: 12, fontSize: '0.95rem' }}>Score</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', fontSize: '2rem', fontWeight: 800, marginBottom: 8 }}>
              <span>{match.score.scoreSlot1}</span>
              <span style={{ color: 'var(--color-text-secondary)', fontSize: '1.2rem' }}>—</span>
              <span>{match.score.scoreSlot2}</span>
            </div>
            {match.score.confirmedByLoser ? (
              <div style={{ textAlign: 'center', color: 'var(--color-green)', fontWeight: 700, fontSize: '0.9rem' }}>✓ Score confirmed</div>
            ) : match.score.disputed ? (
              <div style={{ textAlign: 'center', color: 'var(--color-error)', fontWeight: 700, fontSize: '0.9rem' }}>⚠ Disputed — admin reviewing</div>
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--color-warning)', fontWeight: 600, fontSize: '0.875rem' }}>Awaiting confirmation</div>
            )}
            {canConfirmScore && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn btn-green btn-sm" style={{ flex: 1 }} onClick={confirmScore} disabled={submitting}>Confirm Score</button>
                <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={disputeScore} disabled={submitting}>Dispute</button>
              </div>
            )}
          </div>
        ) : canSubmitScore ? (
          <div className="card" style={{ marginBottom: 16 }}>
            <h3 style={{ fontWeight: 700, marginBottom: 12, fontSize: '0.95rem' }}>Submit Score</h3>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">{match.slot1?.name || 'Team 1'}</label>
                <input className="form-input" type="number" min="0" max="99" placeholder="0"
                  value={scoreSlot1} onChange={(e) => setScoreSlot1(e.target.value)} />
              </div>
              <span style={{ fontWeight: 800, fontSize: '1.2rem', paddingTop: 20 }}>—</span>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">{match.slot2?.name || 'Team 2'}</label>
                <input className="form-input" type="number" min="0" max="99" placeholder="0"
                  value={scoreSlot2} onChange={(e) => setScoreSlot2(e.target.value)} />
              </div>
            </div>
            <button className="btn btn-green btn-block" onClick={submitScore} disabled={submitting || scoreSlot1 === '' || scoreSlot2 === ''}>
              {submitting ? 'Submitting...' : 'Submit Score'}
            </button>
          </div>
        ) : null}

        {/* Actions */}
        {(canConfirm || canForfeit) && (
          <div style={{ display: 'flex', gap: 12 }}>
            {canConfirm && (
              <button className="btn btn-green btn-block" onClick={() => action('confirm')} disabled={submitting}>
                {submitting ? '...' : '✓ Confirm Match'}
              </button>
            )}
            {canForfeit && (
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => {
                if (window.confirm('Are you sure you want to forfeit? This will count as a loss.')) action('forfeit');
              }} disabled={submitting}>
                Forfeit
              </button>
            )}
          </div>
        )}

        <div style={{ marginTop: 12, fontSize: '0.8rem', color: 'var(--color-text-secondary)', textAlign: 'center' }}>
          Confirm or forfeit by 1:00 PM ET
        </div>
      </div>
    </div>
  );
}
