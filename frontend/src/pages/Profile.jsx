import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import CourtMap from '../components/CourtMap.jsx';

export default function Profile() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Edit fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [playerType, setPlayerType] = useState('singles');
  const [skillLevel, setSkillLevel] = useState('beginner');
  const [anyDoubles, setAnyDoubles] = useState(false);
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');

  // Courts
  const [allCourts, setAllCourts] = useState([]);
  const [selectedCourtIds, setSelectedCourtIds] = useState([]);
  const [anyCourtSelected, setAnyCourtSelected] = useState(false);
  const [showCourts, setShowCourts] = useState(false);
  const [courtSaving, setCourtSaving] = useState(false);

  // Partner / team
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [teamNameEdit, setTeamNameEdit] = useState('');
  const [editingTeamName, setEditingTeamName] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get('/users/me');
      setProfile(data);
      setFirstName(data.firstName);
      setLastName(data.lastName);
      setPlayerType(data.playerType);
      setSkillLevel(data.skillLevel);
      setAnyDoubles(data.anyDoubles);
      setAge(data.age ?? '');
      setGender(data.gender ?? '');
      setAnyCourtSelected(data.anyCourtSelected);
      setSelectedCourtIds(data.courts?.map((c) => c.id) || []);
      if (data.doublesTeam) setTeamNameEdit(data.doublesTeam.team_name);
    } finally { setLoading(false); }
  };

  const loadAllCourts = async () => {
    try {
      const { data } = await api.get('/courts');
      setAllCourts(Array.isArray(data) ? data : []);
    } catch {
      setAllCourts([]);
    }
  };

  useEffect(() => { load(); }, []);

  async function saveProfile() {
    setSaving(true); setError(''); setMsg('');
    try {
      await api.put('/users/me', {
        firstName, lastName, playerType, skillLevel, anyDoubles,
        age: age !== '' ? parseInt(age, 10) : null,
        gender: gender || null,
      });
      await refreshUser();
      setMsg('Profile saved!');
    } catch (e) {
      setError(e.response?.data?.error || 'Save failed');
    } finally { setSaving(false); }
  }

  async function saveCourts() {
    if (!anyCourtSelected && selectedCourtIds.length < 3) {
      setError('Select at least 3 courts or choose Any Court');
      return;
    }
    setCourtSaving(true); setError(''); setMsg('');
    try {
      await api.put('/courts/user-courts', { courtIds: selectedCourtIds, anyCourtSelected });
      setMsg('Courts updated!');
      setShowCourts(false);
      await load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to update courts');
    } finally { setCourtSaving(false); }
  }

  async function searchUsers() {
    if (searchQ.length < 2) return;
    setSearching(true);
    try {
      const { data } = await api.get(`/users/search?q=${encodeURIComponent(searchQ)}`);
      setSearchResults(Array.isArray(data) ? data : []);
    } catch {
      setSearchResults([]);
    } finally { setSearching(false); }
  }

  async function sendPartnerRequest(toUserId) {
    try {
      await api.post('/users/partner-request', { toUserId });
      setMsg('Partner request sent!');
      setShowSearch(false);
      setSearchQ('');
      setSearchResults([]);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send request');
    }
  }

  async function respondToRequest(requestId, action) {
    try {
      await api.put(`/users/partner-request/${requestId}`, { action });
      setMsg(action === 'accept' ? 'Partner request accepted!' : 'Request declined.');
      await load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed');
    }
  }

  async function dissolveTeam() {
    if (!window.confirm('Dissolve your doubles team? This cannot be undone.')) return;
    try {
      await api.delete('/users/partner');
      setMsg('Team dissolved.');
      await load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to dissolve team');
    }
  }

  async function saveTeamName() {
    try {
      await api.put('/users/team-name', { teamName: teamNameEdit });
      setMsg('Team name updated!');
      setEditingTeamName(false);
      await load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed');
    }
  }

  function toggleCourt(id) {
    setSelectedCourtIds((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
  }

  if (loading) return <div className="loading-center content-with-nav"><div className="spinner" /></div>;

  return (
    <div className="content-with-nav">
      <div style={{ padding: '20px 16px', background: 'linear-gradient(135deg, #F5E642, #4CAF50)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div className="avatar" style={{ width: 56, height: 56, fontSize: '1.4rem' }}>
            {profile?.firstName?.[0]}{profile?.lastName?.[0]}
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.2rem' }}>{profile?.firstName} {profile?.lastName}</div>
            <div style={{ fontSize: '0.875rem', opacity: 0.8 }}>{profile?.phone}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <span className="badge badge-green" style={{ fontSize: '0.7rem' }}>{profile?.skillLevel}</span>
              <span className="badge badge-yellow" style={{ fontSize: '0.7rem' }}>{profile?.playerType}</span>
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <div className="alert alert-error">{error}</div>}
        {msg && <div className="alert alert-success">{msg}</div>}

        {/* Profile info */}
        <section className="card">
          <h2 style={{ fontWeight: 800, marginBottom: 14, fontSize: '1rem' }}>Profile Info</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">First Name</label>
                <input className="form-input" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Last Name</label>
                <input className="form-input" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Phone (read-only)</label>
              <input className="form-input" value={profile?.phone || ''} readOnly
                style={{ background: 'var(--color-bg)', color: 'var(--color-text-secondary)' }} />
            </div>
            <div className="form-group">
              <label className="form-label">Player Type</label>
              <select className="form-input" value={playerType} onChange={(e) => setPlayerType(e.target.value)}>
                <option value="singles">Singles</option>
                <option value="doubles">Doubles</option>
                <option value="both">Both</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Skill Level</label>
              <select className="form-input" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)}>
                <option value="beginner">Beginner (2.0–2.5)</option>
                <option value="intermediate">Intermediate (3.0–3.5)</option>
                <option value="advanced">Advanced (4.0–4.5)</option>
                <option value="pro">Pro (5.0+)</option>
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Age <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(optional)</span></label>
                <input className="form-input" type="number" min="13" max="100" placeholder="e.g. 34"
                  value={age} onChange={(e) => setAge(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Gender <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(optional)</span></label>
                <select className="form-input" value={gender} onChange={(e) => setGender(e.target.value)}>
                  <option value="">Prefer not to say</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="non-binary">Non-binary</option>
                  <option value="prefer-not-to-say">Prefer not to say</option>
                </select>
              </div>
            </div>
            {(playerType === 'singles' || playerType === 'both') && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={anyDoubles} onChange={(e) => setAnyDoubles(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: 'var(--color-green)' }} />
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Open to "Any Doubles" pairing</span>
              </label>
            )}
            <button className="btn btn-primary btn-block" onClick={saveProfile} disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </section>

        {/* Preferred courts */}
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h2 style={{ fontWeight: 800, fontSize: '1rem' }}>Preferred Courts</h2>
            <button className="btn btn-outline btn-sm" onClick={() => {
              setShowCourts(!showCourts);
              if (!showCourts && allCourts.length === 0) loadAllCourts();
            }}>
              {showCourts ? 'Close' : 'Edit'}
            </button>
          </div>
          {profile?.anyCourtSelected ? (
            <span className="badge badge-green">Any Court (all courts)</span>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {profile?.courts?.map((c) => (
                <span key={c.id} className="badge badge-gray" style={{ fontSize: '0.75rem' }}>{c.name}</span>
              ))}
              {(!profile?.courts || profile.courts.length === 0) && (
                <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>No courts selected</span>
              )}
            </div>
          )}

          {showCourts && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <CourtMap courts={allCourts.filter((c) => !c.is_private)}
                selectedIds={anyCourtSelected ? allCourts.map((c) => c.id) : selectedCourtIds}
                onCourtClick={(c) => !anyCourtSelected && toggleCourt(c.id)} height={200} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={anyCourtSelected} onChange={(e) => setAnyCourtSelected(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: 'var(--color-green)' }} />
                <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>Any Court</span>
              </label>
              <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {allCourts.filter((c) => !c.is_private).map((c) => (
                  <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, background: selectedCourtIds.includes(c.id) && !anyCourtSelected ? '#f0fdf4' : 'var(--color-bg)', border: `1.5px solid ${selectedCourtIds.includes(c.id) && !anyCourtSelected ? 'var(--color-green)' : 'var(--color-border)'}`, cursor: anyCourtSelected ? 'default' : 'pointer', opacity: anyCourtSelected ? 0.6 : 1 }}
                    onClick={() => !anyCourtSelected && toggleCourt(c.id)}>
                    <input type="checkbox" readOnly checked={anyCourtSelected || selectedCourtIds.includes(c.id)} style={{ width: 16, height: 16, accentColor: 'var(--color-green)', pointerEvents: 'none' }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{c.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>{c.address}</div>
                    </div>
                  </label>
                ))}
              </div>
              {!anyCourtSelected && <p style={{ fontSize: '0.8rem', color: selectedCourtIds.length < 3 ? 'var(--color-error)' : 'var(--color-green)', fontWeight: 600 }}>{selectedCourtIds.length}/3+ selected</p>}
              <button className="btn btn-green btn-block" onClick={saveCourts} disabled={courtSaving || (!anyCourtSelected && selectedCourtIds.length < 3)}>
                {courtSaving ? 'Saving...' : 'Save Courts'}
              </button>
            </div>
          )}
        </section>

        {/* Doubles team */}
        <section className="card">
          <h2 style={{ fontWeight: 800, fontSize: '1rem', marginBottom: 12 }}>Doubles Team</h2>
          {profile?.doublesTeam ? (
            <div>
              {editingTeamName ? (
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <input className="form-input" value={teamNameEdit} onChange={(e) => setTeamNameEdit(e.target.value)} style={{ flex: 1 }} />
                  <button className="btn btn-green btn-sm" onClick={saveTeamName}>Save</button>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditingTeamName(false)}>Cancel</button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>🤝 {profile.doublesTeam.team_name}</div>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditingTeamName(true)}>Rename</button>
                </div>
              )}
              <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                {[{ name: profile.doublesTeam.p1_name, isYou: profile.doublesTeam.player1_id === user?.id },
                  { name: profile.doublesTeam.p2_name, isYou: profile.doublesTeam.player2_id === user?.id }].map((p, i) => (
                  <div key={i} style={{ flex: 1, padding: '10px', background: p.isYou ? '#f0fdf4' : 'var(--color-bg)', borderRadius: 8, textAlign: 'center', border: `2px solid ${p.isYou ? 'var(--color-green)' : 'var(--color-border)'}` }}>
                    <div className="avatar" style={{ margin: '0 auto 6px' }}>{p.name?.split(' ').map((n) => n[0]).join('')}</div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{p.name}</div>
                    {p.isYou && <div style={{ fontSize: '0.7rem', color: 'var(--color-green)', fontWeight: 700 }}>You</div>}
                  </div>
                ))}
              </div>
              <button className="btn btn-danger btn-block btn-sm" onClick={dissolveTeam}>Dissolve Team</button>
            </div>
          ) : (
            <div>
              {profile?.pendingPartnerRequests?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBottom: 8 }}>Incoming Requests</div>
                  {profile.pendingPartnerRequests.map((req) => (
                    <div key={req.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: '#fef9c3', borderRadius: 8, marginBottom: 6, border: '1px solid #fcd34d' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{req.from_name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>{req.from_email}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-green btn-sm" onClick={() => respondToRequest(req.id, 'accept')}>Accept</button>
                        <button className="btn btn-outline btn-sm" onClick={() => respondToRequest(req.id, 'decline')}>Decline</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginBottom: 12 }}>
                You're not on a doubles team yet. Search for a player to send a partner request.
              </p>
              {!showSearch ? (
                <button className="btn btn-outline btn-block" onClick={() => setShowSearch(true)}>Find a Partner</button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="form-input" placeholder="Search by name or email..."
                      value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && searchUsers()} style={{ flex: 1 }} />
                    <button className="btn btn-green btn-sm" onClick={searchUsers} disabled={searching || searchQ.length < 2}>
                      {searching ? '...' : 'Search'}
                    </button>
                  </div>
                  {searchResults.map((u) => (
                    <div key={u.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'white', border: '1.5px solid var(--color-border)', borderRadius: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{u.firstName} {u.lastName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>{u.skillLevel} · {u.playerType}</div>
                      </div>
                      <button className="btn btn-green btn-sm" onClick={() => sendPartnerRequest(u.id)}>Request</button>
                    </div>
                  ))}
                  {searchResults.length === 0 && searchQ.length >= 2 && !searching && (
                    <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', textAlign: 'center' }}>No players found</p>
                  )}
                  <button className="btn btn-outline btn-sm" onClick={() => { setShowSearch(false); setSearchQ(''); setSearchResults([]); }}>Cancel</button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Logout & admin */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {user?.isAdmin && (
            <button className="btn btn-outline btn-block" onClick={() => navigate('/admin')}
              style={{ borderColor: 'var(--color-green)', color: 'var(--color-green)' }}>
              ⚙️ Admin Panel
            </button>
          )}
          <button className="btn btn-danger btn-block" onClick={() => { logout(); navigate('/'); }}>
            Log Out
          </button>
        </div>
      </div>
    </div>
  );
}
