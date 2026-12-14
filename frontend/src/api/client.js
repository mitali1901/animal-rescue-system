const configuredApiBase = (import.meta.env.VITE_API_BASE_URL || '/api').trim();
const API_BASE = configuredApiBase.replace(/\/$/, '');

function getAuthHeaders(extra = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('pawscare_token') : null;
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

/**
 * Safely parse API responses without crashing on HTML error pages (<!DOCTYPE...) or 404/429/500 responses.
 */
async function safeParseJsonResponse(res, fallbackMessage = 'Service request failed') {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype');

  if (looksLikeHtml || (!contentType.includes('application/json') && trimmed.length > 0 && !trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    if (res.status === 404) {
      throw new Error('Nearby facility endpoint was not found (HTTP 404). Please ensure the backend server is restarted and running on port 5001.');
    }
    if (res.status === 429) {
      throw new Error('Too many requests (HTTP 429). Please wait a moment and try again.');
    }
    if (res.status >= 500) {
      throw new Error('Nearby facility service is temporarily unavailable. Please try again.');
    }
    throw new Error('Unexpected non-JSON response from server. Please ensure the backend API is running.');
  }

  let data = null;
  if (trimmed.length > 0) {
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error('Received invalid JSON from server. Please try again.');
    }
  }

  if (!res.ok) {
    if (res.status === 429) {
      throw new Error(data?.message || 'Service is busy (HTTP 429). Please wait a moment and try again.');
    }
    throw new Error(data?.message || data?.error || `${fallbackMessage} (HTTP ${res.status})`);
  }

  if (data && data.success === false) {
    throw new Error(data.message || data.error || fallbackMessage);
  }

  return data;
}

/**
 * Authentication API Client Methods
 */
export async function signupRequest(data) {
  const res = await fetch(`${API_BASE}/auth/signup-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    const error = new Error(json.message || 'Signup request failed.');
    error.status = res.status;
    error.errorCode = json.errorCode;
    throw error;
  }
  return json;
}

export async function verifyOtp(data) {
  const res = await fetch(`${API_BASE}/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    const error = new Error(json.message || 'OTP verification failed.');
    error.status = res.status;
    throw error;
  }
  return json;
}

export async function resendOtp(data) {
  const res = await fetch(`${API_BASE}/auth/resend-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    const error = new Error(json.message || 'Failed to resend OTP.');
    error.status = res.status;
    throw error;
  }
  return json;
}

export async function loginUser(data) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    const error = new Error(json.message || 'Login failed.');
    error.status = res.status;
    error.errorCode = json.errorCode;
    throw error;
  }
  return json;
}

export async function fetchCurrentUser(token) {
  const res = await fetch(`${API_BASE}/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Session expired');
  return res.json();
}

/**
 * Location, Reverse Geocoding & Indian City Search APIs
 */
export async function reverseGeocodeLocation(lat, lng) {
  const res = await fetch(`${API_BASE}/location/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
  return safeParseJsonResponse(res, 'Failed to reverse geocode coordinates');
}

export async function searchIndianLocations(query) {
  const res = await fetch(`${API_BASE}/location/search?q=${encodeURIComponent(query)}`);
  return safeParseJsonResponse(res, 'Failed to search location');
}

export async function recordLiveTrackingPoint(payload) {
  const res = await fetch(`${API_BASE}/location/track`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });
  return safeParseJsonResponse(res, 'Failed to record live location');
}

/**
 * Animal Rescue, Adoption, and Care API Methods
 */
export async function fetchRescues() {
  const res = await fetch(`${API_BASE}/rescue`);
  if (!res.ok) throw new Error('Failed to fetch rescues');
  return res.json();
}

export async function fetchRescueById(id) {
  const res = await fetch(`${API_BASE}/rescue/${encodeURIComponent(id)}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to fetch rescue status');
  return json;
}

export async function submitRescueReport(data) {
  const res = await fetch(`${API_BASE}/rescue/report`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to submit rescue report');
  return json;
}

export async function fetchAdoptionPets(species = 'All', urgency = '') {
  const query = new URLSearchParams();
  if (species && species !== 'All') query.append('species', species);
  if (urgency) query.append('urgency', urgency);
  const res = await fetch(`${API_BASE}/adopt?${query.toString()}`, {
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error('Failed to fetch adoption pets');
  return res.json();
}

export async function fetchAdoptionApplications() {
  const res = await fetch(`${API_BASE}/adopt/applications`, {
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error('Failed to fetch adoption applications');
  return res.json();
}

export async function submitAdoptionApplication(data) {
  const res = await fetch(`${API_BASE}/adopt`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(json.message || 'Failed to submit adoption application');
  }
  return json;
}

export async function fetchPetCareGuides(searchQuery = '', category = 'All') {
  const query = new URLSearchParams();
  if (searchQuery) query.append('query', searchQuery);
  if (category && category !== 'All') query.append('category', category);
  const res = await fetch(`${API_BASE}/petcare/guides?${query.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch pet care guides');
  return res.json();
}

export async function fetchConsultationRequests() {
  const res = await fetch(`${API_BASE}/petcare/consultations`, {
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error('Failed to fetch consultation requests');
  return res.json();
}

export async function submitConsultationRequest(data) {
  const res = await fetch(`${API_BASE}/petcare/consult`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('Failed to submit consultation request');
  return res.json();
}

export async function fetchNearbyFacilities({ lat, lng, radiusMeters = 10000, category = 'All' }) {
  const query = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(radiusMeters),
    category: category || 'All'
  });
  const res = await fetch(`${API_BASE}/helpers/nearby?${query.toString()}`);
  return safeParseJsonResponse(res, 'Nearby facility service is temporarily unavailable');
}

export async function fetchDrivingRoute({ originLat, originLng, destLat, destLng }) {
  const query = new URLSearchParams({
    originLat: String(originLat),
    originLng: String(originLng),
    destLat: String(destLat),
    destLng: String(destLng)
  });
  const res = await fetch(`${API_BASE}/helpers/route?${query.toString()}`);
  return safeParseJsonResponse(res, 'Route temporarily unavailable');
}

export async function fetchNearbyHelpers({
  lat = '',
  lng = '',
  type = 'All',
  city = '',
  radiusKm = '25',
  includeOsm = false
} = {}) {
  const query = new URLSearchParams();
  if (lat !== '' && lat !== null && lat !== undefined) query.append('lat', lat);
  if (lng !== '' && lng !== null && lng !== undefined) query.append('lng', lng);
  if (type && type !== 'All') query.append('type', type);
  if (city) query.append('city', city);
  if (radiusKm !== '' && radiusKm !== null && radiusKm !== undefined) query.append('radiusKm', radiusKm);
  if (includeOsm) query.append('includeOsm', 'true');

  const res = await fetch(`${API_BASE}/helpers?${query.toString()}`);
  return safeParseJsonResponse(res, 'Failed to fetch helpers');
}

export async function dispatchHelperSignal(helperId, payload) {
  const res = await fetch(`${API_BASE}/helpers/${encodeURIComponent(helperId)}/dispatch`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });
  return safeParseJsonResponse(res, 'Failed to dispatch assistance signal');
}

export async function sendChatMessage(message, history = []) {
  const res = await fetch(`${API_BASE}/chatbot/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history })
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(json.message || 'Failed to get response from Veterinary Assistant.');
  }
  return json;
}

/**
 * Admin Dashboard API Methods
 */
export async function fetchAdminOverview() {
  const res = await fetch(`${API_BASE}/admin/overview`, {
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error('Failed to load admin overview');
  return res.json();
}

export async function updateRescueStatus(id, status, note = '') {
  const res = await fetch(`${API_BASE}/rescue/${id}/status`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status, note })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update rescue status');
  return json;
}

export async function assignHelperToRescue(rescueId, helperId, note = '') {
  const res = await fetch(`${API_BASE}/admin/rescues/${encodeURIComponent(rescueId)}/assign`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ helperId, note })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to assign helper to rescue');
  return json;
}

export async function updateDispatchStatus(dispatchId, status) {
  const res = await fetch(`${API_BASE}/admin/dispatches/${encodeURIComponent(dispatchId)}/status`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update dispatch status');
  return json;
}

export async function deleteRescueCase(id) {
  const res = await fetch(`${API_BASE}/admin/rescues/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders()
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to delete rescue case');
  return json;
}

export async function createAdoptionPet(data) {
  const res = await fetch(`${API_BASE}/admin/pets`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to add pet');
  return json;
}

export async function deleteAdoptionPet(id) {
  const res = await fetch(`${API_BASE}/admin/pets/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders()
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to remove pet');
  return json;
}

export async function updateApplicationStatus(id, status) {
  const res = await fetch(`${API_BASE}/admin/applications/${id}/status`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update application status');
  return json;
}

export async function updateConsultationStatus(id, status) {
  const res = await fetch(`${API_BASE}/admin/consultations/${id}/status`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update consultation status');
  return json;
}

export async function createHelper(data) {
  const res = await fetch(`${API_BASE}/admin/helpers`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to add helper');
  return json;
}

export async function updateHelper(id, data) {
  const res = await fetch(`${API_BASE}/admin/helpers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update helper');
  return json;
}

export async function toggleHelperActiveStatus(id, isActive) {
  const res = await fetch(`${API_BASE}/admin/helpers/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ isActive })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update helper active status');
  return json;
}

export async function deleteHelper(id) {
  const res = await fetch(`${API_BASE}/admin/helpers/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders()
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to delete helper');
  return json;
}

export async function updateUserRole(id, role) {
  const res = await fetch(`${API_BASE}/admin/users/${id}/role`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ role })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update user role');
  return json;
}

/**
 * Rescue Intelligence: Priority Prediction, Live GPS & Smart Matching
 */
export async function predictRescuePriority(payload) {
  const res = await fetch(`${API_BASE}/rescue/predict-priority`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Failed to predict emergency priority');
  return res.json();
}

export async function updateRescueLocation(id, coords) {
  const res = await fetch(`${API_BASE}/rescue/${id}/location`, {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(coords)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to update live GPS location');
  return json;
}

export async function rematchRescueHelper(id) {
  const res = await fetch(`${API_BASE}/rescue/${id}/rematch`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Failed to match nearest rescuer');
  return json;
}
