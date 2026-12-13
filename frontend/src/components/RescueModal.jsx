import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  ShieldAlert,
  MapPin,
  Send,
  Navigation,
  Upload,
  CheckCircle,
  AlertCircle,
  Zap,
  Ambulance,
  Search
} from 'lucide-react';
import {
  submitRescueReport,
  predictRescuePriority,
  reverseGeocodeLocation,
  searchIndianLocations
} from '../api/client';

const INITIAL_FORM = {
  animalType: 'Dog',
  breed: '',
  title: '',
  description: '',
  locationName: '',
  addressDetails: { area: '', city: '', state: '', pincode: '' },
  lat: null,
  lng: null,
  locationConfirmed: false,
  locationAccuracy: null,
  severity: 'Medium',
  reporterName: '',
  reporterEmail: '',
  contactPhone: '',
  imageUrl: ''
};

export default function RescueModal({ isOpen, onClose, onReportSuccess }) {
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [gpsStatus, setGpsStatus] = useState('idle'); // idle | detecting | detected | error
  const [gpsMessage, setGpsMessage] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState([]);
  const [searchingLocation, setSearchingLocation] = useState(false);

  const [imagePreview, setImagePreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [successInfo, setSuccessInfo] = useState('');
  const [prediction, setPrediction] = useState(null);

  const detectGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Geolocation is not supported by your browser. Search your Indian city or locality below.');
      return;
    }

    setGpsStatus('detecting');
    setGpsMessage('Detecting your current GPS location...');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 0);

        setFormData(prev => ({
          ...prev,
          lat,
          lng,
          locationAccuracy: accuracy,
          locationConfirmed: true
        }));
        setGpsStatus('detected');
        setGpsMessage(`GPS detected (${lat.toFixed(5)}, ${lng.toFixed(5)} • ±${accuracy} m). Resolving address...`);

        try {
          const geo = await reverseGeocodeLocation(lat, lng);
          setFormData(prev => ({
            ...prev,
            lat,
            lng,
            locationAccuracy: accuracy,
            locationName: geo.readableAddress || prev.locationName,
            addressDetails: {
              area: geo.area || '',
              city: geo.city || '',
              state: geo.state || '',
              pincode: geo.pincode || ''
            },
            locationConfirmed: true
          }));
          setGpsMessage(`Detected: ${geo.readableAddress} (±${accuracy} m)`);
        } catch {
          setGpsMessage(`GPS coordinates ready (${lat.toFixed(5)}, ${lng.toFixed(5)}). Please add a nearby landmark.`);
        }
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === 1) {
          setGpsMessage('Location permission denied. Search your city/locality below to set exact rescue coordinates.');
        } else if (err.code === 3) {
          setGpsMessage('Location request timed out. Retry GPS or search your city/locality below.');
        } else {
          setGpsMessage('GPS unavailable. Search your Indian city, area, or PIN code below.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  // Automatically fetch user's current location when RescueModal opens
  useEffect(() => {
    if (isOpen) {
      detectGps();
    } else {
      setManualResults([]);
      setFormError('');
    }
  }, [isOpen, detectGps]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(async () => {
      try {
        const res = await predictRescuePriority({
          title: formData.title,
          description: formData.description,
          animalType: formData.animalType,
          severity: formData.severity,
          lat: formData.lat,
          lng: formData.lng
        });
        setPrediction(res);
      } catch {
        // Ignore transient prediction errors
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [isOpen, formData.title, formData.description, formData.animalType, formData.severity, formData.lat, formData.lng]);

  if (!isOpen) return null;

  const handleManualSearch = async () => {
    if (!manualQuery.trim() || manualQuery.trim().length < 2) return;
    setSearchingLocation(true);
    try {
      const data = await searchIndianLocations(manualQuery.trim());
      setManualResults(data.results || []);
    } catch {
      setManualResults([]);
    } finally {
      setSearchingLocation(false);
    }
  };

  const handlePickManualResult = (item) => {
    setFormData(prev => ({
      ...prev,
      lat: item.lat,
      lng: item.lng,
      locationName: item.shortLabel || item.displayName,
      addressDetails: {
        area: item.area || '',
        city: item.city || '',
        state: item.state || '',
        pincode: item.pincode || ''
      },
      locationAccuracy: null,
      locationConfirmed: true
    }));
    setGpsStatus('detected');
    setGpsMessage(`Location set: ${item.shortLabel || item.displayName}`);
    setManualResults([]);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setFormError('Image file is too large. Please select a photo under 5MB.');
        return;
      }
      setFormError('');
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
        setFormData(prev => ({ ...prev, imageUrl: reader.result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSuccessInfo('');

    if (!formData.title.trim() || !formData.locationName.trim() || !formData.description.trim()) {
      setFormError('Please fill in the title, location address/landmark, and injury description.');
      return;
    }

    if (!Number.isFinite(parseFloat(formData.lat)) || !Number.isFinite(parseFloat(formData.lng))) {
      setFormError('GPS coordinates are missing. Click "Auto-Detect GPS" or search your Indian location below before submitting.');
      return;
    }

    if (!formData.locationConfirmed) {
      setFormError('Please confirm the detected rescue location checkbox before submitting.');
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        ...formData,
        imageUrl: formData.imageUrl || 'https://images.unsplash.com/photo-1548767797-d8c844163c4c?auto=format&fit=crop&w=600&q=80'
      };

      const result = await submitRescueReport(payload);
      onReportSuccess(result.rescue);

      setSuccessInfo(`🌸 Report #${result.rescue.id} saved with GPS (${formData.lat.toFixed(4)}, ${formData.lng.toFixed(4)}) and sent to Admin Command Center!`);
      setTimeout(() => {
        setSuccessInfo('');
        setFormData(INITIAL_FORM);
        setImagePreview('');
        onClose();
      }, 2500);
    } catch (err) {
      setFormError('Error submitting report: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#FFCAD4', padding: '10px', borderRadius: '14px' }}>
              <ShieldAlert size={22} color="#7A3B2E" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.4rem', margin: 0 }}>Report Injured Animal</h3>
              <p style={{ fontSize: '0.85rem', color: '#5C677D', margin: 0 }}>
                Real-time GPS emergency stray rescue dispatch
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{ border: 'none', background: '#FAF6F0', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} color="#5C677D" />
          </button>
        </div>

        {/* Error Alert */}
        {formError && (
          <div style={{ background: '#FFE5D9', border: '1px solid #FFCAD4', color: '#7A3B2E', padding: '10px 14px', borderRadius: '14px', marginBottom: '14px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} color="#E07A5F" />
            <span>{formError}</span>
          </div>
        )}

        {/* Success Alert */}
        {successInfo ? (
          <div style={{ background: '#D8F3DC', color: '#1B4332', padding: '24px', borderRadius: '20px', textAlign: 'center', margin: '20px 0' }}>
            <CheckCircle size={48} color="#52B788" style={{ margin: '0 auto 12px auto' }} />
            <h4 style={{ fontSize: '1.25rem', marginBottom: '6px' }}>Rescue Report Logged!</h4>
            <p style={{ fontSize: '0.92rem', margin: 0 }}>{successInfo}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Animal Type *</label>
                <select
                  value={formData.animalType}
                  onChange={e => setFormData({ ...formData, animalType: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '12px', border: '1px solid #CCC' }}
                >
                  <option value="Dog">Dog 🐶</option>
                  <option value="Cat">Cat 🐱</option>
                  <option value="Bird">Bird 🐦</option>
                  <option value="Cow">Cow / Cattle 🐮</option>
                  <option value="Rabbit">Rabbit 🐰</option>
                  <option value="Other">Other Animal</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Injury Severity *</label>
                <select
                  value={formData.severity}
                  onChange={e => setFormData({ ...formData, severity: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '12px', border: '1px solid #CCC' }}
                >
                  <option value="Critical">🚨 Critical (Life-threatening)</option>
                  <option value="High">🚨 High (Bleeding / Fracture)</option>
                  <option value="Medium">⚠️ Moderate (Limping / Weak)</option>
                  <option value="Low">💚 Low (Minor scratch / Sick)</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Report Title / Summary *</label>
              <input
                type="text"
                required
                placeholder="e.g. Injured stray dog near metro gate"
                value={formData.title}
                onChange={e => setFormData({ ...formData, title: e.target.value })}
                style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid #CCC' }}
              />
            </div>

            {/* GPS Detection & Confirmation Box */}
            <div style={{ background: '#F8FAFC', border: '1.5px solid #BFDBFE', borderRadius: '16px', padding: '12px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 800, color: '#1E3A8A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <MapPin size={15} color="#2563EB" /> Rescue GPS Location *
                </label>
                <button
                  type="button"
                  onClick={detectGps}
                  style={{ border: 'none', background: '#DBEAFE', color: '#1E40AF', fontWeight: 700, fontSize: '0.78rem', padding: '5px 10px', borderRadius: '999px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Navigation size={12} /> {gpsStatus === 'detecting' ? 'Detecting...' : 'Re-detect GPS'}
                </button>
              </div>

              {gpsMessage && (
                <div style={{ fontSize: '0.78rem', color: gpsStatus === 'error' ? '#9F1239' : '#1E40AF', marginBottom: '8px', fontWeight: 600 }}>
                  {gpsMessage}
                </div>
              )}

              <input
                type="text"
                required
                placeholder="Detected address or enter exact Indian landmark & city..."
                value={formData.locationName}
                onChange={e => setFormData({ ...formData, locationName: e.target.value })}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', marginBottom: '8px', fontSize: '0.88rem' }}
              />

              {/* Manual location lookup if GPS failed or user wants to adjust */}
              <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
                <input
                  type="text"
                  value={manualQuery}
                  onChange={e => setManualQuery(e.target.value)}
                  placeholder="Search Indian area / city / PIN code to set coordinates..."
                  style={{ flex: 1, padding: '7px 10px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }}
                />
                <button
                  type="button"
                  onClick={handleManualSearch}
                  disabled={searchingLocation}
                  style={{ border: 'none', background: '#E2E8F0', borderRadius: '10px', padding: '7px 12px', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Search size={13} /> {searchingLocation ? '...' : 'Lookup'}
                </button>
              </div>

              {manualResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                  {manualResults.map(item => (
                    <button
                      key={item.placeId}
                      type="button"
                      onClick={() => handlePickManualResult(item)}
                      style={{ textAlign: 'left', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '6px 10px', fontSize: '0.78rem', cursor: 'pointer' }}
                    >
                      📍 {item.displayName}
                    </button>
                  ))}
                </div>
              )}

              {Number.isFinite(parseFloat(formData.lat)) && Number.isFinite(parseFloat(formData.lng)) && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 700, color: '#1B4332', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formData.locationConfirmed}
                    onChange={e => setFormData(prev => ({ ...prev, locationConfirmed: e.target.checked }))}
                  />
                  Confirm rescue location ({formData.lat.toFixed(5)}, {formData.lng.toFixed(5)})
                </label>
              )}
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Complete Description of Injury & Symptoms *</label>
              <textarea
                rows={2}
                required
                placeholder="Describe condition, behavior, surroundings..."
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid #CCC' }}
              />
            </div>

            {/* Photo Upload */}
            <div>
              <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Upload Animal Photo / Evidence</label>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{
                  background: '#FAF6F0',
                  border: '1px dashed #FFCAD4',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: '#E07A5F'
                }}>
                  <Upload size={16} /> Choose Photo File
                  <input type="file" accept="image/*" onChange={handleFileUpload} style={{ display: 'none' }} />
                </label>
                <span style={{ fontSize: '0.8rem', color: '#8D99AE' }}>or paste image URL</span>
              </div>

              <input
                type="url"
                placeholder="https://images.unsplash.com/..."
                value={formData.imageUrl.startsWith('data:') ? '' : formData.imageUrl}
                onChange={e => {
                  setFormData({ ...formData, imageUrl: e.target.value });
                  setImagePreview(e.target.value);
                }}
                style={{ width: '100%', padding: '8px 14px', borderRadius: '12px', border: '1px solid #CCC', fontSize: '0.85rem' }}
              />

              {imagePreview && (
                <div style={{ marginTop: '8px', position: 'relative', width: '110px', height: '75px', borderRadius: '10px', overflow: 'hidden', border: '2px solid #52B788' }}>
                  <img src={imagePreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Reporter Name</label>
                <input
                  type="text"
                  placeholder="Your name"
                  value={formData.reporterName}
                  onChange={e => setFormData({ ...formData, reporterName: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid #CCC' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Reporter Contact Phone</label>
                <input
                  type="tel"
                  placeholder="+91 98XXXXXXXX"
                  value={formData.contactPhone}
                  onChange={e => setFormData({ ...formData, contactPhone: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid #CCC' }}
                />
              </div>
            </div>

            {/* Live Emergency Priority Prediction & Suggested Nearest Helpers */}
            {prediction && (
              <div style={{
                background: prediction.priorityLevel === 'Critical' ? '#FFF0F3' : '#FAF6F0',
                border: `1.5px solid ${prediction.priorityLevel === 'Critical' ? '#FFCAD4' : '#FFE5D9'}`,
                borderRadius: '16px',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '0.84rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800, color: '#2B2D42' }}>
                    <Zap size={15} color="#E07A5F" />
                    Emergency Priority Prediction:
                  </span>
                  <span style={{
                    padding: '3px 10px',
                    borderRadius: '999px',
                    fontWeight: 800,
                    background: prediction.priorityLevel === 'Critical' ? '#FFCAD4' : prediction.priorityLevel === 'High' ? '#FFF1C5' : '#D8F3DC',
                    color: '#2B2D42'
                  }}>
                    {prediction.priorityLevel} ({prediction.priorityScore}/100)
                  </span>
                </div>

                {prediction.suggestedHelpers?.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1B4332', fontWeight: 800 }}>
                      <Ambulance size={15} color="#52B788" />
                      <span>Suggested Nearest Helpers (Pending Admin/Helper Confirmation):</span>
                    </div>
                    {prediction.suggestedHelpers.slice(0, 2).map(sh => (
                      <div key={sh.helperId} style={{ fontSize: '0.78rem', color: '#2B2D42', background: '#FFFFFF', padding: '5px 8px', borderRadius: '8px', border: '1px solid #D8F3DC' }}>
                        <strong>{sh.name}</strong> • {sh.distanceKm} km away • {sh.suitabilityReason}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button type="button" onClick={onClose} className="btn-pastel-outline" style={{ flex: 1, justifyContent: 'center' }}>
                Cancel
              </button>
              <button type="submit" className="btn-pastel-primary" disabled={submitting} style={{ flex: 2, justifyContent: 'center' }}>
                <Send size={18} />
                <span>{submitting ? 'Saving & Notifying...' : 'Submit Rescue Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
