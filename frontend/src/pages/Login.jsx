import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  async function emailLogin() {
    setError(''); setLoading(true);
    try {
      const { data } = await api.post('/auth/login/email', { email, password });
      login(data.user, data.token);
      navigate('/home');
    } catch (e) {
      setError(e.response?.data?.error || 'Invalid credentials');
    } finally { setLoading(false); }
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'white', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: 'calc(var(--safe-top) + 16px) 24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => navigate('/')} style={{ background: 'none', padding: 6, border: 'none', borderRadius: '50%', cursor: 'pointer' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <Logo size="sm" />
      </div>

      <div style={{ padding: '24px', flex: 1 }}>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: 6 }}>Welcome back</h1>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: 24 }}>Log in to your NovaPickle account</p>

        {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input
              className="form-input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              className="form-input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && emailLogin()}
              autoComplete="current-password"
            />
          </div>
          <div style={{ textAlign: 'right' }}>
            <Link to="/forgot-password" style={{ fontSize: '0.875rem', color: 'var(--color-green)', fontWeight: 600 }}>
              Forgot password?
            </Link>
          </div>
          <button className="btn btn-primary btn-block" onClick={emailLogin} disabled={loading || !email || !password}>
            {loading ? 'Logging in...' : 'Log In'}
          </button>
        </div>

        <div style={{ marginTop: 32, textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
          Don't have an account?{' '}
          <Link to="/signup" style={{ color: 'var(--color-green)', fontWeight: 700 }}>Sign Up</Link>
        </div>
      </div>
    </div>
  );
}
