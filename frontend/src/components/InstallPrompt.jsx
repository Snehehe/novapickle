import { useState, useEffect } from 'react';

/**
 * Shows an "Add to Home Screen" banner when the browser fires the
 * beforeinstallprompt event (Chrome/Android/Edge).
 * On iOS Safari the banner explains the manual install steps instead.
 */
export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosTip, setShowIosTip] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Don't show if already installed (running in standalone mode)
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    if (window.navigator.standalone) return; // iOS standalone

    // Check if user already dismissed
    if (sessionStorage.getItem('pwa-prompt-dismissed')) return;

    // Chrome / Android — capture the native install prompt
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);

    // iOS Safari — show manual instructions
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isInStandalone = window.navigator.standalone;
    if (isIos && !isInStandalone) {
      setShowIosTip(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  function dismiss() {
    sessionStorage.setItem('pwa-prompt-dismissed', '1');
    setDeferredPrompt(null);
    setShowIosTip(false);
    setDismissed(true);
  }

  async function install() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') dismiss();
    else dismiss();
  }

  if (dismissed) return null;

  // Android/Chrome install banner
  if (deferredPrompt) {
    return (
      <div style={{
        position: 'fixed', bottom: 'calc(var(--nav-height) + 12px)', left: 12, right: 12,
        background: 'white', borderRadius: 12, padding: '14px 16px',
        boxShadow: '0 4px 24px rgba(0,0,0,0.18)', zIndex: 100,
        display: 'flex', alignItems: 'center', gap: 12,
        border: '1px solid var(--color-border)',
      }}>
        <img src="/icon-192.png" alt="NovaPickle" style={{ width: 44, height: 44, borderRadius: 10 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>Install NovaPickle</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
            Add to your home screen for the best experience
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button onClick={install} style={{
            background: 'var(--color-green)', color: 'white', border: 'none',
            borderRadius: 8, padding: '7px 14px', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer',
          }}>
            Install
          </button>
          <button onClick={dismiss} style={{
            background: 'none', border: 'none', color: 'var(--color-text-secondary)',
            fontSize: '0.75rem', cursor: 'pointer', padding: '2px 0',
          }}>
            Not now
          </button>
        </div>
      </div>
    );
  }

  // iOS Safari tip
  if (showIosTip) {
    return (
      <div style={{
        position: 'fixed', bottom: 'calc(var(--nav-height) + 12px)', left: 12, right: 12,
        background: 'white', borderRadius: 12, padding: '14px 16px',
        boxShadow: '0 4px 24px rgba(0,0,0,0.18)', zIndex: 100,
        border: '1px solid var(--color-border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>Install NovaPickle</div>
          <button onClick={dismiss} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.1rem', color: 'var(--color-text-secondary)', padding: 0 }}>
            ×
          </button>
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
          Tap the <strong>Share</strong> button at the bottom of Safari, then tap{' '}
          <strong>"Add to Home Screen"</strong> to install the app.
        </div>
        {/* Arrow pointing down toward Safari toolbar */}
        <div style={{
          position: 'absolute', bottom: -10, left: '50%', transform: 'translateX(-50%)',
          width: 0, height: 0,
          borderLeft: '10px solid transparent', borderRight: '10px solid transparent',
          borderTop: '10px solid white',
          filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.1))',
        }} />
      </div>
    );
  }

  return null;
}
