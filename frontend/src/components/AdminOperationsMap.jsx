import React, { useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import L from 'leaflet';

const INDIA_CENTER = [22.5937, 78.9629];

const makePin = (bg, border, emoji) =>
  L.divIcon({
    className: 'admin-map-pin',
    html: `<div style="background:${bg};border:2px solid ${border};width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 3px 8px rgba(0,0,0,0.25);">${emoji}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16]
  });

const rescuePin = makePin('#FFE4E6', '#E11D48', '🐾');
const resolvedPin = makePin('#D8F3DC', '#2D6A4F', '✅');
const helperPins = {
  Hospital: makePin('#DBEAFE', '#1D4ED8', '🏥'),
  Clinic: makePin('#D8F3DC', '#2D6A4F', '🩺'),
  Ambulance: makePin('#FFF1C5', '#D97706', '🚑'),
  NGO: makePin('#FCE7F3', '#BE185D', '🤝'),
  Rescue: makePin('#FFE4E6', '#E11D48', '🚨'),
  Volunteer: makePin('#E8DEF8', '#7C3AED', '🙋')
};

export default function AdminOperationsMap({ rescues = [], helpers = [], dispatches = [] }) {
  const geoRescues = useMemo(
    () => rescues.filter(r => Number.isFinite(parseFloat(r.lat)) && Number.isFinite(parseFloat(r.lng))),
    [rescues]
  );

  const activeHelpers = useMemo(
    () => helpers.filter(h => h.isActive !== false && Number.isFinite(parseFloat(h.lat)) && Number.isFinite(parseFloat(h.lng))),
    [helpers]
  );

  const mapCenter = useMemo(() => {
    const latestActive = geoRescues.find(r => r.status !== 'Resolved') || geoRescues[0];
    if (latestActive) return [parseFloat(latestActive.lat), parseFloat(latestActive.lng)];
    return INDIA_CENTER;
  }, [geoRescues]);

  const mapZoom = geoRescues.length > 0 ? 6 : 5;

  return (
    <div style={{ marginBottom: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#2B2D42' }}>
          🗺️ Live India Rescue & Helper Operations Map
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.78rem', fontWeight: 700, color: '#5C677D' }}>
          <span>🐾 Rescues ({geoRescues.length})</span>
          <span>🏥 Active Helpers ({activeHelpers.length})</span>
          <span>📡 Dispatch Signals ({dispatches.length})</span>
        </div>
      </div>

      <div style={{ height: '340px', borderRadius: '18px', overflow: 'hidden', border: '2px solid #FFE5D9', boxShadow: 'var(--shadow-soft)' }}>
        <MapContainer center={mapCenter} zoom={mapZoom} style={{ width: '100%', height: '100%' }} scrollWheelZoom={true}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {geoRescues.map(r => (
            <Marker
              key={r.id}
              position={[parseFloat(r.lat), parseFloat(r.lng)]}
              icon={r.status === 'Resolved' ? resolvedPin : rescuePin}
            >
              <Popup>
                <div style={{ minWidth: '190px' }}>
                  <strong>🐾 {r.title}</strong>
                  <div style={{ fontSize: '0.8rem', color: '#5C677D', margin: '3px 0' }}>{r.locationName}</div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    Status: {r.status} • Priority: {r.priorityLevel || r.severity}
                  </div>
                  {r.assignedHelper && (
                    <div style={{ fontSize: '0.78rem', color: '#1B4332', marginTop: '4px' }}>
                      Assigned: {r.assignedHelper.name}
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}

          {geoRescues.map(r => {
            const target = r.assignedHelper || r.matchedRescuer;
            if (!target || !Number.isFinite(parseFloat(target.lat)) || !Number.isFinite(parseFloat(target.lng))) return null;
            return (
              <Polyline
                key={`line-${r.id}`}
                positions={[
                  [parseFloat(r.lat), parseFloat(r.lng)],
                  [parseFloat(target.lat), parseFloat(target.lng)]
                ]}
                pathOptions={{
                  color: r.assignedHelper ? '#1B4332' : '#E07A5F',
                  weight: 2.5,
                  dashArray: r.assignedHelper ? undefined : '6, 6'
                }}
              />
            );
          })}

          {activeHelpers.map(h => (
            <Marker
              key={h.id}
              position={[parseFloat(h.lat), parseFloat(h.lng)]}
              icon={helperPins[h.type] || helperPins.Clinic}
            >
              <Popup>
                <div style={{ minWidth: '190px' }}>
                  <strong>{h.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: '#5C677D' }}>{h.type} • {h.city || 'India'}</div>
                  <div style={{ fontSize: '0.78rem', marginTop: '3px' }}>{h.address}</div>
                  {h.phoneVerified && h.phone && (
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#E07A5F', marginTop: '3px' }}>
                      📞 {h.phone}
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
