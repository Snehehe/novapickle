import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios.js';
import CourtMap from '../components/CourtMap.jsx';

export default function Courts() {
  const [courts, setCourts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourt, setSelectedCourt] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/courts')
      .then(({ data }) => setCourts(Array.isArray(data) ? data : []))
      .catch(() => setCourts([]))
      .finally(() => setLoading(false));
  }, []);

  const publicCourts = courts.filter((c) => !c.is_private);
  const privateCourts = courts.filter((c) => c.is_private);

  return (
    <div className="content-with-nav">
      {/* Map */}
      <div style={{ position: 'relative' }}>
        <CourtMap
          courts={publicCourts}
          selectedIds={selectedCourt ? [selectedCourt.id] : []}
          onCourtClick={setSelectedCourt}
          height={300}
        />
      </div>

      {/* Court info popup */}
      {selectedCourt && (
        <div className="card" style={{ margin: '12px 16px', background: '#f0fdf4', border: '2px solid var(--color-green)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '1rem' }}>{selectedCourt.name}</div>
              {selectedCourt.address && <div style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginTop: 2 }}>{selectedCourt.address}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <span className="badge badge-green">{selectedCourt.num_courts} court{selectedCourt.num_courts !== 1 ? 's' : ''}</span>
                <span className="badge badge-gray">{selectedCourt.indoor ? 'Indoor' : 'Outdoor'}</span>
              </div>
            </div>
            <button onClick={() => setSelectedCourt(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, borderRadius: '50%' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
          </div>
        </div>
      )}

      <div style={{ padding: '0 16px 16px' }}>
        {/* Section: Public courts */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 12px' }}>
          <h2 style={{ fontWeight: 800, fontSize: '1.1rem' }}>Loudoun County Courts</h2>
          <span className="badge badge-green">{publicCourts.length}</span>
        </div>

        {loading ? (
          <div className="loading-center"><div className="spinner" /></div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {publicCourts.map((court) => (
              <CourtListItem
                key={court.id}
                court={court}
                selected={selectedCourt?.id === court.id}
                onClick={() => setSelectedCourt(selectedCourt?.id === court.id ? null : court)}
              />
            ))}
          </div>
        )}

        {privateCourts.length > 0 && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '20px 0 12px' }}>
              <h2 style={{ fontWeight: 800, fontSize: '1.1rem' }}>My Private Courts</h2>
              <span className="badge badge-gray">{privateCourts.length}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {privateCourts.map((court) => (
                <CourtListItem key={court.id} court={court} selected={false} onClick={() => {}} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* FAB */}
      <button
        onClick={() => navigate('/add-court')}
        style={{
          position: 'fixed', bottom: 80, right: 20,
          width: 56, height: 56, borderRadius: '50%',
          background: 'var(--color-green)', color: 'white',
          border: 'none', cursor: 'pointer',
          boxShadow: '0 4px 12px rgba(76,175,80,0.4)',
          fontSize: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 15, transition: 'transform 0.15s',
        }}
        title="Add a Court"
        onMouseEnter={(e) => e.target.style.transform = 'scale(1.1)'}
        onMouseLeave={(e) => e.target.style.transform = 'scale(1)'}
      >
        +
      </button>
    </div>
  );
}

function CourtListItem({ court, selected, onClick }) {
  return (
    <div
      onClick={onClick}
      style={{
        background: selected ? '#f0fdf4' : 'white',
        border: `2px solid ${selected ? 'var(--color-green)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius)',
        padding: '12px 14px',
        cursor: 'pointer',
        transition: 'all 0.15s',
        display: 'flex',
        gap: 12,
        alignItems: 'flex-start',
      }}
    >
      <div style={{
        width: 40, height: 40, borderRadius: 'var(--radius-sm)',
        background: selected ? 'var(--color-green)' : 'var(--color-yellow)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '1.2rem', flexShrink: 0,
      }}>
        🏓
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{court.name}</div>
        {court.address && <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: 2 }}>{court.address}</div>}
        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          <span className="badge badge-green" style={{ fontSize: '0.7rem' }}>{court.num_courts} court{court.num_courts !== 1 ? 's' : ''}</span>
          <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>{court.indoor ? 'Indoor' : 'Outdoor'}</span>
          {court.is_private && <span className="badge badge-yellow" style={{ fontSize: '0.7rem' }}>Private</span>}
        </div>
      </div>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={selected ? 'var(--color-green)' : 'var(--color-text-secondary)'} strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
        <polyline points="9,18 15,12 9,6" />
      </svg>
    </div>
  );
}
