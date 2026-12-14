import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  MapPin,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Search,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Crosshair,
  CheckCircle2,
  Globe,
  Route,
  ArrowLeft,
  X
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  fetchNearbyFacilities,
  fetchDrivingRoute,
  fetchRescues,
  reverseGeocodeLocation,
  searchIndianLocations,
  dispatchHelperSignal,
  recordLiveTrackingPoint,
  updateRescueLocation
} from '../api/client';
import './HelperMapModule.css';

const INDIA_OVERVIEW_CENTER = [22.5937, 78.9629];
const INDIA_OVERVIEW_ZOOM = 5;

const createCategoryIcon = (bgColor, borderColor, emoji) =>
  L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="
        background: ${bgColor};
        width: 36px;
        height: 36px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 17px;
        box-shadow: 0 4px 10px rgba(0,0,0,0.28);
        border: 2.5px solid ${borderColor};
      ">
        ${emoji}
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18]
  });

const userBlueIcon = L.divIcon({
  className: 'custom-user-gps-marker',
  html: `<div class="user-gps-pulse" title="Your Current Location"></div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  popupAnchor: [0, -12]
});

const selectedFacilityIcon = L.divIcon({
  className: 'custom-selected-hospital-marker',
  html: `<div class="selected-hospital-pin" title="Selected Veterinary Facility">🏥</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
  popupAnchor: [0, -20]
});

const icons = {
  rescue: createCategoryIcon('#FFD6A5', '#E07A5F', '🐾'),
  Clinic: createCategoryIcon('#D8F3DC', '#2D6A4F', '🩺'),
  Ambulance: createCategoryIcon('#FFF1C5', '#D97706', '🚑'),
  Volunteer: createCategoryIcon('#E8DEF8', '#7C3AED', '🙋'),
  Hospital: createCategoryIcon('#DBEAFE', '#1D4ED8', '🏥'),
  NGO: createCategoryIcon('#FCE7F3', '#BE185D', '🤝'),
  Rescue: createCategoryIcon('#FFE4E6', '#E11D48', '🚨')
};

const RADIUS_OPTIONS = [
  { label: 'Within 2 km', value: '2' },
  { label: 'Within 5 km', value: '5' },
  { label: 'Within 10 km', value: '10' },
  { label: 'Within 25 km', value: '25' },
  { label: 'Within 50 km', value: '50' }
];

const CATEGORY_FILTERS = [
  { label: 'All Helpers', value: 'All', emoji: '🏥' },
  { label: 'Clinic', value: 'Clinic', emoji: '🩺' },
  { label: 'Ambulance', value: 'Ambulance', emoji: '🚑' },
  { label: 'Volunteer', value: 'Volunteer', emoji: '🙋' },
  { label: 'Hospital', value: 'Hospital', emoji: '🏥' },
  { label: 'NGO / Rescue', value: 'NGO', emoji: '🤝' }
];

function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function MapController({ targetCenter, targetZoom, recenterNonce, hasActiveRoute }) {
  const map = useMap();
  useEffect(() => {
    if (hasActiveRoute) return;
    if (targetCenter && Number.isFinite(targetCenter[0]) && Number.isFinite(targetCenter[1])) {
      map.flyTo(targetCenter, targetZoom, { duration: 0.7 });
    }
  }, [targetCenter, targetZoom, recenterNonce, hasActiveRoute, map]);
  return null;
}

function RouteBoundsFitter({ userLocation, selectedFacility, activeRoute }) {
  const map = useMap();
  useEffect(() => {
    if (!selectedFacility || !userLocation) return;
    const points = [
      [userLocation.lat, userLocation.lng],
      [selectedFacility.latitude ?? selectedFacility.lat, selectedFacility.longitude ?? selectedFacility.lng]
    ];
    if (activeRoute?.coordinates?.length > 1) {
      activeRoute.coordinates.forEach(pt => points.push(pt));
    }
    const bounds = L.latLngBounds(points);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15 });
    }
  }, [selectedFacility, activeRoute, userLocation, map]);
  return null;
}

function buildDirectionsUrl(userLoc, helper) {
  const destLat = helper.latitude ?? helper.lat;
  const destLng = helper.longitude ?? helper.lng;
  const dest = `${destLat},${destLng}`;
  if (userLoc && Number.isFinite(userLoc.lat) && Number.isFinite(userLoc.lng)) {
    return `https://www.google.com/maps/dir/?api=1&origin=${userLoc.lat},${userLoc.lng}&destination=${dest}&travelmode=driving`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${dest}`;
}

function getCategoryEmptyMessage(category, radiusKm) {
  if (category === 'Hospital') return 'No veterinary hospitals found nearby.';
  if (category === 'Clinic') return 'No veterinary clinics found nearby.';
  if (category === 'Ambulance') return 'No animal ambulances found nearby.';
  if (category === 'Volunteer') return 'No animal rescue volunteers found nearby.';
  if (category === 'NGO') return 'No animal rescue NGOs found nearby.';
  if (Number(radiusKm) >= 50) return 'No veterinary facilities found within 50 km of your current location.';
  return 'No veterinary hospitals or clinics found near your current location.';
}

export default function HelperMapModule() {
  const [searchParams] = useSearchParams();
  const initialRescueId = searchParams.get('rescueId');

  // Location & Geolocation State (never hardcoded to NY/Delhi/Mumbai)
  const [userLocation, setUserLocation] = useState(null); // { lat, lng, accuracy, source: 'gps' | 'manual' }
  const [geoState, setGeoState] = useState('detecting'); // detecting | granted | denied | unavailable | timeout | unsupported
  const [geoMessage, setGeoMessage] = useState('Detecting your location...');
  const [addressInfo, setAddressInfo] = useState(null); // { readableAddress, area, city, state, pincode }
  const [addressLoading, setAddressLoading] = useState(false);

  // Live Tracking State
  const [liveTracking, setLiveTracking] = useState(false);
  const watchIdRef = useRef(null);
  const lastGeocodeRef = useRef({ lat: null, lng: null, ts: 0 });
  const lastTrackSaveRef = useRef(0);

  // Map Focus State
  const [mapTarget, setMapTarget] = useState({ center: INDIA_OVERVIEW_CENTER, zoom: INDIA_OVERVIEW_ZOOM, nonce: 0 });

  // Manual City / Location Search State
  const [showManualSearch, setShowManualSearch] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [citySearchError, setCitySearchError] = useState('');

  // Helpers & Filters State (default 10 km radius)
  const [helpers, setHelpers] = useState([]);
  const [loadingHelpers, setLoadingHelpers] = useState(false);
  const [selectedType, setSelectedType] = useState('All');
  const [radiusKm, setRadiusKm] = useState('10');
  const [serviceError, setServiceError] = useState('');

  // Selected Hospital & OSRM Road Route State
  const [selectedFacility, setSelectedFacility] = useState(null);
  const [activeRoute, setActiveRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const routeRequestSeqRef = useRef(0);

  // Active Rescue & Dispatch State
  const [activeRescues, setActiveRescues] = useState([]);
  const [selectedRescueId, setSelectedRescueId] = useState(initialRescueId || '');
  const [dispatchingId, setDispatchingId] = useState(null);
  const [dispatchFeedback, setDispatchFeedback] = useState({}); // helperId -> { status, message, id }

  const resolveReadableAddress = useCallback(async (lat, lng, force = false) => {
    const prev = lastGeocodeRef.current;
    const now = Date.now();
    if (!force && prev.lat !== null && prev.lng !== null) {
      const movedMeters = getDistanceMeters(prev.lat, prev.lng, lat, lng);
      if (movedMeters < 120 && now - prev.ts < 60000) {
        return;
      }
    }

    lastGeocodeRef.current = { lat, lng, ts: now };
    setAddressLoading(true);
    try {
      const data = await reverseGeocodeLocation(lat, lng);
      setAddressInfo(data);
    } catch {
      setAddressInfo({
        lat,
        lng,
        readableAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        area: '',
        city: '',
        state: '',
        pincode: ''
      });
    } finally {
      setAddressLoading(false);
    }
  }, []);

  const loadHelpers = useCallback(
    async (loc, type, radius) => {
      if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) {
        setHelpers([]);
        return;
      }
      setLoadingHelpers(true);
      setServiceError('');
      try {
        const radiusMeters = Math.round(Number(radius) * 1000);
        const res = await fetchNearbyFacilities({
          lat: loc.lat,
          lng: loc.lng,
          radiusMeters,
          category: type
        });
        setHelpers(res.facilities || []);
        if (res.success === false || res.meta?.serviceAvailable === false) {
          setServiceError(res.message || res.meta?.warning || 'Nearby facility service is temporarily unavailable. Please try again.');
        }
      } catch (err) {
        console.error('Error fetching nearby facilities:', err);
        setHelpers([]);
        setServiceError(err.message || 'Nearby facility service is temporarily unavailable. Please try again.');
      } finally {
        setLoadingHelpers(false);
      }
    },
    []
  );

  const loadRescues = useCallback(async () => {
    try {
      const data = await fetchRescues();
      const active = (data || []).filter(r => r.status !== 'Resolved');
      setActiveRescues(active);
      if (!selectedRescueId && active.length > 0) {
        setSelectedRescueId(active[0].id);
      }
    } catch (err) {
      console.error('Error fetching rescues:', err);
    }
  }, [selectedRescueId]);

  const handleGeolocationError = useCallback((err) => {
    if (!err) {
      setGeoState('unavailable');
      setGeoMessage('Unable to detect device location. Please search your city or area manually.');
      setShowManualSearch(true);
      return;
    }
    if (err.code === 1) {
      setGeoState('denied');
      setGeoMessage('Location permission was denied. Please enable browser location access or enter your Indian city/PIN code below.');
      setShowManualSearch(true);
    } else if (err.code === 2) {
      setGeoState('unavailable');
      setGeoMessage('Location unavailable. Ensure your device GPS / Location Services are turned on, or search manually below.');
      setShowManualSearch(true);
    } else if (err.code === 3) {
      setGeoState('timeout');
      setGeoMessage('Location request timed out. You can retry GPS detection or search your location manually.');
      setShowManualSearch(true);
    } else {
      setGeoState('unavailable');
      setGeoMessage('Device location is unavailable. Please search your city or area manually.');
      setShowManualSearch(true);
    }
  }, []);

  const detectInitialLocation = useCallback(
    (recenter = true) => {
      if (!navigator.geolocation) {
        setGeoState('unsupported');
        setGeoMessage('Your browser does not support GPS geolocation. Please search your Indian city or PIN code manually.');
        setShowManualSearch(true);
        return;
      }

      setGeoState('detecting');
      setGeoMessage('Detecting your location...');

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude, accuracy } = position.coords;
          const nextLoc = {
            lat: latitude,
            lng: longitude,
            accuracy: Math.round(accuracy || 0),
            source: 'gps'
          };
          setUserLocation(nextLoc);
          setGeoState('granted');
          setGeoMessage(
            accuracy > 500
              ? 'Location detected with low accuracy (network/IP estimate). Move near a window or search manually if needed.'
              : 'Live device GPS location detected.'
          );
          if (recenter) {
            setMapTarget(prev => ({ center: [latitude, longitude], zoom: 13, nonce: prev.nonce + 1 }));
          }
          resolveReadableAddress(latitude, longitude, true);
        },
        (err) => {
          handleGeolocationError(err);
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0
        }
      );
    },
    [handleGeolocationError, resolveReadableAddress]
  );

  // Automatic permission & GPS fetch on page open
  useEffect(() => {
    detectInitialLocation(true);
    loadRescues();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Reload nearby facilities whenever existing userLocation coordinates, category filter, or radius changes
  useEffect(() => {
    loadHelpers(userLocation, selectedType, radiusKm);
  }, [userLocation, selectedType, radiusKm, loadHelpers]);

  // Transparent Live Tracking via navigator.geolocation.watchPosition()
  useEffect(() => {
    if (!liveTracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!navigator.geolocation) {
      setGeoState('unsupported');
      setGeoMessage('Geolocation is not supported by your browser.');
      setLiveTracking(false);
      return;
    }

    setGeoMessage('Live GPS tracking active — updating your position as you move...');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const nextLoc = {
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy || 0),
          source: 'gps'
        };
        setUserLocation(nextLoc);
        setGeoState('granted');
        setGeoMessage(
          accuracy > 500
            ? 'Live tracking active (coarse accuracy — move outdoors for stronger GPS signal).'
            : 'Live GPS tracking active.'
        );
        setMapTarget(prev => ({ center: [latitude, longitude], zoom: Math.max(prev.zoom, 13), nonce: prev.nonce + 1 }));
        resolveReadableAddress(latitude, longitude, false);

        // Log live tracking checkpoint at most every 20s
        const now = Date.now();
        if (now - lastTrackSaveRef.current > 20000) {
          lastTrackSaveRef.current = now;
          recordLiveTrackingPoint({
            lat: latitude,
            lng: longitude,
            accuracy: Math.round(accuracy || 0),
            address: addressInfo?.readableAddress || '',
            rescueId: selectedRescueId || ''
          }).catch(() => {});

          if (selectedRescueId) {
            updateRescueLocation(selectedRescueId, {
              lat: latitude,
              lng: longitude,
              accuracy: Math.round(accuracy || 0),
              locationName: addressInfo?.readableAddress || undefined
            }).catch(() => {});
          }
        }
      },
      (err) => {
        handleGeolocationError(err);
        setLiveTracking(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 12000
      }
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [liveTracking, handleGeolocationError, resolveReadableAddress, addressInfo?.readableAddress, selectedRescueId]);

  const handleRecenterToMyLocation = () => {
    if (userLocation && userLocation.source === 'gps') {
      setMapTarget(prev => ({ center: [userLocation.lat, userLocation.lng], zoom: 14, nonce: prev.nonce + 1 }));
    } else {
      detectInitialLocation(true);
    }
  };

  const requestRouteForFacility = useCallback(
    async (facility, originLoc) => {
      const origin = originLoc || userLocation;
      if (!origin || !facility) return;

      const destLat = facility.latitude ?? facility.lat;
      const destLng = facility.longitude ?? facility.lng;
      const reqSeq = ++routeRequestSeqRef.current;

      setSelectedFacility(facility);
      setActiveRoute(null);
      setRouteError('');
      setRouteLoading(true);

      try {
        const routeData = await fetchDrivingRoute({
          originLat: origin.lat,
          originLng: origin.lng,
          destLat,
          destLng
        });
        if (routeRequestSeqRef.current !== reqSeq) return;
        setActiveRoute(routeData);
      } catch (err) {
        if (routeRequestSeqRef.current !== reqSeq) return;
        setActiveRoute(null);
        setRouteError(err.message || 'Route temporarily unavailable');
      } finally {
        if (routeRequestSeqRef.current === reqSeq) {
          setRouteLoading(false);
        }
      }
    },
    [userLocation]
  );

  const handleClearRoute = () => {
    routeRequestSeqRef.current += 1;
    setSelectedFacility(null);
    setActiveRoute(null);
    setRouteError('');
    setRouteLoading(false);
  };

  const handleManualCitySearch = async (e) => {
    e.preventDefault();
    if (!cityQuery.trim() || cityQuery.trim().length < 2) {
      setCitySearchError('Enter at least 2 characters (city, area, or PIN code).');
      return;
    }
    setSearchingCity(true);
    setCitySearchError('');
    try {
      const data = await searchIndianLocations(cityQuery.trim());
      setCityResults(data.results || []);
      if (!data.results || data.results.length === 0) {
        setCitySearchError('No matching Indian location found. Try a nearby city or 6-digit PIN code.');
      }
    } catch (err) {
      setCitySearchError(err.message || 'Location search failed.');
    } finally {
      setSearchingCity(false);
    }
  };

  const handleSelectManualLocation = (item) => {
    setLiveTracking(false);
    const manualLoc = {
      lat: item.lat,
      lng: item.lng,
      accuracy: null,
      source: 'manual'
    };
    setUserLocation(manualLoc);
    setGeoState('granted');
    setGeoMessage(`Showing results around manually selected location: ${item.shortLabel}`);
    setAddressInfo({
      lat: item.lat,
      lng: item.lng,
      area: item.area,
      city: item.city,
      state: item.state,
      pincode: item.pincode,
      readableAddress: item.shortLabel
    });
    setMapTarget(prev => ({ center: [item.lat, item.lng], zoom: 13, nonce: prev.nonce + 1 }));
    setCityResults([]);
  };

  const handleDispatchSignal = async (helper) => {
    setDispatchingId(helper.id);
    try {
      const res = await dispatchHelperSignal(helper.id, {
        rescueId: selectedRescueId || '',
        userLat: userLocation?.lat,
        userLng: userLocation?.lng,
        userAddress: addressInfo?.readableAddress || '',
        notes: selectedRescueId
          ? `Assistance requested for rescue case #${selectedRescueId}`
          : `Assistance signal sent from Nearby Helpers locator`,
        helperSnapshot: helper
      });
      setDispatchFeedback(prev => ({
        ...prev,
        [helper.id]: {
          id: res.dispatch?.id,
          status: res.dispatch?.status || 'Pending Admin Assignment',
          message: res.message
        }
      }));
      loadRescues();
    } catch (err) {
      setDispatchFeedback(prev => ({
        ...prev,
        [helper.id]: {
          error: true,
          message: err.message || 'Could not dispatch assistance signal.'
        }
      }));
    } finally {
      setDispatchingId(null);
    }
  };

  const accuracyMeters = userLocation?.accuracy;
  const isPoorAccuracy = userLocation?.source === 'gps' && Number.isFinite(accuracyMeters) && accuracyMeters > 500;

  return (
    <section className="helper-locator-section">
      <div className="container">
        {/* Module Header */}
        <div className="helper-header-row">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge-pastel-peach">📍 Real-Time India GPS & Animal Assistance</span>
              <span style={{ fontSize: '0.85rem', color: '#5C677D', fontWeight: 600 }}>
                OpenStreetMap + Verified Indian Animal Hospitals
              </span>
            </div>
            <h2 style={{ fontSize: '2rem', marginTop: '6px', marginBottom: '4px' }}>
              Nearby Helpers & Veterinary Assistance
            </h2>
            <p style={{ color: '#5C677D', fontSize: '0.95rem', margin: 0 }}>
              Real-time browser GPS detection, verified Indian animal hospitals & NGOs, and live rescue tracking.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={liveTracking ? 'btn-pastel-primary' : 'btn-pastel-mint'}
              onClick={() => setLiveTracking(v => !v)}
            >
              <Radio size={18} />
              <span>{liveTracking ? 'Stop Tracking' : 'Start Tracking'}</span>
            </button>
            <button
              type="button"
              className="btn-pastel-outline"
              onClick={handleRecenterToMyLocation}
              disabled={geoState === 'detecting'}
            >
              <Crosshair size={18} />
              <span>{geoState === 'detecting' ? 'Detecting...' : 'My Current Location'}</span>
            </button>
          </div>
        </div>

        {/* Top Location Section */}
        <div className="helper-location-card">
          <div className="helper-location-top">
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#5C677D' }}>
                Your Current Location
              </div>
              <div style={{ fontSize: '1.08rem', fontWeight: 800, color: '#2B2D42', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <MapPin size={18} color="#2563EB" />
                {geoState === 'detecting' && !userLocation ? (
                  <span>Detecting your location...</span>
                ) : addressLoading ? (
                  <span>Resolving address from GPS coordinates...</span>
                ) : addressInfo?.readableAddress ? (
                  <span>{addressInfo.readableAddress}</span>
                ) : (
                  <span>{geoMessage}</span>
                )}
              </div>

              {userLocation && (
                <div style={{ fontSize: '0.84rem', color: '#5C677D', marginTop: '4px' }}>
                  <strong>Coordinates:</strong> {userLocation.lat.toFixed(5)}° N, {userLocation.lng.toFixed(5)}° E
                  {addressInfo?.area && ` • Area: ${addressInfo.area}`}
                  {addressInfo?.city && ` • City: ${addressInfo.city}`}
                  {addressInfo?.state && ` • State: ${addressInfo.state}`}
                  {addressInfo?.pincode && ` • PIN: ${addressInfo.pincode}`}
                </div>
              )}
            </div>

            <div className="helper-location-meta">
              {liveTracking && (
                <span className="helper-pill rose">
                  <Radio size={13} /> Live Tracking Active
                </span>
              )}
              {userLocation?.source === 'gps' && Number.isFinite(accuracyMeters) && (
                <span className={`helper-pill ${isPoorAccuracy ? 'amber' : 'mint'}`}>
                  {isPoorAccuracy
                    ? `⚠️ Low Accuracy (±${accuracyMeters} m)`
                    : `✓ GPS Accuracy (±${accuracyMeters} m)`}
                </span>
              )}
              {userLocation?.source === 'manual' && (
                <span className="helper-pill blue">Manual Location Selected</span>
              )}
              <button
                type="button"
                onClick={() => setShowManualSearch(v => !v)}
                style={{
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  borderRadius: '999px',
                  padding: '5px 12px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <Search size={13} /> {showManualSearch ? 'Hide City Search' : 'Search City / PIN'}
              </button>
            </div>
          </div>

          {/* Geolocation Error / Warning Banner */}
          {(geoState === 'denied' || geoState === 'unavailable' || geoState === 'timeout' || geoState === 'unsupported' || isPoorAccuracy) && (
            <div
              style={{
                background: isPoorAccuracy ? '#FEF3C7' : '#FFF1F2',
                border: `1px solid ${isPoorAccuracy ? '#FCD34D' : '#FECDD3'}`,
                color: isPoorAccuracy ? '#78350F' : '#881337',
                borderRadius: '12px',
                padding: '10px 14px',
                fontSize: '0.86rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={16} />
                <span>{geoMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => detectInitialLocation(true)}
                style={{
                  border: 'none',
                  background: '#FFFFFF',
                  color: '#2B2D42',
                  padding: '5px 12px',
                  borderRadius: '999px',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer'
                }}
              >
                Retry GPS
              </button>
            </div>
          )}

          {/* Manual City / Location Search Fallback & Explorer */}
          {showManualSearch && (
            <div>
              <form onSubmit={handleManualCitySearch} className="helper-search-box">
                <Search size={16} color="#5C677D" />
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Search Indian city, locality, or PIN code (e.g. Indiranagar Bengaluru, Guindy Chennai, 110024)"
                  aria-label="Search city or location manually"
                  style={{
                    flex: '1 1 240px',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontSize: '0.88rem',
                    outline: 'none'
                  }}
                />
                <button type="submit" className="btn-pastel-mint" style={{ padding: '8px 16px', fontSize: '0.85rem' }} disabled={searchingCity}>
                  {searchingCity ? 'Searching...' : 'Find Location'}
                </button>
              </form>
              {citySearchError && (
                <p style={{ color: '#9F1239', fontSize: '0.82rem', marginTop: '6px', fontWeight: 600 }}>{citySearchError}</p>
              )}
              {cityResults.length > 0 && (
                <div className="helper-search-results">
                  {cityResults.map(item => (
                    <button
                      key={item.placeId}
                      type="button"
                      className="helper-search-result-item"
                      onClick={() => handleSelectManualLocation(item)}
                    >
                      <span>📍 {item.displayName}</span>
                      <span style={{ fontWeight: 700, color: '#2D6A4F', flexShrink: 0 }}>Use Location</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Category Filters + Radius Selector */}
        <div className="helper-controls-row">
          <div className="helper-filter-pills">
            {CATEGORY_FILTERS.map(cat => (
              <button
                key={cat.value}
                type="button"
                onClick={() => setSelectedType(cat.value)}
                style={{
                  border: 'none',
                  background: selectedType === cat.value ? '#D8F3DC' : '#FFFFFF',
                  color: selectedType === cat.value ? '#1B4332' : '#5C677D',
                  padding: '8px 16px',
                  borderRadius: '25px',
                  fontWeight: selectedType === cat.value ? 800 : 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.05)'
                }}
              >
                {cat.emoji} {cat.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 700, color: '#5C677D' }}>
              Radius:
              <select
                value={radiusKm}
                onChange={(e) => setRadiusKm(e.target.value)}
                aria-label="Search radius in kilometers"
                style={{
                  padding: '7px 12px',
                  borderRadius: '12px',
                  border: '1.5px solid #D8F3DC',
                  background: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  color: '#2B2D42'
                }}
              >
                {RADIUS_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Map (Left) & Facility List / Route Details Panel (Right) Split View */}
        <div className="helper-split-grid">
          {/* LEFT: Interactive Map */}
          <div className="helper-map-shell">
            <MapContainer
              center={INDIA_OVERVIEW_CENTER}
              zoom={INDIA_OVERVIEW_ZOOM}
              style={{ width: '100%', height: '100%' }}
              scrollWheelZoom={true}
            >
              <MapController
                targetCenter={mapTarget.center}
                targetZoom={mapTarget.zoom}
                recenterNonce={mapTarget.nonce}
                hasActiveRoute={Boolean(selectedFacility)}
              />
              <RouteBoundsFitter
                userLocation={userLocation}
                selectedFacility={selectedFacility}
                activeRoute={activeRoute}
              />
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* Existing User Live Location Marker & Accuracy Circle */}
              {userLocation && (
                <>
                  {Number.isFinite(userLocation.accuracy) && userLocation.accuracy > 0 && (
                    <Circle
                      center={[userLocation.lat, userLocation.lng]}
                      radius={Math.min(userLocation.accuracy, 2000)}
                      pathOptions={{ color: '#2563EB', fillColor: '#3B82F6', fillOpacity: 0.14, weight: 1.5 }}
                    />
                  )}
                  <Marker position={[userLocation.lat, userLocation.lng]} icon={userBlueIcon}>
                    <Popup>
                      <div style={{ minWidth: '180px' }}>
                        <strong style={{ color: '#1E40AF' }}>📍 Your Current Location</strong>
                        <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                          {addressInfo?.readableAddress || `${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}`}
                        </div>
                        {Number.isFinite(userLocation.accuracy) && (
                          <div style={{ fontSize: '0.76rem', color: '#5C677D', marginTop: '4px' }}>
                            Accuracy: ±{userLocation.accuracy} m
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                </>
              )}

              {/* Actual OSRM Driving Road Route Polyline (only drawn when routing API succeeds) */}
              {activeRoute?.coordinates?.length > 1 && (
                <Polyline
                  positions={activeRoute.coordinates}
                  pathOptions={{ color: '#2563EB', weight: 5, opacity: 0.88 }}
                />
              )}

              {/* Highlighted Selected Facility Marker (if not already in filtered list or selected) */}
              {selectedFacility && (
                <Marker
                  position={[selectedFacility.latitude ?? selectedFacility.lat, selectedFacility.longitude ?? selectedFacility.lng]}
                  icon={selectedFacilityIcon}
                  zIndexOffset={500}
                >
                  <Popup>
                    <div style={{ padding: '4px', minWidth: '210px' }}>
                      <strong style={{ fontSize: '0.96rem', color: '#B91C1C' }}>🏥 {selectedFacility.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: '#5C677D', margin: '3px 0' }}>{selectedFacility.category}</div>
                      {selectedFacility.address && (
                        <div style={{ fontSize: '0.8rem', color: '#2B2D42', marginBottom: '4px' }}>{selectedFacility.address}</div>
                      )}
                      {activeRoute ? (
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E40AF' }}>
                          Road Distance: {activeRoute.distanceKm} km (~{activeRoute.durationMinutes} min)
                        </div>
                      ) : selectedFacility.distanceKm !== null && (
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1B4332' }}>
                          {selectedFacility.distanceKm} km away (straight-line)
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              )}

              {/* Nearby Veterinary Facility Markers */}
              {helpers
                .filter(h => !selectedFacility || h.id !== selectedFacility.id)
                .map(h => (
                  <Marker key={h.id} position={[h.latitude ?? h.lat, h.longitude ?? h.lng]} icon={icons[h.type] || icons.Clinic}>
                    <Popup>
                      <div style={{ padding: '4px', minWidth: '220px' }}>
                        <strong style={{ fontSize: '0.98rem', color: '#2B2D42' }}>{h.name}</strong>
                        <div style={{ fontSize: '0.78rem', color: '#5C677D', margin: '3px 0' }}>
                          {h.category || h.type} • {h.isVerified ? '✅ Verified Record' : '🌐 OpenStreetMap'}
                        </div>
                        {h.address && <div style={{ fontSize: '0.8rem', color: '#2B2D42', margin: '4px 0' }}>{h.address}</div>}
                        {h.distanceKm !== null && (
                          <span style={{ fontSize: '0.78rem', background: '#D8F3DC', color: '#1B4332', padding: '2px 8px', borderRadius: '8px', fontWeight: 700, display: 'inline-block', marginBottom: '6px' }}>
                            {h.distanceKm} km away
                          </span>
                        )}
                        {h.phone && (
                          <div style={{ marginBottom: '6px' }}>
                            <a href={`tel:${h.phone}`} style={{ color: '#E07A5F', fontWeight: 700, fontSize: '0.84rem', textDecoration: 'none' }}>
                              📞 {h.phone}
                            </a>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => requestRouteForFacility(h)}
                            style={{
                              border: 'none',
                              background: '#2563EB',
                              color: '#FFFFFF',
                              padding: '5px 10px',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            🛣️ View Route
                          </button>
                          <a
                            href={buildDirectionsUrl(userLocation, h)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#FAF6F0',
                              color: '#1E40AF',
                              border: '1px solid #BFDBFE',
                              padding: '5px 10px',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              textDecoration: 'none'
                            }}
                          >
                            🧭 Google Maps
                          </a>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                ))}
            </MapContainer>

            {/* Floating Recenter Button */}
            <button
              type="button"
              className="helper-map-floating-btn"
              onClick={handleRecenterToMyLocation}
              title="Recenter map to your current location"
            >
              <Crosshair size={15} /> My Current Location
            </button>
          </div>

          {/* RIGHT SIDE PANEL: STATE B (Route Details) or STATE A (Nearby Facilities List) */}
          <div className="helper-cards-column">
            {selectedFacility ? (
              /* STATE B: Selected Hospital Route Details Panel */
              <div className="helper-route-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    style={{
                      border: '1px solid #CBD5E1',
                      background: '#F8FAFC',
                      color: '#2B2D42',
                      borderRadius: '999px',
                      padding: '6px 12px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    <ArrowLeft size={14} /> All Nearby Facilities
                  </button>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    aria-label="Clear Route"
                    style={{
                      border: 'none',
                      background: '#FEE2E2',
                      color: '#991B1B',
                      borderRadius: '999px',
                      padding: '6px 12px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <X size={14} /> Clear Route
                  </button>
                </div>

                <div>
                  <span className="helper-pill blue" style={{ marginBottom: '6px' }}>
                    <Route size={13} /> Driving Route Details
                  </span>
                  <h3 style={{ margin: '4px 0 2px 0', fontSize: '1.25rem' }}>
                    Route to {selectedFacility.name}
                  </h3>
                  <div style={{ fontSize: '0.82rem', color: '#5C677D', fontWeight: 600 }}>
                    {selectedFacility.category || selectedFacility.type} • {selectedFacility.source}
                  </div>
                </div>

                <div style={{ background: '#FAF6F0', borderRadius: '14px', padding: '12px', border: '1px solid #FFE5D9', fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#8D99AE' }}>
                      Starting Point
                    </div>
                    <div style={{ fontWeight: 700, color: '#1E40AF' }}>
                      Your Current Location
                    </div>
                    {addressInfo?.readableAddress && (
                      <div style={{ fontSize: '0.78rem', color: '#5C677D' }}>{addressInfo.readableAddress}</div>
                    )}
                  </div>
                  <div style={{ borderTop: '1px dashed #E2E8F0', paddingTop: '8px' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#8D99AE' }}>
                      Destination
                    </div>
                    <div style={{ fontWeight: 700, color: '#B91C1C' }}>{selectedFacility.name}</div>
                    {selectedFacility.address && (
                      <div style={{ fontSize: '0.78rem', color: '#5C677D' }}>{selectedFacility.address}</div>
                    )}
                  </div>
                </div>

                {routeLoading ? (
                  <div style={{ background: '#EFF6FF', color: '#1E40AF', borderRadius: '14px', padding: '16px', textAlign: 'center', fontWeight: 700, fontSize: '0.9rem' }}>
                    🛣️ Calculating actual road route from your GPS location...
                  </div>
                ) : routeError ? (
                  <div style={{ background: '#FFF1F2', border: '1px solid #FECDD3', color: '#881337', borderRadius: '14px', padding: '14px', fontSize: '0.86rem' }}>
                    <div style={{ fontWeight: 800, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertTriangle size={16} /> Route temporarily unavailable
                    </div>
                    <p style={{ margin: '0 0 10px 0', fontSize: '0.82rem' }}>
                      Unable to fetch road geometry right now. You can retry or open turn-by-turn navigation in Google Maps.
                    </p>
                    <button
                      type="button"
                      className="btn-pastel-outline"
                      onClick={() => requestRouteForFacility(selectedFacility)}
                      style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                    >
                      <RefreshCw size={13} /> Retry Route
                    </button>
                  </div>
                ) : activeRoute ? (
                  <>
                    <div className="helper-route-stat-grid">
                      <div className="helper-route-stat">
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#5C677D' }}>
                          Road Distance
                        </div>
                        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1E40AF' }}>
                          {activeRoute.distanceKm} km
                        </div>
                        {selectedFacility.distanceKm !== null && (
                          <div style={{ fontSize: '0.72rem', color: '#5C677D' }}>
                            Straight-line: {selectedFacility.distanceKm} km
                          </div>
                        )}
                      </div>
                      <div className="helper-route-stat">
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#5C677D' }}>
                          Estimated Travel Time
                        </div>
                        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1B4332' }}>
                          {activeRoute.durationMinutes} min
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#5C677D' }}>
                          Estimated driving time (not live traffic)
                        </div>
                      </div>
                    </div>

                    {activeRoute.steps?.length > 0 && (
                      <div style={{ background: '#F8FAFC', borderRadius: '12px', padding: '10px 12px', border: '1px solid #E2E8F0', maxHeight: '150px', overflowY: 'auto' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: '#5C677D', marginBottom: '6px' }}>
                          Route Steps ({activeRoute.steps.length})
                        </div>
                        <ol style={{ margin: 0, paddingLeft: '18px', fontSize: '0.78rem', color: '#2B2D42', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {activeRoute.steps.slice(0, 8).map((s, idx) => (
                            <li key={idx}>
                              {s.instruction} ({s.distanceMeters} m)
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </>
                ) : null}

                {/* Route Actions */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <a
                    href={buildDirectionsUrl(userLocation, selectedFacility)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-pastel-primary"
                    style={{ flex: '1 1 160px', textDecoration: 'none', justifyContent: 'center', fontSize: '0.85rem', padding: '10px 14px' }}
                  >
                    <Navigation size={15} /> Open in Google Maps
                  </a>
                  {selectedFacility.phone && (
                    <a
                      href={`tel:${selectedFacility.phone}`}
                      className="btn-pastel-mint"
                      style={{ flex: '1 1 120px', textDecoration: 'none', justifyContent: 'center', fontSize: '0.85rem', padding: '10px 14px' }}
                    >
                      <Phone size={15} /> Call
                    </a>
                  )}
                </div>
              </div>
            ) : !userLocation ? (
              <div className="card-pastel" style={{ textAlign: 'center', padding: '32px' }}>
                <h4 style={{ marginBottom: '8px' }}>Waiting for Your Current Location</h4>
                <p style={{ fontSize: '0.9rem', color: '#5C677D', marginBottom: '14px' }}>
                  Once your GPS coordinates are detected (or a city is searched manually), nearby veterinary hospitals and clinics will load automatically.
                </p>
                <button type="button" className="btn-pastel-outline" onClick={() => setShowManualSearch(true)}>
                  <Search size={15} /> Search City / PIN
                </button>
              </div>
            ) : loadingHelpers ? (
              <div className="card-pastel" style={{ textAlign: 'center', padding: '32px' }}>
                <p style={{ margin: 0, fontWeight: 700, color: '#5C677D' }}>
                  🔍 Searching nearby veterinary hospitals & clinics within {radiusKm} km...
                </p>
              </div>
            ) : serviceError ? (
              <div className="card-pastel" style={{ textAlign: 'center', padding: '28px', border: '1.5px solid #FECDD3' }}>
                <AlertTriangle size={28} color="#BE123C" style={{ marginBottom: '8px' }} />
                <h4 style={{ marginBottom: '6px', color: '#881337' }}>Nearby Data Service Unavailable</h4>
                <p style={{ fontSize: '0.88rem', color: '#5C677D', marginBottom: '14px' }}>{serviceError}</p>
                <button
                  type="button"
                  className="btn-pastel-outline"
                  onClick={() => loadHelpers(userLocation, selectedType, radiusKm)}
                >
                  <RefreshCw size={14} /> Retry Search
                </button>
              </div>
            ) : helpers.length === 0 ? (
              <div className="card-pastel" style={{ textAlign: 'center', padding: '32px' }}>
                <h4 style={{ marginBottom: '8px' }}>{getCategoryEmptyMessage(selectedType, radiusKm)}</h4>
                <p style={{ fontSize: '0.9rem', color: '#5C677D', marginBottom: '16px' }}>
                  {selectedType !== 'All'
                    ? 'Try switching to "All Helpers" or expanding your search radius.'
                    : Number(radiusKm) < 50
                      ? 'Try expanding your search radius to discover more facilities.'
                      : 'No veterinary facilities were found in OpenStreetMap or verified records within 50 km.'}
                </p>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  {selectedType !== 'All' && (
                    <button type="button" className="btn-pastel-outline" onClick={() => setSelectedType('All')} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
                      Show All Helpers
                    </button>
                  )}
                  {Number(radiusKm) < 25 && (
                    <button type="button" className="btn-pastel-mint" onClick={() => setRadiusKm('25')} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
                      Search Within 25 km
                    </button>
                  )}
                  {Number(radiusKm) < 50 && (
                    <button type="button" className="btn-pastel-primary" onClick={() => setRadiusKm('50')} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
                      Search Within 50 km
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* STATE A: Nearby Veterinary Facilities List */
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.12rem' }}>
                    Nearby Veterinary Facilities ({helpers.length})
                  </h3>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#5C677D' }}>
                    Click a card to view route
                  </span>
                </div>

                {helpers.map((h) => {
                  const dispInfo = dispatchFeedback[h.id];

                  return (
                    <div
                      key={h.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => requestRouteForFacility(h)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          requestRouteForFacility(h);
                        }
                      }}
                      className="card-pastel helper-facility-card"
                      style={{
                        background: '#FFFFFF',
                        padding: '18px',
                        border: '1px solid #EAEAEA'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '3px' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: '#E0F2FE', color: '#0369A1' }}>
                              {h.category || h.type}
                            </span>
                            {h.isVerified ? (
                              <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: '#D8F3DC', color: '#1B4332', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <ShieldCheck size={11} /> Verified
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#FEF3C7', color: '#92400E', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <Globe size={11} /> {h.source || 'OpenStreetMap'}
                              </span>
                            )}
                          </div>
                          <h4 style={{ fontSize: '1.08rem', margin: 0 }}>{h.name}</h4>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                          <span className="badge-pastel-mint">
                            {h.distanceKm !== null ? `${h.distanceKm} km away` : 'Distance N/A'}
                          </span>
                        </div>
                      </div>

                      <div style={{ fontSize: '0.84rem', color: '#5C677D', marginBottom: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {h.address && (
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                            <MapPin size={14} color="#E07A5F" style={{ marginTop: '3px', flexShrink: 0 }} />
                            <span>{h.address}</span>
                          </div>
                        )}

                        {h.hoursVerified && h.operatingHours && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Clock size={14} color="#2D6A4F" style={{ flexShrink: 0 }} />
                            <span>{h.operatingHours}</span>
                          </div>
                        )}

                        {h.phone && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: h.phoneVerified ? '#1B4332' : '#92400E', fontWeight: 700 }}>
                            <Phone size={14} color={h.phoneVerified ? '#52B788' : '#D97706'} />
                            <span>{h.phone} {h.phoneVerified ? '(Verified)' : '(OSM Listing)'}</span>
                          </div>
                        )}

                        {h.website && (
                          <div onClick={e => e.stopPropagation()}>
                            <a href={h.website} target="_blank" rel="noopener noreferrer" style={{ color: '#2563EB', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              Website <ExternalLink size={12} />
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Available Services (only if present) */}
                      {h.services?.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '12px' }}>
                          {h.services.map((srv, sIdx) => (
                            <span key={sIdx} style={{ background: '#FAF6F0', color: '#5C677D', fontSize: '0.74rem', padding: '2px 8px', borderRadius: '8px', fontWeight: 600 }}>
                              {srv}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn-pastel-primary"
                          onClick={() => requestRouteForFacility(h)}
                          style={{ flex: '1 1 115px', justifyContent: 'center', fontSize: '0.82rem', padding: '8px 10px' }}
                        >
                          <Route size={14} /> View Route
                        </button>

                        {h.phone && (
                          <a
                            href={`tel:${h.phone}`}
                            className="btn-pastel-outline"
                            style={{ flex: '1 1 100px', textDecoration: 'none', justifyContent: 'center', fontSize: '0.82rem', padding: '8px 10px' }}
                          >
                            <Phone size={14} /> Call
                          </a>
                        )}

                        <button
                          type="button"
                          className="btn-pastel-mint"
                          disabled={dispatchingId === h.id}
                          onClick={() => handleDispatchSignal(h)}
                          style={{ flex: '1 1 120px', justifyContent: 'center', fontSize: '0.82rem', padding: '8px 10px' }}
                        >
                          {dispatchingId === h.id ? 'Sending...' : 'Dispatch Signal'}
                        </button>
                      </div>

                      {dispInfo && (
                        <div
                          style={{
                            marginTop: '10px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            background: dispInfo.error ? '#FFE4E6' : '#ECFDF5',
                            color: dispInfo.error ? '#9F1239' : '#065F46',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <CheckCircle2 size={14} />
                          <span>{dispInfo.message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Rescue Request Status Tracker Panel */}
        {activeRescues.length > 0 && (
          <div style={{ marginTop: '24px', background: '#FFFFFF', borderRadius: '20px', padding: '18px 20px', border: '1px solid #FFE5D9', boxShadow: 'var(--shadow-soft)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>🐾 Live Rescue Request Status Tracker</h3>
              <Link to="/rescue" style={{ fontSize: '0.84rem', fontWeight: 700, color: '#E07A5F', textDecoration: 'none' }}>
                View All Rescue Cases →
              </Link>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
              {activeRescues.slice(0, 4).map(r => (
                <div key={r.id} style={{ background: '#FAF6F0', borderRadius: '14px', padding: '12px', border: '1px solid #FFE5D9' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#2B2D42' }}>{r.title}</div>
                  <div style={{ fontSize: '0.8rem', color: '#5C677D', margin: '3px 0' }}>{r.locationName}</div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                    <span className="badge-pastel-lilac">{r.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
