import { useState, useEffect } from 'react';
import api from '../api/axios.js';
import { safeFormat } from '../utils/date.js';

export default function ChampionBanner() {
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    api.get('/tournament/banner').then(({ data }) => setBanner(data)).catch(() => {});
  }, []);

  if (!banner) return null;

  return (
    <div style={{
      background: 'linear-gradient(135deg, #F5E642, #4CAF50)',
      padding: '12px 16px',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
    }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Current Champions</div>
        <div style={{ fontWeight: 600, fontSize: '1rem' }}>{banner.display_name}</div>
        {banner.crowned_at && (() => {
          const label = safeFormat(banner.crowned_at, 'MMM d, yyyy');
          return label ? (
            <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>Week of {label}</div>
          ) : null;
        })()}
      </div>
    </div>
  );
}
