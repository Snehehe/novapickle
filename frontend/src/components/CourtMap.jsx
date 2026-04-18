import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';

// Fix default icon
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const pickleballIcon = L.divIcon({
  className: '',
  html: `<div style="
    width: 32px; height: 32px;
    background: #4CAF50;
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
    border: 3px solid white;
    box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    display: flex; align-items: center; justify-content: center;
  ">
    <div style="transform: rotate(45deg); font-size: 14px;">🏓</div>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const selectedIcon = L.divIcon({
  className: '',
  html: `<div style="
    width: 36px; height: 36px;
    background: #F5E642;
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
    border: 3px solid #4CAF50;
    box-shadow: 0 2px 8px rgba(0,0,0,0.4);
    display: flex; align-items: center; justify-content: center;
  ">
    <div style="transform: rotate(45deg); font-size: 16px;">🏓</div>
  </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
  popupAnchor: [0, -36],
});

function toCoord(v) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeCourts(courts) {
  return (courts || [])
    .map((c) => {
      const lat = toCoord(c.lat);
      const lng = toCoord(c.lng);
      if (lat == null || lng == null) return null;
      return { ...c, lat, lng };
    })
    .filter(Boolean);
}

function FitBounds({ courts }) {
  const map = useMap();
  useEffect(() => {
    if (!courts || courts.length === 0) return;
    const bounds = L.latLngBounds(courts.map((c) => [c.lat, c.lng]));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    }
    // Leaflet needs a size recalc if the container was hidden/resized when mounted
    setTimeout(() => map.invalidateSize(), 0);
  }, [courts, map]);
  return null;
}

export default function CourtMap({
  courts = [],
  selectedIds = [],
  onCourtClick,
  height = 300,
  center,
  zoom = 12,
  singleMarker = null,
}) {
  const normalized = normalizeCourts(courts);
  const normalizedCenter = Array.isArray(center)
    ? [toCoord(center[0]), toCoord(center[1])]
    : null;
  const defaultCenter =
    normalizedCenter && normalizedCenter.every((v) => v != null)
      ? normalizedCenter
      : [39.0200, -77.4500]; // Loudoun County center

  const normalizedSingle = singleMarker
    ? (() => {
        const lat = toCoord(singleMarker.lat);
        const lng = toCoord(singleMarker.lng);
        return lat != null && lng != null ? { ...singleMarker, lat, lng } : null;
      })()
    : null;

  return (
    <MapContainer
      center={defaultCenter}
      zoom={zoom}
      style={{ height, width: '100%', borderRadius: '12px' }}
      scrollWheelZoom={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {normalized.length > 0 && <FitBounds courts={normalized} />}

      {normalized.map((court) => (
        <Marker
          key={court.id}
          position={[court.lat, court.lng]}
          icon={selectedIds.includes(court.id) ? selectedIcon : pickleballIcon}
          eventHandlers={onCourtClick ? { click: () => onCourtClick(court) } : {}}
        >
          <Popup>
            <div style={{ minWidth: 140 }}>
              <strong>{court.name}</strong>
              {court.address && <div style={{ fontSize: '0.8rem', color: '#666', marginTop: 4 }}>{court.address}</div>}
              {court.num_courts && <div style={{ fontSize: '0.8rem', marginTop: 2 }}>{court.num_courts} court{court.num_courts !== 1 ? 's' : ''}</div>}
              {onCourtClick && (
                <button
                  onClick={() => onCourtClick(court)}
                  style={{
                    marginTop: 8, background: '#4CAF50', color: 'white',
                    border: 'none', borderRadius: 6, padding: '4px 12px',
                    cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
                  }}
                >
                  {selectedIds.includes(court.id) ? 'Selected ✓' : 'Select'}
                </button>
              )}
            </div>
          </Popup>
        </Marker>
      ))}

      {normalizedSingle && (
        <Marker position={[normalizedSingle.lat, normalizedSingle.lng]} icon={selectedIcon}>
          <Popup>{normalizedSingle.name || 'Location'}</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
