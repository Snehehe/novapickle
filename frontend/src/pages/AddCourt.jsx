import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CourtMap from '../components/CourtMap.jsx';
import api from '../api/axios.js';

export default function AddCourt() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [notes, setNotes] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  function handlePhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result);
    reader.readAsDataURL(file);
  }

  function getGPS() {
    if (!navigator.geolocation) { setError('Geolocation not supported'); return; }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setGpsLoading(false);
      },
      (err) => {
        setError('Could not get location: ' + err.message);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function submit() {
    if (!name.trim()) { setError('Court name is required'); return; }
    if (!isPrivate && (!lat || !lng)) { setError('Please provide GPS coordinates'); return; }
    setError(''); setLoading(true);

    const form = new FormData();
    form.append('name', name.trim());
    form.append('address', address.trim());
    form.append('lat', lat || '0');
    form.append('lng', lng || '0');
    form.append('notes', notes.trim());
    form.append('isPrivate', isPrivate ? 'true' : 'false');
    if (photo) form.append('photo', photo);

    try {
      const { data } = await api.post('/courts/submit', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSuccess(true);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to submit court');
    } finally { setLoading(false); }
  }

  if (success) return (
    <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
      <div style={{ fontSize: '3rem', marginBottom: 16 }}>{isPrivate ? '🔒' : '🎉'}</div>
      <h2 style={{ fontWeight: 800, fontSize: '1.4rem', marginBottom: 8 }}>
        {isPrivate ? 'Private Court Added!' : 'Court Submitted!'}
      </h2>
      <p style={{ color: 'var(--color-text-secondary)', marginBottom: 24 }}>
        {isPrivate
          ? 'Your private court is now available in your courts list.'
          : 'Your court has been submitted for admin review. You\'ll be notified when it\'s approved.'}
      </p>
      <button className="btn btn-green" onClick={() => navigate('/courts')}>Back to Courts</button>
    </div>
  );

  return (
    <div className="content-with-nav">
      <div style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--color-border)', background: 'white', position: 'sticky', top: 0, zIndex: 5 }}>
        <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15,18 9,12 15,6" /></svg>
        </button>
        <h1 style={{ fontWeight: 800, fontSize: '1.1rem' }}>Add a Court</h1>
      </div>

      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <div className="alert alert-error">{error}</div>}

        {/* Photo upload */}
        <div>
          <label className="form-label" style={{ display: 'block', marginBottom: 8 }}>Court Photo</label>
          <input type="file" accept="image/*" id="photo-input" style={{ display: 'none' }} onChange={handlePhoto} capture="environment" />
          {photoPreview ? (
            <div style={{ position: 'relative' }}>
              <img src={photoPreview} alt="Court" style={{ width: '100%', height: 200, objectFit: 'cover', borderRadius: 'var(--radius)' }} />
              <button onClick={() => { setPhoto(null); setPhotoPreview(null); }}
                style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', fontSize: '1rem' }}>
                ×
              </button>
            </div>
          ) : (
            <label htmlFor="photo-input" style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              gap: 8, height: 150, border: '2px dashed var(--color-border)', borderRadius: 'var(--radius)',
              cursor: 'pointer', background: 'var(--color-bg)', color: 'var(--color-text-secondary)',
              fontSize: '0.9rem', fontWeight: 600,
            }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21,15 16,10 5,21" />
              </svg>
              Tap to add photo
            </label>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">Court Name *</label>
          <input className="form-input" type="text" placeholder="e.g. Community Center Courts" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">Address</label>
          <input className="form-input" type="text" placeholder="Street address, City, VA" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>

        {/* GPS */}
        <div>
          <label className="form-label" style={{ display: 'block', marginBottom: 8 }}>GPS Location</label>
          <button className="btn btn-outline btn-block" onClick={getGPS} disabled={gpsLoading} style={{ marginBottom: 10 }}>
            {gpsLoading ? 'Getting location...' : '📍 Use My Location'}
          </button>
          {lat && lng ? (
            <>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-green)', fontWeight: 600, marginBottom: 8 }}>
                ✓ Location captured: {lat}, {lng}
              </div>
              <CourtMap
                courts={[{ id: 'new', lat: parseFloat(lat), lng: parseFloat(lng), name: name || 'New Court' }]}
                selectedIds={['new']}
                center={[parseFloat(lat), parseFloat(lng)]}
                height={180}
                zoom={15}
              />
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Latitude</label>
                <input className="form-input" type="number" step="0.000001" placeholder="39.0068"
                  value={lat} onChange={(e) => setLat(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Longitude</label>
                <input className="form-input" type="number" step="0.000001" placeholder="-77.3986"
                  value={lng} onChange={(e) => setLng(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">Notes</label>
          <textarea className="form-input" rows={3} placeholder="Any additional details about this court..."
            value={notes} onChange={(e) => setNotes(e.target.value)} style={{ resize: 'vertical' }} />
        </div>

        {/* Private toggle */}
        <label style={{
          display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer',
          padding: '12px 14px', borderRadius: 'var(--radius-sm)',
          background: isPrivate ? '#fff7ed' : 'white',
          border: `2px solid ${isPrivate ? '#f59e0b' : 'var(--color-border)'}`,
        }}>
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)}
            style={{ width: 18, height: 18, accentColor: 'var(--color-warning)', marginTop: 1 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>🔒 Private Court</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: 2 }}>
              Only visible to you. No admin approval needed.
            </div>
          </div>
        </label>

        {!isPrivate && (
          <div className="alert alert-warning" style={{ fontSize: '0.85rem' }}>
            Public court submissions require admin approval before they appear in the main list.
          </div>
        )}

        <button className="btn btn-green btn-block" style={{ padding: '14px' }} onClick={submit} disabled={loading || !name || (!lat && !isPrivate)}>
          {loading ? 'Submitting...' : isPrivate ? 'Add Private Court' : 'Submit for Review'}
        </button>
      </div>
    </div>
  );
}
