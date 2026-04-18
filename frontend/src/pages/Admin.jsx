import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import Logo from '../components/Logo.jsx';
import { format } from 'date-fns';
import { safeFormat } from '../utils/date.js';

// ─── Shared helpers ───────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  const map = {
    pending: ['#fef9c3','#854d0e'], confirmed: ['#dcfce7','#166534'],
    up_for_grabs: ['#fef3c7','#92400e'], expired: ['#fee2e2','#991b1b'],
    completed: ['#f3f4f6','#374151'], claimed: ['#dbeafe','#1d4ed8'],
  };
  const [bg, color] = map[status] || ['#f3f4f6','#374151'];
  return <span style={{ padding:'2px 10px', borderRadius:100, fontSize:'0.72rem', fontWeight:700, background:bg, color }}>{status.replace('_',' ')}</span>;
}

// ─── Tab: Schedule / Create Match ────────────────────────────────────────────

function ScheduleTab() {
  const [courts, setCourts] = useState([]);
  const [users, setUsers] = useState([]);
  const [teams, setTeams] = useState([]);

  const [type, setType] = useState('singles');
  const [courtId, setCourtId] = useState('');
  const [matchDate, setMatchDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [timeSlot, setTimeSlot] = useState('');
  const [isTournament, setIsTournament] = useState(false);
  const [sendSms, setSendSms] = useState(true);

  const [slot1UserId, setSlot1UserId] = useState('');
  const [slot2UserId, setSlot2UserId] = useState('');
  const [slot1TeamId, setSlot1TeamId] = useState('');
  const [slot2TeamId, setSlot2TeamId] = useState('');

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [runningMM, setRunningMM] = useState(false);
  const [runningTourney, setRunningTourney] = useState(false);
  const [cancellingAll, setCancellingAll] = useState(false);

  useEffect(() => {
    api.get('/admin/courts')
      .then(({ data }) => setCourts(Array.isArray(data) ? data : []))
      .catch(() => setCourts([]));
    api.get('/admin/users').then(({ data }) => {
      setUsers(Array.isArray(data) ? data : []);
      loadTeams();
    }).catch(() => setUsers([]));
  }, []);

  async function loadTeams() {
    try {
      // We'll get teams by checking doubles users — use a simple search
      const { data } = await api.get('/admin/users?q=');
      // Filter doubles players
    } catch {}
    // Fetch teams via a dedicated lightweight query by loading all doubles team participants
    try {
      // Since we don't have a dedicated /teams endpoint, derive from user search
      // We'll let the admin pick team members by user for now
    } catch {}
  }

  async function createMatch() {
    setError(''); setMsg(''); setLoading(true);
    try {
      const payload = {
        type,
        courtId,
        matchDate,
        timeSlot: timeSlot || null,
        isTournament,
        sendSms,
        slot1UserId: type === 'singles' ? (slot1UserId || null) : null,
        slot2UserId: type === 'singles' ? (slot2UserId || null) : null,
        slot1TeamId: type === 'doubles' ? (slot1TeamId || null) : null,
        slot2TeamId: type === 'doubles' ? (slot2TeamId || null) : null,
      };
      const { data } = await api.post('/admin/matches', payload);
      setMsg(`Match created! ID: ${data.matchId}`);
      // Reset slots
      setSlot1UserId(''); setSlot2UserId('');
      setSlot1TeamId(''); setSlot2TeamId('');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to create match');
    } finally { setLoading(false); }
  }

  async function cancelAllMatches() {
    if (!window.confirm('Cancel ALL active matches? This cannot be undone.')) return;
    setCancellingAll(true); setMsg(''); setError('');
    try {
      const { data } = await api.delete('/admin/matches/all');
      setMsg(data.message || 'All matches cancelled');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to cancel matches');
    } finally { setCancellingAll(false); }
  }

  async function runMatchmaking() {
    setRunningMM(true); setMsg(''); setError('');
    try {
      const { data } = await api.post('/admin/run-matchmaking');
      setMsg(data.message || 'Matchmaking completed');
    } catch (e) {
      setError(e.response?.data?.error || 'Matchmaking failed');
    } finally { setRunningMM(false); }
  }

  async function runTournament() {
    setRunningTourney(true); setMsg(''); setError('');
    try {
      const { data } = await api.post('/admin/run-tournament');
      setMsg(data.message || 'Tournament bracket generated');
    } catch (e) {
      setError(e.response?.data?.error || 'Tournament generation failed');
    } finally { setRunningTourney(false); }
  }

  const singleUsers = users.filter(u => ['singles','both'].includes(u.player_type));
  const doublesUsers = users.filter(u => ['doubles','both'].includes(u.player_type));

  const TIME_SLOTS = ['06:00','07:00','08:00','09:00','10:00','11:00','12:00',
    '13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00','21:00'];

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {msg && <div className="alert alert-success">{msg}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {/* Quick Actions */}
      <div className="card">
        <h3 style={{ fontWeight:800, fontSize:'0.95rem', marginBottom:12 }}>Quick Actions</h3>
        <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
          <button className="btn btn-green" onClick={runMatchmaking} disabled={runningMM}
            style={{ flex:1, minWidth:160 }}>
            {runningMM ? 'Running...' : 'Run Matchmaking Now'}
          </button>
          <button className="btn btn-outline" onClick={runTournament} disabled={runningTourney}
            style={{ flex:1, minWidth:160, borderColor:'var(--color-yellow)', color:'#854d0e' }}>
            {runningTourney ? 'Generating...' : 'Generate Tournament Bracket'}
          </button>
          <button className="btn btn-danger" onClick={cancelAllMatches} disabled={cancellingAll}
            style={{ flex:1, minWidth:160 }}>
            {cancellingAll ? 'Cancelling...' : 'Cancel All Matches'}
          </button>
        </div>
        <p style={{ fontSize:'0.78rem', color:'var(--color-text-secondary)', marginTop:8 }}>
          Matchmaking normally runs Mon–Thu at 6 AM ET. Tournament bracket generates Thu 11 PM ET.
          Use these buttons to trigger them on demand for testing.
        </p>
      </div>

      {/* Create Match Form */}
      <div className="card">
        <h3 style={{ fontWeight:800, fontSize:'0.95rem', marginBottom:14 }}>Create a Match Manually</h3>

        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
          {/* Type toggle */}
          <div className="form-group">
            <label className="form-label">Match Type</label>
            <div style={{ display:'flex', background:'var(--color-bg)', borderRadius:'var(--radius)', padding:4, gap:4 }}>
              {['singles','doubles'].map(t => (
                <button key={t} onClick={() => setType(t)}
                  style={{ flex:1, padding:'9px', border:'none', borderRadius:'calc(var(--radius) - 4px)', cursor:'pointer',
                    fontWeight:700, fontSize:'0.9rem',
                    background: type===t ? 'white' : 'transparent',
                    color: type===t ? 'var(--color-text)' : 'var(--color-text-secondary)',
                    boxShadow: type===t ? 'var(--shadow)' : 'none' }}>
                  {t.charAt(0).toUpperCase()+t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Court */}
          <div className="form-group">
            <label className="form-label">Court *</label>
            <select className="form-input" value={courtId} onChange={e => setCourtId(e.target.value)}>
              <option value="">— Select a court —</option>
              {courts.map(c => <option key={c.id} value={c.id}>{c.name}{c.address ? ` (${c.address})` : ''}</option>)}
            </select>
          </div>

          {/* Date + Time */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
            <div className="form-group">
              <label className="form-label">Date *</label>
              <input className="form-input" type="date" value={matchDate} onChange={e => setMatchDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Time Slot</label>
              <select className="form-input" value={timeSlot} onChange={e => setTimeSlot(e.target.value)}>
                <option value="">No specific time</option>
                {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Players / Teams */}
          {type === 'singles' ? (
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
              <div className="form-group">
                <label className="form-label">Player 1</label>
                <select className="form-input" value={slot1UserId} onChange={e => setSlot1UserId(e.target.value)}>
                  <option value="">— Open slot —</option>
                  {singleUsers.map(u => (
                    <option key={u.id} value={u.id}>{u.first_name} {u.last_name} ({u.skill_level})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Player 2</label>
                <select className="form-input" value={slot2UserId} onChange={e => setSlot2UserId(e.target.value)}>
                  <option value="">— Open slot —</option>
                  {singleUsers.filter(u => u.id !== slot1UserId).map(u => (
                    <option key={u.id} value={u.id}>{u.first_name} {u.last_name} ({u.skill_level})</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              <p style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)' }}>
                Select users as Team 1 / Team 2 (their active doubles teams will be used where applicable).
              </p>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                <div className="form-group">
                  <label className="form-label">Team 1 — Player A</label>
                  <select className="form-input" value={slot1UserId} onChange={e => setSlot1UserId(e.target.value)}>
                    <option value="">— Open —</option>
                    {doublesUsers.map(u => (
                      <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Team 2 — Player A</label>
                  <select className="form-input" value={slot2UserId} onChange={e => setSlot2UserId(e.target.value)}>
                    <option value="">— Open —</option>
                    {doublesUsers.filter(u => u.id !== slot1UserId).map(u => (
                      <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Options */}
          <div style={{ display:'flex', gap:16, flexWrap:'wrap' }}>
            <label style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', fontSize:'0.875rem', fontWeight:600 }}>
              <input type="checkbox" checked={isTournament} onChange={e => setIsTournament(e.target.checked)}
                style={{ width:16, height:16, accentColor:'var(--color-yellow)' }} />
              Tournament match
            </label>
            <label style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', fontSize:'0.875rem', fontWeight:600 }}>
              <input type="checkbox" checked={sendSms} onChange={e => setSendSms(e.target.checked)}
                style={{ width:16, height:16, accentColor:'var(--color-green)' }} />
              Send SMS notification
            </label>
          </div>

          <button className="btn btn-green btn-block" onClick={createMatch}
            disabled={loading || !courtId || !matchDate}
            style={{ padding:'13px', fontSize:'1rem' }}>
            {loading ? 'Creating...' : '+ Create Match'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Matches ─────────────────────────────────────────────────────────────

function ScoreOverride({ match, onSaved }) {
  const existing = match.s1_name !== undefined; // from matches query
  const [s1, setS1] = useState('');
  const [s2, setS2] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  async function save() {
    const v1 = parseInt(s1);
    const v2 = parseInt(s2);
    if (isNaN(v1) || isNaN(v2) || v1 < 0 || v2 < 0) return;
    setSaving(true);
    try {
      await api.put(`/admin/matches/${match.id}/score`, { scoreSlot1: v1, scoreSlot2: v2 });
      setOpen(false);
      setS1(''); setS2('');
      onSaved();
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to save score');
    } finally { setSaving(false); }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        style={{ padding:'3px 8px', fontSize:'0.7rem', fontWeight:600, background:'#eff6ff', color:'#1d4ed8', border:'1px solid #bfdbfe', borderRadius:6, cursor:'pointer' }}>
        Edit Score
      </button>
    );
  }

  return (
    <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap', background:'#eff6ff', padding:'6px 10px', borderRadius:8, border:'1px solid #bfdbfe' }}>
      <span style={{ fontSize:'0.72rem', fontWeight:700, color:'#1d4ed8' }}>Override Score:</span>
      <div style={{ display:'flex', alignItems:'center', gap:4 }}>
        <input type="number" min="0" max="99" value={s1} onChange={e => setS1(e.target.value)} placeholder="P1"
          style={{ width:44, padding:'3px 6px', fontSize:'0.8rem', border:'1px solid #93c5fd', borderRadius:4, textAlign:'center' }} />
        <span style={{ fontWeight:800, fontSize:'0.8rem', color:'#6b7280' }}>–</span>
        <input type="number" min="0" max="99" value={s2} onChange={e => setS2(e.target.value)} placeholder="P2"
          style={{ width:44, padding:'3px 6px', fontSize:'0.8rem', border:'1px solid #93c5fd', borderRadius:4, textAlign:'center' }} />
      </div>
      <button onClick={save} disabled={saving || s1 === '' || s2 === ''}
        style={{ padding:'3px 10px', fontSize:'0.72rem', fontWeight:700, background:'#1d4ed8', color:'white', border:'none', borderRadius:5, cursor:'pointer' }}>
        {saving ? '...' : 'Save'}
      </button>
      <button onClick={() => { setOpen(false); setS1(''); setS2(''); }}
        style={{ padding:'3px 8px', fontSize:'0.72rem', fontWeight:600, background:'none', border:'1px solid #93c5fd', borderRadius:5, cursor:'pointer', color:'#6b7280' }}>
        Cancel
      </button>
    </div>
  );
}

function MatchesTab() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [matchDate, setMatchDate] = useState('');
  const [matchStatus, setMatchStatus] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (matchDate) params.set('date', matchDate);
    if (matchStatus) params.set('status', matchStatus);
    try { const { data } = await api.get(`/admin/matches?${params}`); setMatches(Array.isArray(data) ? data : []); }
    catch { setMatches([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  async function deleteMatch(id) {
    if (!window.confirm('Delete this match? This cannot be undone.')) return;
    try {
      await api.delete(`/admin/matches/${id}`);
      setMsg('Match deleted.');
      load();
    } catch (e) { setError(e.response?.data?.error || 'Failed to delete'); }
  }

  async function setStatus(id, status) {
    try {
      await api.put(`/admin/matches/${id}/status`, { status });
      setMsg(`Status set to "${status}"`);
      load();
    } catch (e) { setError(e.response?.data?.error || 'Failed'); }
  }

  return (
    <div>
      {msg && <div className="alert alert-success" style={{ marginBottom:12 }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom:12 }}>{error}</div>}
      <div style={{ display:'flex', gap:8, marginBottom:12, flexWrap:'wrap' }}>
        <input className="form-input" type="date" value={matchDate}
          onChange={e => setMatchDate(e.target.value)} style={{ flex:1, minWidth:120 }} />
        <select className="form-input" value={matchStatus}
          onChange={e => setMatchStatus(e.target.value)} style={{ flex:1, minWidth:120 }}>
          <option value="">All statuses</option>
          {['pending','confirmed','up_for_grabs','claimed','expired','completed'].map(s =>
            <option key={s} value={s}>{s.replace('_',' ')}</option>
          )}
        </select>
        <button className="btn btn-green btn-sm" onClick={load}>Filter</button>
      </div>
      {loading ? <div className="loading-center"><div className="spinner" /></div> :
        matches.length === 0 ? <div style={{ textAlign:'center', padding:24, color:'var(--color-text-secondary)' }}>No matches found</div> :
          matches.map(m => (
            <div key={m.id} className="card" style={{ marginBottom:8, padding:'12px 14px' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:8, marginBottom:6 }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontWeight:700, fontSize:'0.9rem', marginBottom:2 }}>
                    {m.s1_team_name || m.s1_name || '(open)'} vs {m.s2_team_name || m.s2_name || '(open)'}
                    {m.is_tournament && <span className="badge badge-yellow" style={{ marginLeft:6, fontSize:'0.65rem' }}>Tour</span>}
                  </div>
                  <div style={{ fontSize:'0.78rem', color:'var(--color-text-secondary)' }}>
                    {safeFormat(m.match_date, 'EEE MMM d, yyyy')}
                    {m.time_slot && ` · ${String(m.time_slot).slice(0,5)}`}
                    {' · '}{m.court_name} · {m.type}
                  </div>
                </div>
                <StatusBadge status={m.status} />
              </div>
              <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
                {/* Force status buttons */}
                {['pending','confirmed','up_for_grabs','completed','expired'].map(s => (
                  m.status !== s && (
                    <button key={s} onClick={() => setStatus(m.id, s)}
                      style={{ padding:'3px 8px', fontSize:'0.7rem', fontWeight:600, background:'var(--color-bg)', border:'1px solid var(--color-border)', borderRadius:6, cursor:'pointer' }}>
                      → {s.replace('_',' ')}
                    </button>
                  )
                ))}
                <button onClick={() => deleteMatch(m.id)}
                  style={{ padding:'3px 8px', fontSize:'0.7rem', fontWeight:700, background:'#fee2e2', color:'#991b1b', border:'1px solid #fca5a5', borderRadius:6, cursor:'pointer', marginLeft:'auto' }}>
                  Delete
                </button>
              </div>
              <div style={{ marginTop:8 }}>
                <ScoreOverride match={m} onSaved={() => { load(); setMsg('Score saved and match marked completed.'); }} />
              </div>
            </div>
          ))
      }
    </div>
  );
}

// ─── Tab: Courts ──────────────────────────────────────────────────────────────

function CourtsTab() {
  const [pendingCourts, setPendingCourts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    api.get('/admin/courts/pending')
      .then(({ data }) => setPendingCourts(Array.isArray(data) ? data : []))
      .catch(() => setPendingCourts([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  async function approveCourt(id) {
    try { await api.put(`/admin/courts/${id}/approve`); setMsg('Court approved!'); load(); }
    catch (e) { setError(e.response?.data?.error || 'Failed'); }
  }
  async function rejectCourt(id) {
    const notes = window.prompt('Rejection reason (optional):');
    try { await api.put(`/admin/courts/${id}/reject`, { notes }); setMsg('Court rejected.'); load(); }
    catch (e) { setError(e.response?.data?.error || 'Failed'); }
  }

  return (
    <div>
      {msg && <div className="alert alert-success" style={{ marginBottom:12 }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom:12 }}>{error}</div>}
      <h2 style={{ fontWeight:800, fontSize:'1rem', marginBottom:12 }}>Pending Court Submissions</h2>
      {loading ? <div className="loading-center"><div className="spinner" /></div> :
        pendingCourts.length === 0 ? (
          <div style={{ textAlign:'center', padding:32, color:'var(--color-text-secondary)' }}>
            No pending courts
          </div>
        ) : pendingCourts.map(court => (
          <div key={court.id} className="card" style={{ marginBottom:12 }}>
            {court.image_url && <img src={court.image_url} alt={court.name} style={{ width:'100%', height:160, objectFit:'cover', borderRadius:8, marginBottom:10 }} />}
            <div style={{ fontWeight:800, fontSize:'1rem', marginBottom:4 }}>{court.name}</div>
            {court.address && <div style={{ fontSize:'0.875rem', color:'var(--color-text-secondary)', marginBottom:4 }}>{court.address}</div>}
            {court.lat && court.lng && (
              <a href={`https://www.google.com/maps?q=${court.lat},${court.lng}`} target="_blank" rel="noopener noreferrer"
                style={{ fontSize:'0.8rem', color:'var(--color-green)', fontWeight:600, display:'inline-block', marginBottom:6 }}>
                View on Maps ({parseFloat(court.lat).toFixed(4)}, {parseFloat(court.lng).toFixed(4)})
              </a>
            )}
            {court.notes && <div style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)', background:'var(--color-bg)', padding:'8px', borderRadius:6, marginBottom:8 }}>{court.notes}</div>}
            <div style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)', marginBottom:10 }}>
              By <strong>{court.submitted_by_name}</strong> · {safeFormat(court.created_at, 'MMM d, yyyy')}
            </div>
            <div style={{ display:'flex', gap:8 }}>
              <button className="btn btn-green btn-sm" style={{ flex:1 }} onClick={() => approveCourt(court.id)}>Approve</button>
              <button className="btn btn-danger btn-sm" style={{ flex:1 }} onClick={() => rejectCourt(court.id)}>Reject</button>
            </div>
          </div>
        ))
      }
    </div>
  );
}

// ─── Tab: Users ───────────────────────────────────────────────────────────────

function UsersTab() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    const params = userSearch ? `?q=${encodeURIComponent(userSearch)}` : '';
    try { const { data } = await api.get(`/admin/users${params}`); setUsers(Array.isArray(data) ? data : []); }
    catch { setUsers([]); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  async function toggleBan(userId, isBanned) {
    try {
      await api.put(`/admin/users/${userId}/ban`, { ban: !isBanned });
      setMsg(isBanned ? 'User unbanned.' : 'User banned.');
      load();
    } catch (e) { setError(e.response?.data?.error || 'Failed'); }
  }

  return (
    <div>
      {msg && <div className="alert alert-success" style={{ marginBottom:12 }}>{msg}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom:12 }}>{error}</div>}
      <div style={{ display:'flex', gap:8, marginBottom:12 }}>
        <input className="form-input" placeholder="Search name, email, phone..."
          value={userSearch} onChange={e => setUserSearch(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && load()} style={{ flex:1 }} />
        <button className="btn btn-green btn-sm" onClick={load}>Search</button>
      </div>
      {loading ? <div className="loading-center"><div className="spinner" /></div> :
        users.map(u => (
          <div key={u.id} className="card" style={{ marginBottom:8, padding:'12px 14px' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:700, fontSize:'0.9rem', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                  {u.first_name} {u.last_name}
                  {u.is_admin && <span className="badge badge-yellow" style={{ fontSize:'0.65rem' }}>Admin</span>}
                  {u.is_banned && <span className="badge badge-red" style={{ fontSize:'0.65rem' }}>Banned</span>}
                </div>
                <div style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)', marginTop:2 }}>{u.email}</div>
                <div style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)' }}>{u.phone}</div>
                <div style={{ fontSize:'0.75rem', color:'var(--color-text-secondary)', marginTop:2 }}>
                  {u.skill_level} · {u.player_type} · {u.total_matches} matches
                </div>
              </div>
              {!u.is_admin && (
                <button
                  className={`btn btn-sm ${u.is_banned ? 'btn-outline' : 'btn-danger'}`}
                  onClick={() => toggleBan(u.id, u.is_banned)} style={{ flexShrink:0 }}>
                  {u.is_banned ? 'Unban' : 'Ban'}
                </button>
              )}
            </div>
          </div>
        ))
      }
    </div>
  );
}

// ─── Tab: NPScore ─────────────────────────────────────────────────────────────

function NpScoreTab() {
  const [enabled, setEnabled] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/admin/np-score/status'),
      api.get('/admin/np-score/leaderboard'),
    ]).then(([statusRes, lbRes]) => {
      setEnabled(statusRes.data?.enabled);
      setLeaderboard(Array.isArray(lbRes.data) ? lbRes.data : []);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  async function toggle() {
    setToggling(true); setMsg(''); setError('');
    try {
      const { data } = await api.put('/admin/np-score/toggle', { enabled: !enabled });
      setEnabled(data.enabled);
      setMsg(`NPScore ${data.enabled ? 'enabled' : 'disabled'}.`);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to toggle');
    } finally { setToggling(false); }
  }

  if (loading) return <div className="loading-center"><div className="spinner" /></div>;

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {msg && <div className="alert alert-success">{msg}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <h3 style={{ fontWeight:800, fontSize:'0.95rem', marginBottom:8 }}>NPScore System</h3>
        <p style={{ fontSize:'0.82rem', color:'var(--color-text-secondary)', marginBottom:14, lineHeight:1.6 }}>
          NPScore is an Elo-based rating system. When enabled, winning against
          higher-rated players earns more points; losing to lower-rated players
          costs more. Ratings start at 1000. Matchmaking and tournament seeding
          will use NPScore once activated.
        </p>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 14px',
          background: enabled ? '#f0fdf4' : '#fef9c3', borderRadius:8,
          border: `1px solid ${enabled ? '#86efac' : '#fcd34d'}` }}>
          <div>
            <div style={{ fontWeight:700, fontSize:'0.9rem' }}>Status</div>
            <div style={{ fontSize:'0.8rem', color:'var(--color-text-secondary)', marginTop:2 }}>
              {enabled ? 'Active — ratings are being tracked' : 'Inactive — ratings not updating'}
            </div>
          </div>
          <button onClick={toggle} disabled={toggling}
            className={`btn btn-sm ${enabled ? 'btn-danger' : 'btn-green'}`}
            style={{ minWidth:90 }}>
            {toggling ? '...' : enabled ? 'Disable' : 'Enable'}
          </button>
        </div>
        {!enabled && (
          <p style={{ fontSize:'0.75rem', color:'var(--color-text-secondary)', marginTop:10 }}>
            Enabling NPScore will start updating player ratings on each confirmed score and forfeit.
            Players who have never played will remain at 1000 until their first rated match.
          </p>
        )}
      </div>

      <div className="card">
        <h3 style={{ fontWeight:800, fontSize:'0.95rem', marginBottom:12 }}>NPScore Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <div style={{ textAlign:'center', padding:24, color:'var(--color-text-secondary)', fontSize:'0.875rem' }}>
            No rating history yet.
          </div>
        ) : (
          <div>
            <div style={{ display:'grid', gridTemplateColumns:'32px 1fr 64px 48px 56px',
              gap:4, padding:'6px 12px', fontSize:'0.68rem', fontWeight:700,
              color:'var(--color-text-secondary)', textTransform:'uppercase', letterSpacing:'0.05em',
              borderBottom:'1px solid var(--color-border)' }}>
              <div>#</div><div>Player</div>
              <div style={{ textAlign:'center' }}>NPScore</div>
              <div style={{ textAlign:'center' }}>Games</div>
              <div style={{ textAlign:'center' }}>Last</div>
            </div>
            {leaderboard.map((p, idx) => (
              <div key={p.id} style={{ display:'grid', gridTemplateColumns:'32px 1fr 64px 48px 56px',
                gap:4, padding:'10px 12px', borderBottom:'1px solid var(--color-border)',
                background: idx % 2 === 0 ? 'white' : '#fafafa', alignItems:'center' }}>
                <div style={{ fontWeight:700, fontSize:'0.8rem', textAlign:'center', color:'var(--color-text-secondary)' }}>
                  {idx + 1}
                </div>
                <div style={{ fontWeight:600, fontSize:'0.88rem' }}>{p.name}</div>
                <div style={{ textAlign:'center', fontWeight:800, fontSize:'0.9rem',
                  color: parseFloat(p.np_score) > 1000 ? 'var(--color-green)' : parseFloat(p.np_score) < 1000 ? 'var(--color-error)' : 'var(--color-text-secondary)' }}>
                  {parseFloat(p.np_score).toFixed(0)}
                </div>
                <div style={{ textAlign:'center', fontSize:'0.8rem', color:'var(--color-text-secondary)' }}>
                  {p.matches_rated}
                </div>
                <div style={{ textAlign:'center', fontSize:'0.78rem', fontWeight:600,
                  color: p.last_change > 0 ? 'var(--color-green)' : p.last_change < 0 ? 'var(--color-error)' : 'var(--color-text-secondary)' }}>
                  {p.last_change != null ? (p.last_change > 0 ? '+' : '') + parseFloat(p.last_change).toFixed(1) : '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Admin Page ──────────────────────────────────────────────────────────

const TABS = [
  { key:'schedule', label:'Schedule' },
  { key:'matches',  label:'Matches' },
  { key:'courts',   label:'Courts' },
  { key:'users',    label:'Users' },
  { key:'npscore',  label:'NPScore' },
];

export default function Admin() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('schedule');

  return (
    <div style={{ minHeight:'100dvh', background:'var(--color-bg)' }}>
      {/* Header */}
      <div style={{ background:'white', borderBottom:'1px solid var(--color-border)', paddingTop:'calc(var(--safe-top) + 12px)', paddingBottom:'12px', paddingLeft:'16px', paddingRight:'16px', display:'flex', alignItems:'center', justifyContent:'space-between', position:'sticky', top:0, zIndex:20 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <button onClick={() => navigate('/home')} style={{ background:'none', border:'none', cursor:'pointer', padding:4 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15,18 9,12 15,6" /></svg>
          </button>
          <Logo size="sm" />
          <span style={{ fontWeight:800, fontSize:'0.85rem', background:'var(--color-yellow)', padding:'3px 10px', borderRadius:100 }}>ADMIN</span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display:'flex', background:'white', borderBottom:'1px solid var(--color-border)', overflowX:'auto' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            style={{ flex:'0 0 auto', padding:'11px 16px', background:'none', border:'none',
              fontWeight: tab===t.key ? 700 : 500,
              color: tab===t.key ? 'var(--color-green)' : 'var(--color-text-secondary)',
              borderBottom: tab===t.key ? '2px solid var(--color-green)' : '2px solid transparent',
              cursor:'pointer', fontSize:'0.875rem', whiteSpace:'nowrap' }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding:'16px', maxWidth:600, margin:'0 auto' }}>
        {tab === 'schedule' && <ScheduleTab />}
        {tab === 'matches'  && <MatchesTab />}
        {tab === 'courts'   && <CourtsTab />}
        {tab === 'users'    && <UsersTab />}
        {tab === 'npscore'  && <NpScoreTab />}
      </div>
    </div>
  );
}
