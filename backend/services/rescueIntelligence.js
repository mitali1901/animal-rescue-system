/**
 * Rescue Intelligence Service
 * 1. Emergency Priority Prediction System (symptom & severity scoring)
 * 2. Smart Rescuer Matching (Haversine nearest helper + ETA)
 */

export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

const SYMPTOM_RULES = [
  { label: 'Severe Bleeding', keywords: ['bleeding', 'blood', 'hemorrhage', 'gash'], weight: 32 },
  { label: 'Unconscious / Collapse', keywords: ['unconscious', 'collapsed', 'unresponsive', 'fainted', 'not moving'], weight: 35 },
  { label: 'Hit by Vehicle / Trauma', keywords: ['hit by car', 'car', 'vehicle', 'accident', 'struck', 'run over', 'trauma'], weight: 30 },
  { label: 'Breathing Distress', keywords: ['breathing', 'choking', 'gasping', 'suffocating', 'panting heavily'], weight: 30 },
  { label: 'Seizure / Poisoning', keywords: ['seizure', 'convulsion', 'poison', 'toxic', 'foaming', 'vomiting blood'], weight: 30 },
  { label: 'Fracture / Limping', keywords: ['fracture', 'broken', 'limping', 'leg', 'paw', 'bone', 'cannot walk'], weight: 20 },
  { label: 'Burn / Open Wound', keywords: ['burn', 'wound', 'bite', 'laceration', 'cut', 'injured'], weight: 16 },
  { label: 'Fever / Infection', keywords: ['fever', 'infection', 'swollen', 'pus', 'shivering'], weight: 14 },
  { label: 'Dehydration / Starvation', keywords: ['dehydrated', 'starving', 'weak', 'malnourished', 'thirsty'], weight: 12 },
  { label: 'Vulnerable Young / Neonatal', keywords: ['puppy', 'kitten', 'baby', 'newborn', 'infant', 'orphaned'], weight: 12 }
];

export function predictEmergencyPriority({ title = '', description = '', animalType = '', severity = 'Medium' } = {}) {
  const text = `${title} ${description} ${animalType}`.toLowerCase();

  let score = 20;
  const detectedSymptoms = [];

  for (const rule of SYMPTOM_RULES) {
    if (rule.keywords.some(kw => text.includes(kw))) {
      detectedSymptoms.push(rule.label);
      score += rule.weight;
    }
  }

  const sev = (severity || 'Medium').toLowerCase();
  if (sev === 'critical') score += 28;
  else if (sev === 'high') score += 20;
  else if (sev === 'medium') score += 10;
  else score += 4;

  const priorityScore = Math.min(99, Math.max(15, score));

  let priorityLevel = 'Low';
  if (priorityScore >= 75) priorityLevel = 'Critical';
  else if (priorityScore >= 55) priorityLevel = 'High';
  else if (priorityScore >= 35) priorityLevel = 'Moderate';

  const reasoning = detectedSymptoms.length > 0
    ? `Detected ${detectedSymptoms.join(', ')} with ${severity || 'Medium'} reported severity.`
    : `Baseline triage from ${severity || 'Medium'} reported severity.`;

  return {
    priorityScore,
    priorityLevel,
    detectedSymptoms,
    reasoning
  };
}

export function matchNearestRescuer(lat, lng, helpers = []) {
  if (!helpers || helpers.length === 0) return null;

  const targetLat = Number.isFinite(parseFloat(lat)) ? parseFloat(lat) : 40.758;
  const targetLng = Number.isFinite(parseFloat(lng)) ? parseFloat(lng) : -73.9855;

  let best = null;
  let bestScore = Infinity;

  for (const h of helpers) {
    const hLat = parseFloat(h.lat);
    const hLng = parseFloat(h.lng);
    const dist = Number.isFinite(hLat) && Number.isFinite(hLng)
      ? calculateDistanceKm(targetLat, targetLng, hLat, hLng)
      : (h.distanceKm || 5);

    // Slight preference for 24/7 emergency responders and ambulances
    const availabilityBonus = h.available247 ? -0.4 : 0;
    const rankScore = dist + availabilityBonus;

    if (rankScore < bestScore) {
      bestScore = rankScore;
      const etaMinutes = Math.max(4, Math.round(dist * 3.2 + 3));
      best = {
        helperId: h.id,
        name: h.name,
        type: h.type,
        phone: h.phone,
        address: h.address,
        lat: hLat,
        lng: hLng,
        distanceKm: dist,
        etaMinutes,
        available247: Boolean(h.available247)
      };
    }
  }

  return best;
}

export function enrichRescueCase(rescue, helpers = []) {
  const prediction = rescue.priorityScore
    ? {
        priorityScore: rescue.priorityScore,
        priorityLevel: rescue.priorityLevel || 'Moderate',
        detectedSymptoms: rescue.detectedSymptoms || [],
        reasoning: rescue.priorityReasoning || ''
      }
    : predictEmergencyPriority(rescue);

  const matchedRescuer = rescue.matchedRescuer || matchNearestRescuer(rescue.lat, rescue.lng, helpers);

  return {
    ...rescue,
    priorityScore: prediction.priorityScore,
    priorityLevel: prediction.priorityLevel,
    detectedSymptoms: prediction.detectedSymptoms,
    priorityReasoning: prediction.reasoning,
    matchedRescuer
  };
}
