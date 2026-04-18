import { useNavigate } from 'react-router-dom';
import Logo from '../components/Logo.jsx';

export default function Splash() {
  const navigate = useNavigate();

  return (
    <div style={{
      minHeight: '100dvh',
      background: 'linear-gradient(180deg, #FFFFFF 0%, #F0FDF4 60%, #FFFFFF 100%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 'calc(var(--safe-top) + 24px) 32px calc(var(--safe-bottom) + 24px)',
      textAlign: 'center',
    }}>
      {/* Ball decoration */}
      <div style={{
        position: 'absolute',
        top: 60,
        right: 30,
        opacity: 0.15,
      }}>
        <svg width="120" height="120" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="30" fill="#F5E642" />
        </svg>
      </div>
      <div style={{
        position: 'absolute',
        bottom: 100,
        left: 20,
        opacity: 0.1,
      }}>
        <svg width="80" height="80" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="30" fill="#4CAF50" />
        </svg>
      </div>

      <div style={{ marginBottom: 32 }}>
        <Logo size="xl" />
      </div>

      <p style={{
        fontSize: '1.1rem',
        color: 'var(--color-text-secondary)',
        marginBottom: 12,
        maxWidth: 320,
        lineHeight: 1.6,
      }}>
        Pickleball matchmaking for <strong style={{ color: 'var(--color-green)' }}>Loudoun County</strong>, Northern Virginia
      </p>

      <p style={{
        fontSize: '0.875rem',
        color: 'var(--color-text-secondary)',
        marginBottom: 48,
      }}>
        Daily matches · Weekly tournaments · Local courts
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%', maxWidth: 320 }}>
        <button
          className="btn btn-primary btn-block"
          style={{ padding: '16px', fontSize: '1.1rem' }}
          onClick={() => navigate('/signup')}
        >
          Get Started
        </button>
        <button
          className="btn btn-outline btn-block"
          style={{ padding: '14px', fontSize: '1rem' }}
          onClick={() => navigate('/login')}
        >
          I already have an account
        </button>
      </div>

      <div style={{
        marginTop: 48,
        display: 'flex',
        gap: 32,
        color: 'var(--color-text-secondary)',
        fontSize: '0.8rem',
      }}>
        {['Daily Matches', 'Live Brackets', 'Local Courts'].map((feat) => (
          <div key={feat} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: '1.4rem' }}>{feat === 'Daily Matches' ? '🏓' : feat === 'Live Brackets' ? '🏆' : '📍'}</span>
            <span>{feat}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
