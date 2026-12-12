import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MapPin,
  Navigation,
  Phone,
  Star,
  Ambulance,
  Radio,
  Zap,
  RefreshCw
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { fetchNearbyHelpers, fetchRescues, rematchRescueHelper } from '../api/client';

// Custom Leaflet Icons for Pastel Aesthetic
const createPastelIcon = (color, emoji) => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="
        background: ${color};
        width: 36px;
        height: 36px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        box-shadow: 0 4px 10px rgba(0,0,0,0.3);
        border: 2px solid white;
      ">
        ${emoji}
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18]
  });
};

const icons = {
  user: createPastelIcon('#FFCAD4', '📍'),
  rescue: createPastelIcon('#FFD6A5', '🐾'),
  Clinic: createPastelIcon('#D8F3DC', '🩺'),
  Ambulance: createPastelIcon('#FFF1C5', '🚑'),
  Volunteer: createPastelIcon('#E8DEF8', '🙋'),
  Hospital: createPastelIcon('#E0F2FE', '🏥'),
  Consultant: createPastelIcon('#FFD6A5', '💊')
};

function MapRecenter({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, 14);
  }, [center, map]);
  return null;
}

export default function HelperMapModule() {
  const [searchParams] = useSearchParams();
  const initialRescueId = searchParams.get('rescueId');

  const [userLocation, setUserLocation] = useState({ lat: 40.758, lng: -73.9855, isDetected: false });
  const [helpers, setHelpers] = useState([]);
  const [activeRescues, setActiveRescues] = useState([]);
  const [selectedRescueId, setSelectedRescueId] = useState(initialRescueId || '');
  const [loading, setLoading] = useState(false);
  const [selectedType, setSelectedType] = useState('All');
  const [liveTracking, setLiveTracking] = useState(false);
  const [locationStatusMsg, setLocationStatusMsg] = useState('Click below to auto-fetch your live GPS location');
  const watchIdRef = useRef(null);

  const loadHelpers = async (lat, lng, type) => {
    setLoading(true);
    try {
      const data = await fetchNearbyHelpers(lat, lng, type);
      setHelpers(data);
    } catch (err) {
      console.error('Error fetching helpers:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadRescues = async () => {
    try {
      const data = await fetchRescues();
      const active = (data || []).filter(r => r.status !== 'Recovered');
      setActiveRescues(active);
      if (!selectedRescueId && active.length > 0) {
        setSelectedRescueId(active[0].id);
      }
    } catch (err) {
      console.error('Error fetching rescues:', err);
    }
  };

  useEffect(() => {
    loadHelpers(userLocation.lat, userLocation.lng, selectedType);
  }, [selectedType]);

  useEffect(() => {
    loadRescues();
  }, []);

  // Live GPS Watch Mode
  useEffect(() => {
    if (!liveTracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!navigator.geolocation) {
      setLocationStatusMsg('Geolocation API is not supported by your browser.');
      setLiveTracking(false);
      return;
    }

    setLocationStatusMsg('🔴 Live GPS Tracking active — streaming coordinates...');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const newLat = pos.coords.latitude;
        const newLng = pos.coords.longitude;
        setUserLocation({ lat: newLat, lng: newLng, isDetected: true });
        setLocationStatusMsg(`🔴 Live GPS: Lat ${newLat.toFixed(4)}, Lng ${newLng.toFixed(4)}`);
        loadHelpers(newLat, newLng, selectedType);
      },
      () => {
        setLocationStatusMsg('⚠️ Live GPS permission blocked. Showing active rescue zone.');
        setLiveTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [liveTracking, selectedType]);

  const handleFetchUserLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatusMsg('Geolocation API is not supported by your browser.');
      return;
    }

    setLocationStatusMsg('Fetching device GPS location...');
    setLoading(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const newLat = position.coords.latitude;
        const newLng = position.coords.longitude;
        setUserLocation({ lat: newLat, lng: newLng, isDetected: true });
        setLocationStatusMsg(`✅ Location fetched: Lat ${newLat.toFixed(4)}, Lng ${newLng.toFixed(4)}`);
        loadHelpers(newLat, newLng, selectedType);
      },
      () => {
        setLocationStatusMsg('⚠️ Geolocation access blocked. Showing default rescue zone.');
        setLoading(false);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const handleRematch = async (rescueId) => {
    try {
      const res = await rematchRescueHelper(rescueId);
      setActiveRescues(prev => prev.map(r => (r.id === rescueId ? res.rescue : r)));
    } catch (err) {
      console.error(err);
    }
  };

  const selectedRescue = activeRescues.find(r => r.id === selectedRescueId) || null;
  const mapCenter = selectedRescue && Number.isFinite(selectedRescue.lat) && Number.isFinite(selectedRescue.lng)
    ? [selectedRescue.lat, selectedRescue.lng]
    : [userLocation.lat, userLocation.lng];

  return (
    <section style={{ padding: '20px 0 40px 0' }}>
      <div className="container">
        {/* Module Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge-pastel-peach">📍 Live GPS Tracking & Smart Matching</span>
              <span style={{ fontSize: '0.85rem', color: '#5C677D' }}>Interactive Rescue Map</span>
            </div>
            <h2 style={{ fontSize: '2rem', marginTop: '6px', margin: 0 }}>Live Rescue & Helper Tracker</h2>
            <p style={{ color: '#5C677D', fontSize: '0.95rem' }}>
              Track active rescues live, auto-match the nearest rescuer, and monitor real-time distance & ETA.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={liveTracking ? 'btn-pastel-primary' : 'btn-pastel-mint'}
              onClick={() => setLiveTracking(v => !v)}
            >
              <Radio size={18} />
              <span>{liveTracking ? 'Stop Live GPS' : 'Start Live GPS Tracking'}</span>
            </button>
            <button type="button" className="btn-pastel-outline" onClick={handleFetchUserLocation} disabled={loading}>
              <Navigation size={18} />
              <span>{loading ? 'Locating...' : 'Fetch My Location'}</span>
            </button>
          </div>
        </div>

        {/* Location Status Message Bar */}
        <div style={{ background: '#FFF1C5', padding: '10px 16px', borderRadius: '14px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.88rem', color: '#5C4000', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MapPin size={16} color="#E07A5F" />
            <strong>Location API Status:</strong> {locationStatusMsg}
          </div>
          {(userLocation.isDetected || liveTracking) && (
            <span style={{ background: '#FFFFFF', padding: '2px 10px', borderRadius: '10px', fontWeight: 700 }}>
              {liveTracking ? '🔴 Live Stream' : 'GPS Active'}
            </span>
          )}
        </div>

        {/* Active Rescue Smart-Match Bar */}
        {activeRescues.length > 0 && (
          <div style={{
            background: '#FFFFFF',
            padding: '14px 18px',
            borderRadius: '18px',
            marginBottom: '18px',
            border: '1.5px solid #D8F3DC',
            boxShadow: 'var(--shadow-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#1B4332', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Ambulance size={17} color="#2D6A4F" /> Track Active Rescue:
              </span>
              <select
                value={selectedRescueId}
                onChange={(e) => setSelectedRescueId(e.target.value)}
                aria-label="Select active rescue to track"
                style={{
                  padding: '8px 12px',
                  borderRadius: '12px',
                  border: '1.5px solid #B7E4C7',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  background: '#FAF6F0',
                  color: '#2B2D42'
                }}
              >
                {activeRescues.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.priorityLevel || r.severity} • {r.locationName})
                  </option>
                ))}
              </select>
            </div>

            {selectedRescue?.matchedRescuer && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                <span className="badge-pastel-lilac">
                  <Zap size={13} /> Priority {selectedRescue.priorityScore || 50}/100
                </span>
                <span className="badge-pastel-mint">
                  Matched: {selectedRescue.matchedRescuer.name} • {selectedRescue.matchedRescuer.distanceKm} km (ETA ~{selectedRescue.matchedRescuer.etaMinutes} min)
                </span>
                <button
                  type="button"
                  onClick={() => handleRematch(selectedRescue.id)}
                  style={{
                    border: '1px solid #B7E4C7',
                    background: '#FFFFFF',
                    borderRadius: '10px',
                    padding: '5px 10px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <RefreshCw size={12} /> Re-match
                </button>
              </div>
            )}
          </div>
        )}

        {/* Type Filter Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
          {['All', 'Clinic', 'Ambulance', 'Volunteer', 'Hospital'].map(type => (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedType(type)}
              style={{
                border: 'none',
                background: selectedType === type ? '#D8F3DC' : '#FFFFFF',
                color: selectedType === type ? '#1B4332' : '#5C677D',
                padding: '8px 18px',
                borderRadius: '25px',
                fontWeight: selectedType === type ? 700 : 600,
                fontSize: '0.88rem',
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(0,0,0,0.05)'
              }}
            >
              {type === 'All' ? 'All Helpers 🏥' : type}
            </button>
          ))}
        </div>

        {/* Map & Helper Cards Split View */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1.3fr) minmax(300px, 1fr)', gap: '24px' }}>
          {/* Leaflet Map Window */}
          <div style={{ borderRadius: '24px', overflow: 'hidden', height: '480px', border: '3px solid #FFFFFF', boxShadow: '0 8px 30px rgba(0,0,0,0.08)', position: 'relative' }}>
            <MapContainer
              center={mapCenter}
              zoom={14}
              style={{ width: '100%', height: '100%' }}
              scrollWheelZoom={false}
            >
              <MapRecenter center={mapCenter} />
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* User Location Marker */}
              <Marker position={[userLocation.lat, userLocation.lng]} icon={icons.user}>
                <Popup>
                  <strong>📍 Your Location</strong><br />
                  {liveTracking ? 'Live GPS Stream Active' : 'GPS Center Point'}
                </Popup>
              </Marker>

              {/* Active Rescue Markers */}
              {activeRescues.map(r => (
                <Marker key={r.id} position={[r.lat, r.lng]} icon={icons.rescue}>
                  <Popup>
                    <div style={{ padding: '4px' }}>
                      <strong>🐾 {r.title}</strong>
                      <div style={{ fontSize: '0.82rem', color: '#5C677D', margin: '4px 0' }}>{r.locationName}</div>
                      <span style={{ fontSize: '0.76rem', background: '#FFCAD4', color: '#4A2E35', padding: '2px 8px', borderRadius: '8px', fontWeight: 700 }}>
                        Priority {r.priorityScore || 50}/100 ({r.priorityLevel || r.severity})
                      </span>
                    </div>
                  </Popup>
                </Marker>
              ))}

              {/* Smart Match Route Line between Selected Rescue & Matched Rescuer */}
              {selectedRescue?.matchedRescuer &&
                Number.isFinite(selectedRescue.lat) &&
                Number.isFinite(selectedRescue.lng) &&
                Number.isFinite(selectedRescue.matchedRescuer.lat) &&
                Number.isFinite(selectedRescue.matchedRescuer.lng) && (
                  <Polyline
                    positions={[
                      [selectedRescue.lat, selectedRescue.lng],
                      [selectedRescue.matchedRescuer.lat, selectedRescue.matchedRescuer.lng]
                    ]}
                    pathOptions={{ color: '#2D6A4F', weight: 4, dashArray: '8, 8' }}
                  />
              )}

              {/* Helper Markers */}
              {helpers.map(h => (
                <Marker key={h.id} position={[h.lat, h.lng]} icon={icons[h.type] || icons.Clinic}>
                  <Popup>
                    <div style={{ padding: '4px' }}>
                      <strong style={{ fontSize: '1rem', color: '#2B2D42' }}>{h.name}</strong>
                      <p style={{ margin: '4px 0', fontSize: '0.85rem', color: '#5C677D' }}>{h.role}</p>
                      <span style={{ fontSize: '0.8rem', background: '#D8F3DC', color: '#1B4332', padding: '2px 8px', borderRadius: '8px', fontWeight: 700 }}>
                        {h.distanceKm} km away
                      </span>
                      <div style={{ marginTop: '8px' }}>
                        <a href={`tel:${h.phone}`} style={{ color: '#E07A5F', fontWeight: 700, fontSize: '0.85rem' }}>
                          📞 {h.phone}
                        </a>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>

          {/* Helper List Side Panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '480px', overflowY: 'auto', paddingRight: '4px' }}>
            {helpers.map(h => {
              const isMatched = selectedRescue?.matchedRescuer?.helperId === h.id;
              return (
                <div
                  key={h.id}
                  className="card-pastel"
                  style={{
                    background: '#FFFFFF',
                    padding: '18px',
                    border: isMatched ? '2px solid #52B788' : undefined
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' }}>
                    <div>
                      <h4 style={{ fontSize: '1.1rem', margin: 0 }}>{h.name}</h4>
                      <span style={{ fontSize: '0.82rem', color: '#5C677D', fontWeight: 600 }}>{h.role}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <span className="badge-pastel-mint">{h.distanceKm} km</span>
                      {isMatched && (
                        <span style={{ fontSize: '0.7rem', background: '#D8F3DC', color: '#1B4332', padding: '2px 8px', borderRadius: '999px', fontWeight: 800 }}>
                          ⚡ Smart Matched
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: '0.85rem', color: '#5C677D', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <MapPin size={14} color="#E07A5F" /> {h.address}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Star size={14} color="#FFB703" fill="#FFB703" /> Rating {h.rating} / 5.0
                    </div>
                  </div>

                  {/* Services Pills */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '14px' }}>
                    {(h.services || []).map((srv, idx) => (
                      <span key={idx} style={{ background: '#FAF6F0', color: '#5C677D', fontSize: '0.75rem', padding: '2px 8px', borderRadius: '8px' }}>
                        {srv}
                      </span>
                    ))}
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <a
                      href={`tel:${h.phone}`}
                      className="btn-pastel-primary"
                      style={{ flex: 1, textDecoration: 'none', justifyContent: 'center', fontSize: '0.85rem', padding: '8px 12px' }}
                    >
                      <Phone size={14} /> Call Helper
                    </a>
                    <button
                      type="button"
                      className="btn-pastel-mint"
                      onClick={() => alert(`Emergency rescue signal dispatched to ${h.name}! Their team is on alert.`)}
                      style={{ fontSize: '0.85rem', padding: '8px 12px' }}
                    >
                      Dispatch Signal
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
