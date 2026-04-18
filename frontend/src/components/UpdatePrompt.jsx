import { useState, useEffect } from 'react';

/**
 * Shows a banner when a new version of the app is available.
 * The SW fires the sw-update-available event (wired up in main.jsx).
 */
export default function UpdatePrompt() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const handler = () => setShow(true);
    window.addEventListener('sw-update-available', handler);
    return () => window.removeEventListener('sw-update-available', handler);
  }, []);

  if (!show) return null;

  function reload() {
    if (window.__swUpdateFn) window.__swUpdateFn(true);
    window.location.reload();
  }

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 200,
      background: 'var(--color-green)', color: 'white',
      padding: '12px 16px', display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', gap: 12,
      boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
    }}>
      <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>
        A new version is available
      </div>
      <button onClick={reload} style={{
        background: 'white', color: 'var(--color-green)', border: 'none',
        borderRadius: 8, padding: '6px 14px', fontWeight: 800,
        fontSize: '0.82rem', cursor: 'pointer', flexShrink: 0,
      }}>
        Update
      </button>
    </div>
  );
}
