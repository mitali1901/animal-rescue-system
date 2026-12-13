/**
 * Geospatial, Reverse Geocoding (Nominatim), OpenStreetMap Overpass, and OSRM Routing Service
 */

const reverseCache = new Map();
const searchCache = new Map();
const overpassCache = new Map();
const inflightOverpass = new Map();
const routeCache = new Map();

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ROUTE_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MIN_OVERPASS_INTERVAL_MS = 1200;
let lastOverpassRequestAt = 0;

const OSM_HEADERS = {
  'User-Agent': 'PawsCare-AnimalRescuePlatform/1.0 (https://pawscare.local)',
  'Accept': 'application/json',
  'Accept-Language': 'en-IN,en;q=0.9'
};

function getOverpassEndpoints() {
  const configured = (process.env.OVERPASS_URL || '').trim();
  const mirrors = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter'
  ];
  return configured ? [configured, ...mirrors.filter(m => m !== configured)] : mirrors;
}

async function safeParseUpstreamJson(response, serviceName) {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (!response.ok) {
    throw new Error(`${serviceName} returned HTTP ${response.status}`);
  }

  if (trimmed.startsWith('<') || (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    throw new Error(`${serviceName} returned non-JSON response (${contentType || 'HTML/XML'})`);
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`${serviceName} returned malformed JSON`);
  }
}

export function isValidCoordinatePair(lat, lng) {
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return false;
  if (numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) return false;
  if (numLat === 0 && numLng === 0) return false;
  return true;
}

export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (!isValidCoordinatePair(lat1, lon1) || !isValidCoordinatePair(lat2, lon2)) {
    return null;
  }
  const nLat1 = parseFloat(lat1);
  const nLon1 = parseFloat(lon1);
  const nLat2 = parseFloat(lat2);
  const nLon2 = parseFloat(lon2);

  const R = 6371;
  const dLat = (nLat2 - nLat1) * (Math.PI / 180);
  const dLon = (nLon2 - nLon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(nLat1 * (Math.PI / 180)) *
      Math.cos(nLat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const dist = R * c;
  return dist < 10 ? Math.round(dist * 100) / 100 : Math.round(dist * 10) / 10;
}

export async function reverseGeocode(lat, lng) {
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  if (!isValidCoordinatePair(numLat, numLng)) {
    throw new Error('Valid latitude and longitude are required.');
  }

  const cacheKey = `${numLat.toFixed(4)},${numLng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(numLat)}&lon=${encodeURIComponent(numLng)}&addressdetails=1&zoom=18`;
    const response = await fetch(url, { headers: OSM_HEADERS, signal: controller.signal });
    const json = await safeParseUpstreamJson(response, 'Nominatim reverse geocoder');
    const addr = json.address || {};

    const area =
      addr.suburb ||
      addr.neighbourhood ||
      addr.residential ||
      addr.quarter ||
      addr.road ||
      addr.village ||
      '';
    const city =
      addr.city ||
      addr.town ||
      addr.municipality ||
      addr.state_district ||
      addr.county ||
      '';
    const state = addr.state || '';
    const pincode = addr.postcode || '';
    const country = addr.country || '';

    const parts = [area, city, state, pincode].filter(Boolean);
    const readableAddress = parts.length > 0 ? parts.join(', ') : (json.display_name || `${numLat.toFixed(5)}, ${numLng.toFixed(5)}`);

    const result = {
      lat: numLat,
      lng: numLng,
      area,
      city,
      state,
      pincode,
      country,
      readableAddress,
      fullDisplayName: json.display_name || readableAddress,
      source: 'OpenStreetMap Nominatim'
    };

    reverseCache.set(cacheKey, { ts: Date.now(), data: result });
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchIndianLocation(query) {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(trimmed)}&countrycodes=in&addressdetails=1&limit=6`;
    const response = await fetch(url, { headers: OSM_HEADERS, signal: controller.signal });
    const rows = await safeParseUpstreamJson(response, 'Nominatim search');
    const results = (rows || []).map(item => {
      const addr = item.address || {};
      const area = addr.suburb || addr.neighbourhood || addr.road || '';
      const city = addr.city || addr.town || addr.state_district || addr.county || '';
      const state = addr.state || '';
      const pincode = addr.postcode || '';
      return {
        placeId: item.place_id,
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        area,
        city,
        state,
        pincode,
        displayName: item.display_name,
        shortLabel: [area, city, state, pincode].filter(Boolean).join(', ') || item.display_name
      };
    });

    searchCache.set(cacheKey, { ts: Date.now(), data: results });
    return results;
  } finally {
    clearTimeout(timer);
  }
}

function buildOsmAddress(tags = {}) {
  const streetLine = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
  const parts = [
    streetLine,
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:district'],
    tags['addr:state'],
    tags['addr:postcode']
  ].filter(Boolean);

  if (parts.length > 0) return parts.join(', ');
  if (tags['addr:full']) return tags['addr:full'];
  return '';
}

function classifyOsmFacility(tags = {}) {
  const name = tags.name || '';
  const isShelter = tags.amenity === 'animal_shelter';
  const isHospital = /hospital|trauma|medical\s*centre|medical\s*center|poly\s*clinic/i.test(name);

  if (isShelter) {
    return {
      type: 'NGO',
      category: 'Animal Rescue & Shelter',
      categories: ['NGO', 'Rescue']
    };
  }
  if (isHospital) {
    return {
      type: 'Hospital',
      category: 'Veterinary Hospital',
      categories: ['Hospital', 'Clinic']
    };
  }
  return {
    type: 'Clinic',
    category: 'Veterinary Clinic',
    categories: ['Clinic']
  };
}

export async function fetchOverpassVetFacilities(lat, lng, radiusKm = 10) {
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  if (!isValidCoordinatePair(numLat, numLng)) {
    return { facilities: [], serviceAvailable: false, warning: 'Valid GPS coordinates are required.' };
  }

  const clampedRadiusKm = Math.min(Math.max(parseFloat(radiusKm) || 10, 0.5), 50);
  const radiusMeters = Math.round(clampedRadiusKm * 1000);
  const cacheKey = `${numLat.toFixed(2)},${numLng.toFixed(2)},${clampedRadiusKm}`;

  const cached = overpassCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    const recomputed = cached.data
      .map(item => ({
        ...item,
        distanceKm: calculateDistanceKm(numLat, numLng, item.latitude, item.longitude)
      }))
      .filter(item => item.distanceKm !== null && item.distanceKm <= clampedRadiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);
    return { facilities: recomputed, serviceAvailable: true, cached: true };
  }

  if (inflightOverpass.has(cacheKey)) {
    return inflightOverpass.get(cacheKey);
  }

  const task = (async () => {
    // Gentle throttling to respect Overpass API limits
    const waitMs = Math.max(0, MIN_OVERPASS_INTERVAL_MS - (Date.now() - lastOverpassRequestAt));
    if (waitMs > 0) {
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    lastOverpassRequestAt = Date.now();

    const specialityClause = clampedRadiusKm <= 15
      ? `nw["healthcare:speciality"="veterinary"](around:${radiusMeters},${numLat},${numLng});`
      : '';
    const overpassQuery = `
      [out:json][timeout:28];
      (
        nw["amenity"="veterinary"](around:${radiusMeters},${numLat},${numLng});
        nw["healthcare"="veterinary"](around:${radiusMeters},${numLat},${numLng});
        ${specialityClause}
        nw["amenity"="animal_shelter"](around:${radiusMeters},${numLat},${numLng});
      );
      out center 60;
    `;

    const endpoints = getOverpassEndpoints();
    let data = null;
    let lastErr = null;

    try {
      for (const endpoint of endpoints) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 32000);
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              'Accept': 'application/json',
              'User-Agent': OSM_HEADERS['User-Agent']
            },
            body: `data=${encodeURIComponent(overpassQuery)}`,
            signal: controller.signal
          });

          data = await safeParseUpstreamJson(response, 'Overpass API');
          break;
        } catch (err) {
          lastErr = err;
          console.warn(`Overpass mirror failed (${endpoint}): ${err.message}`);
        } finally {
          clearTimeout(timer);
        }
      }

      if (!data) {
        throw lastErr || new Error('All Overpass API endpoints failed');
      }

      const elements = data.elements || [];
      const seen = new Set();

      const facilities = elements
        .map(el => {
          const elLat = el.lat ?? el.center?.lat;
          const elLng = el.lon ?? el.center?.lon;
          const tags = el.tags || {};
          const rawName = (tags.name || tags['name:en'] || tags.official_name || tags.brand || tags.operator || '').trim();
          if (!isValidCoordinatePair(elLat, elLng) || !rawName) {
            return null;
          }

          const dist = calculateDistanceKm(numLat, numLng, elLat, elLng);
          if (dist === null || dist > clampedRadiusKm) {
            return null;
          }

          const dedupKey = `${rawName.toLowerCase()}|${Number(elLat).toFixed(4)}|${Number(elLng).toFixed(4)}`;
          if (seen.has(dedupKey)) return null;
          seen.add(dedupKey);

          const { type, category, categories } = classifyOsmFacility(tags);
          const phone = (tags.phone || tags['contact:phone'] || tags['contact:mobile'] || '').trim();
          const website = (tags.website || tags['contact:website'] || '').trim();
          const address = buildOsmAddress(tags);
          const services = [];
          if (tags.emergency === 'yes') services.push('Emergency Care');
          if (tags.opening_hours === '24/7') services.push('24/7 Listed');
          if (tags['healthcare:speciality']) {
            tags['healthcare:speciality']
              .split(';')
              .map(s => s.trim())
              .filter(Boolean)
              .forEach(s => services.push(s));
          }

          return {
            id: `osm-${el.type}-${el.id}`,
            name: rawName,
            category,
            role: category,
            type,
            categories,
            latitude: Number(elLat),
            longitude: Number(elLng),
            lat: Number(elLat),
            lng: Number(elLng),
            address,
            area: tags['addr:suburb'] || tags['addr:neighbourhood'] || '',
            city: tags['addr:city'] || tags['addr:town'] || '',
            state: tags['addr:state'] || '',
            pincode: tags['addr:postcode'] || '',
            phone,
            phoneVerified: false,
            website,
            operatingHours: tags.opening_hours || '',
            hoursVerified: false,
            available247: tags.opening_hours === '24/7',
            isVerified: false,
            isActive: true,
            source: 'OpenStreetMap',
            verificationStatus: 'Unverified (OpenStreetMap)',
            distanceKm: dist,
            services
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distanceKm - b.distanceKm);

      overpassCache.set(cacheKey, { ts: Date.now(), data: facilities });
      return { facilities, serviceAvailable: true, cached: false };
    } catch (err) {
      return {
        facilities: [],
        serviceAvailable: false,
        warning: `Nearby facility service is temporarily unavailable (${err.message}).`
      };
    } finally {
      inflightOverpass.delete(cacheKey);
    }
  })();

  inflightOverpass.set(cacheKey, task);
  return task;
}

export async function fetchDrivingRoute({ originLat, originLng, destLat, destLng }) {
  if (!isValidCoordinatePair(originLat, originLng) || !isValidCoordinatePair(destLat, destLng)) {
    throw new Error('Valid origin and destination coordinates are required.');
  }

  const oLat = parseFloat(originLat);
  const oLng = parseFloat(originLng);
  const dLat = parseFloat(destLat);
  const dLng = parseFloat(destLng);

  const cacheKey = `${oLat.toFixed(4)},${oLng.toFixed(4)}->${dLat.toFixed(4)},${dLng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < ROUTE_CACHE_TTL_MS) {
    return cached.data;
  }

  const osrmBaseUrl = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
  // OSRM strictly expects longitude,latitude order
  const url = `${osrmBaseUrl}/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?geometries=geojson&overview=full&steps=true`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': OSM_HEADERS['User-Agent'], 'Accept': 'application/json' },
      signal: controller.signal
    });

    const json = await safeParseUpstreamJson(response, 'Routing service');
    if (json.code !== 'Ok' || !Array.isArray(json.routes) || json.routes.length === 0) {
      throw new Error(json.message || 'No drivable road route found between these coordinates.');
    }

    const primaryRoute = json.routes[0];
    const geojsonCoords = primaryRoute.geometry?.coordinates || [];
    // Convert GeoJSON [lng, lat] to Leaflet [lat, lng]
    const leafletCoordinates = geojsonCoords.map(([lng, lat]) => [lat, lng]);

    const distanceMeters = Math.round(primaryRoute.distance || 0);
    const distanceKm = distanceMeters < 10000
      ? Math.round((distanceMeters / 1000) * 100) / 100
      : Math.round((distanceMeters / 1000) * 10) / 10;

    const durationSeconds = Math.round(primaryRoute.duration || 0);
    const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));

    const steps = (primaryRoute.legs?.[0]?.steps || [])
      .map(step => ({
        instruction: step.maneuver?.type
          ? `${step.maneuver.type}${step.maneuver.modifier ? ` ${step.maneuver.modifier}` : ''}${step.name ? ` onto ${step.name}` : ''}`
          : step.name || 'Continue',
        distanceMeters: Math.round(step.distance || 0),
        durationSeconds: Math.round(step.duration || 0)
      }))
      .filter(s => s.distanceMeters > 0 || s.instruction !== 'arrive');

    const result = {
      origin: { lat: oLat, lng: oLng },
      destination: { lat: dLat, lng: dLng },
      distanceMeters,
      distanceKm,
      durationSeconds,
      durationMinutes,
      geometry: primaryRoute.geometry,
      coordinates: leafletCoordinates,
      steps,
      provider: osrmBaseUrl
    };

    routeCache.set(cacheKey, { ts: Date.now(), data: result });
    return result;
  } finally {
    clearTimeout(timer);
  }
}
