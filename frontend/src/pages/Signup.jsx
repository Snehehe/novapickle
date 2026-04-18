import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';

const STEPS = ['Account', 'Profile', 'Courts'];

export default function Signup() {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [playerType, setPlayerType] = useState('singles');
  const [skillLevel, setSkillLevel] = useState('beginner');
  const [anyDoubles, setAnyDoubles] = useState(false);
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [courts, setCourts] = useState([]);
  const [selectedCourtIds, setSelectedCourtIds] = useState([]);
  const [anyCourtSelected, setAnyCourtSelected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (step === 3) {
      api.get('/courts')
        .then(({ data }) => setCourts(Array.isArray(data) ? data : []))
        .catch(() => setCourts([]));
    }
  }, [step]);

  function validateStep1() {
    if (!email.includes('@')) return 'Please enter a valid email address.';
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    return null;
  }

  function validateStep2() {
    if (!firstName.trim()) return 'First name is required.';
    if (!lastName.trim()) return 'Last name is required.';
    return null;
  }

  function toggleCourt(courtId) {
    setSelectedCourtIds((prev) =>
      prev.includes(courtId) ? prev.filter((id) => id !== courtId) : [...prev, courtId]
    );
  }

  async function completeSignup() {
    if (!anyCourtSelected && selectedCourtIds.length < 3) {
      setError('Please select at least 3 courts or choose "Any Court".');
      return;
    }
    setError(''); setLoading(true);
    try {
      const { data } = await api.post('/auth/signup', {
        email,
        password,
        firstName,
        lastName,
        playerType,
        skillLevel,
        courtIds: selectedCourtIds,
        anyCourtSelected,
        anyDoubles,
        age: age ? parseInt(age, 10) : undefined,
        gender: gender || undefined,
      });
      login(data.user, data.token);
      navigate('/home');
    } catch (e) {
      setError(e.response?.data?.error || 'Signup failed. Please try again.');
    } finally { setLoading(false); }
  }

  const stepContent = () => {
    switch (step) {
      case 1: return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 6 }}>Create your account</h2>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>You'll use this to log in.</p>
          </div>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input className="form-input" type="email" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input className="form-input" type="password" placeholder="Min. 8 characters"
              value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm Password</label>
            <input className="form-input" type="password" placeholder="Re-enter password"
              value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" />
          </div>
          <button className="btn btn-primary btn-block" onClick={() => {
            const err = validateStep1(); if (err) { setError(err); return; }
            setError(''); setStep(2);
          }} disabled={!email || !password || !confirmPassword}>
            Continue
          </button>
        </div>
      );

      case 2: return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 6 }}>Your profile</h2>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>Tell us about yourself.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label className="form-label">First Name</label>
              <input className="form-input" type="text" placeholder="Jane"
                value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Last Name</label>
              <input className="form-input" type="text" placeholder="Smith"
                value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
          <div className="form-group">
            <label className="form-label">Player Type</label>
            <select className="form-input" value={playerType} onChange={(e) => setPlayerType(e.target.value)}>
              <option value="singles">Singles only</option>
              <option value="doubles">Doubles only</option>
              <option value="both">Both singles & doubles</option>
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
          {(playerType === 'singles' || playerType === 'both') && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={anyDoubles} onChange={(e) => setAnyDoubles(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: 'var(--color-green)' }} />
              <span style={{ fontSize: '0.9rem' }}>
                <strong>Open to "Any Doubles"</strong> — pair with random partner for daily doubles matches
              </span>
            </label>
          )}
          <button className="btn btn-primary btn-block" onClick={() => {
            const err = validateStep2(); if (err) { setError(err); return; }
            setError(''); setStep(3);
          }} disabled={!firstName || !lastName}>
            Continue
          </button>
        </div>
      );

      case 3: return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 6 }}>Choose your courts</h2>
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
              Select at least 3 courts where you'll play, or choose "Any Court".
            </p>
          </div>

          <label style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', cursor: 'pointer',
            background: anyCourtSelected ? '#f0fdf4' : 'var(--color-bg)',
            border: '2px solid ' + (anyCourtSelected ? 'var(--color-green)' : 'var(--color-border)'),
            borderRadius: 'var(--radius-sm)', transition: 'all 0.15s',
          }}>
            <input type="checkbox" checked={anyCourtSelected} onChange={(e) => { setAnyCourtSelected(e.target.checked); setSelectedCourtIds([]); }}
              style={{ width: 18, height: 18, accentColor: 'var(--color-green)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: anyCourtSelected ? 'var(--color-green)' : 'var(--color-text)' }}>Any Court</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>Match me at any court in Loudoun County</div>
            </div>
          </label>

          {!anyCourtSelected && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
              {selectedCourtIds.length} of 3 minimum selected
              {selectedCourtIds.length < 3 && <span style={{ color: 'var(--color-error)' }}> — need {3 - selectedCourtIds.length} more</span>}
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {courts.filter((c) => !c.is_private).map((court) => {
              const selected = selectedCourtIds.includes(court.id);
              return (
                <div key={court.id}
                  onClick={() => !anyCourtSelected && toggleCourt(court.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
                    background: selected && !anyCourtSelected ? '#f0fdf4' : 'white',
                    border: '2px solid ' + (selected && !anyCourtSelected ? 'var(--color-green)' : 'var(--color-border)'),
                    borderRadius: 'var(--radius-sm)', cursor: anyCourtSelected ? 'default' : 'pointer',
                    transition: 'all 0.15s', opacity: anyCourtSelected ? 0.5 : 1,
                  }}
                >
                  <div style={{
                    width: 20, height: 20, borderRadius: 4, border: '2px solid ' + (selected && !anyCourtSelected ? 'var(--color-green)' : 'var(--color-border)'),
                    background: selected && !anyCourtSelected ? 'var(--color-green)' : 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.15s',
                  }}>
                    {selected && !anyCourtSelected && (
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <polyline points="2,6 5,9 10,3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{court.name}</div>
                    {court.address && <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.8rem', marginTop: 2 }}>{court.address}</div>}
                  </div>
                </div>
              );
            })}
          </div>

          {courts.length === 0 && (
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem', textAlign: 'center', padding: '16px 0' }}>
              Loading courts...
            </p>
          )}

          <button className="btn btn-green btn-block" style={{ padding: '16px', fontSize: '1rem', marginTop: 8 }}
            onClick={completeSignup}
            disabled={loading || (!anyCourtSelected && selectedCourtIds.length < 3)}>
            {loading ? 'Creating account...' : 'Complete Sign Up'}
          </button>
        </div>
      );

      default: return null;
    }
  };

  return (
    <div style={{ minHeight: '100dvh', background: 'white', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: 'calc(var(--safe-top) + 12px) 20px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => step > 1 ? setStep(s => s - 1) : navigate('/')}
          style={{ background: 'none', padding: 6, border: 'none', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <Logo size="sm" />
      </div>

      <div style={{ padding: '16px 20px 0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center',
                justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem',
                background: step > i + 1 ? 'var(--color-green)' : step === i + 1 ? 'var(--color-yellow)' : 'var(--color-border)',
                color: step > i + 1 ? 'white' : 'var(--color-text)',
                transition: 'all 0.2s',
              }}>
                {step > i + 1 ? '✓' : i + 1}
              </div>
              <span style={{ fontSize: '0.65rem', color: step === i + 1 ? 'var(--color-text)' : 'var(--color-text-secondary)', fontWeight: step === i + 1 ? 700 : 400 }}>
                {s}
              </span>
            </div>
          ))}
        </div>
        <div style={{ height: 4, background: 'var(--color-border)', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', background: 'var(--color-green)', borderRadius: 2, width: `${((step - 1) / (STEPS.length - 1)) * 100}%`, transition: 'width 0.3s ease' }} />
        </div>
      </div>

      <div style={{ flex: 1, padding: '24px 20px', overflow: 'auto' }}>
        {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}
        {stepContent()}
      </div>

      {step === 1 && (
        <div style={{ padding: '16px 20px', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.875rem', borderTop: '1px solid var(--color-border)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--color-green)', fontWeight: 700 }}>Log In</Link>
        </div>
      )}
    </div>
  );
}
