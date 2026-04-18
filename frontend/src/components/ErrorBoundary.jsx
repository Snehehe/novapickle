import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('React render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          minHeight: '100dvh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', padding: 24,
          background: '#fff', textAlign: 'center',
        }}>
          <div style={{ fontSize: '3rem', marginBottom: 16 }}>⚠️</div>
          <h2 style={{ fontWeight: 800, fontSize: '1.2rem', marginBottom: 8 }}>
            Something went wrong
          </h2>
          <p style={{
            color: '#6b7280', fontSize: '0.875rem', marginBottom: 20,
            maxWidth: 360,
          }}>
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <button
            onClick={() => { this.setState({ error: null }); window.location.href = '/home'; }}
            style={{
              padding: '10px 24px', background: '#4CAF50', color: 'white',
              border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer',
              fontSize: '0.9rem',
            }}
          >
            Go to Home
          </button>
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: 10, padding: '8px 20px', background: 'none',
              border: '1px solid #d1d5db', borderRadius: 8, fontWeight: 600,
              cursor: 'pointer', fontSize: '0.875rem',
            }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
