import { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import api from '../api/axios.js';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function sendReset() {
    setError(''); setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setMsg('If an account with that email exists, a reset link has been sent.');
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send reset email');
    } finally { setLoading(false); }
  }

  async function doReset() {
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setError(''); setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      setDone(true);
    } catch (e) {
      setError(e.response?.data?.error || 'Reset failed. The link may have expired.');
    } finally { setLoading(false); }
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'white', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'calc(var(--safe-top) + 32px) 24px calc(var(--safe-bottom) + 32px)' }}>
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div style={{ marginBottom: 28, display: 'flex', justifyContent: 'center' }}>
          <Logo size="md" />
        </div>

        {done ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>✅</div>
            <h2 style={{ fontWeight: 800, marginBottom: 8 }}>Password Reset!</h2>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: 20 }}>Your password has been updated.</p>
            <button className="btn btn-green btn-block" onClick={() => navigate('/login')}>Go to Login</button>
          </div>
        ) : token ? (
          <>
            <h1 style={{ fontWeight: 800, fontSize: '1.5rem', marginBottom: 6 }}>Set New Password</h1>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: 20, fontSize: '0.9rem' }}>Enter your new password below.</p>
            {error && <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">New Password</label>
                <input className="form-input" type="password" placeholder="Min. 8 characters"
                  value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Confirm Password</label>
                <input className="form-input" type="password" placeholder="Re-enter password"
                  value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && doReset()} />
              </div>
              <button className="btn btn-primary btn-block" onClick={doReset} disabled={loading || !password || !confirm}>
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 style={{ fontWeight: 800, fontSize: '1.5rem', marginBottom: 6 }}>Forgot Password?</h1>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: 20, fontSize: '0.9rem' }}>
              Enter your email and we'll send you a reset link.
            </p>
            {error && <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div>}
            {msg && <div className="alert alert-success" style={{ marginBottom: 14 }}>{msg}</div>}
            {!msg && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input className="form-input" type="email" placeholder="you@example.com"
                    value={email} onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendReset()} />
                </div>
                <button className="btn btn-primary btn-block" onClick={sendReset} disabled={loading || !email}>
                  {loading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </div>
            )}
          </>
        )}

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
          <Link to="/login" style={{ color: 'var(--color-green)', fontWeight: 700 }}>Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
