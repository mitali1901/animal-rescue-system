/**
 * Rescue Intelligence Service
 * 1. Emergency Priority Prediction System (symptom & severity scoring)
 * 2. Intelligent Nearest Helper Matching (Haversine proximity + service suitability)
 * 3. Standard Rescue Lifecycle Statuses
 */

import { calculateDistanceKm } from './geoService.js';

export { calculateDistanceKm };

export const RESCUE_STATUSES = [
  'Reported',
  'Assigned',
  'Rescuer On The Way',
  'Animal Rescued',
  'Treatment In Progress',
  'Resolved'
];

export function normalizeRescueStatus(status) {
  if (!status) return 'Reported';
  const map = {
    'Helper Dispatched': 'Assigned',
    Dispatched: 'Assigned',
    'Under Vet Care': 'Treatment In Progress',
    Recovered: 'Resolved'
  };
  return map[status] || status;
}

const SYMPTOM_RULES = [
  { label: 'Severe Bleeding', keywords: ['bleeding', 'blood', 'hemorrhage', 'gash'], weight: 32 },
  { label: 'Unconscious / Collapse', keywords: ['unconscious', 'collapsed', 'unresponsive', 'fainted', 'not moving'], weight: 35 },
  { label: 'Hit by Vehicle / Trauma', keywords: ['hit by car', 'car', 'vehicle', 'accident', 'struck', 'run over', 'trauma', 'bike', 'road'], weight: 30 },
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

function computeSuitability(helper, { severity = 'Medium', animalType = '', title = '', description = '' } = {}) {
  let bonusPoints = 0;
  const reasons = [];
  const text = `${title} ${description} ${animalType}`.toLowerCase();
  const servicesText = (helper.services || []).join(' ').toLowerCase();
  const categories = (helper.categories || [helper.type]).map(c => String(c).toLowerCase());

  const isUrgent = ['critical', 'high'].includes((severity || '').toLowerCase());

  if (isUrgent && (categories.includes('hospital') || categories.includes('ambulance') || categories.includes('rescue'))) {
    bonusPoints += 18;
    reasons.push('Emergency trauma / rescue capability');
  } else if (categories.includes('hospital') || categories.includes('clinic')) {
    bonusPoints += 10;
    reasons.push('Veterinary medical facility');
  }

  if (servicesText.includes('rescue') || servicesText.includes('ambulance') || servicesText.includes('trauma')) {
    bonusPoints += 12;
    reasons.push('Active rescue & trauma support');
  }

  if (/cow|cattle|buffalo|horse|donkey|large/.test(text) && servicesText.includes('large animal')) {
    bonusPoints += 22;
    reasons.push('Large animal rescue specialist');
  }

  if (helper.available247 && helper.hoursVerified) {
    bonusPoints += 10;
    reasons.push('Verified 24/7 emergency facility');
  }

  if (helper.isVerified) {
    bonusPoints += 6;
    reasons.push('Verified Indian animal organisation');
  }

  return {
    suitabilityScore: Math.min(100, 50 + bonusPoints),
    suitabilityReason: reasons.length > 0 ? reasons.join(' • ') : 'Nearby veterinary responder'
  };
}

export function rankNearestHelpers(lat, lng, helpers = [], context = {}, limit = 5) {
  const targetLat = parseFloat(lat);
  const targetLng = parseFloat(lng);

  if (!Number.isFinite(targetLat) || !Number.isFinite(targetLng) || !Array.isArray(helpers) || helpers.length === 0) {
    return [];
  }

  const ranked = helpers
    .filter(h => h && h.isActive !== false)
    .map(h => {
      const hLat = parseFloat(h.lat);
      const hLng = parseFloat(h.lng);
      if (!Number.isFinite(hLat) || !Number.isFinite(hLng)) return null;

      const distanceKm = calculateDistanceKm(targetLat, targetLng, hLat, hLng);
      if (distanceKm === null) return null;

      const { suitabilityScore, suitabilityReason } = computeSuitability(h, context);
      // Lower rankCost is better: distance in km minus modest suitability boost (max ~4 km equivalent)
      const rankCost = distanceKm - (suitabilityScore - 50) * 0.08;
      const etaMinutes = Math.max(5, Math.round(distanceKm * 3.0 + 4));

      return {
        helperId: h.id,
        name: h.name,
        organization: h.organization || '',
        type: h.type,
        categories: h.categories || [h.type],
        phone: h.phoneVerified ? h.phone : '',
        phoneVerified: Boolean(h.phoneVerified),
        address: h.address,
        website: h.website || '',
        lat: hLat,
        lng: hLng,
        distanceKm,
        etaMinutes,
        available247: Boolean(h.available247),
        isVerified: Boolean(h.isVerified),
        suitabilityScore,
        suitabilityReason,
        confirmationStatus: 'Suggested (Pending Admin/Helper Confirmation)',
        rankCost
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.rankCost - b.rankCost);

  return ranked.slice(0, limit).map(({ rankCost, ...item }) => item);
}

export function matchNearestRescuer(lat, lng, helpers = [], context = {}) {
  const ranked = rankNearestHelpers(lat, lng, helpers, context, 1);
  return ranked.length > 0 ? ranked[0] : null;
}

export function enrichRescueCase(rescue, helpers = []) {
  const normalizedStatus = normalizeRescueStatus(rescue.status);
  const prediction = rescue.priorityScore
    ? {
        priorityScore: rescue.priorityScore,
        priorityLevel: rescue.priorityLevel || 'Moderate',
        detectedSymptoms: rescue.detectedSymptoms || [],
        reasoning: rescue.priorityReasoning || ''
      }
    : predictEmergencyPriority(rescue);

  const hasValidCoords = Number.isFinite(parseFloat(rescue.lat)) && Number.isFinite(parseFloat(rescue.lng));
  const suggestedHelpers = hasValidCoords
    ? rankNearestHelpers(rescue.lat, rescue.lng, helpers, rescue, 4)
    : [];

  const matchedRescuer = rescue.assignedHelper || rescue.matchedRescuer || (suggestedHelpers[0] || null);

  return {
    ...rescue,
    status: normalizedStatus,
    priorityScore: prediction.priorityScore,
    priorityLevel: prediction.priorityLevel,
    detectedSymptoms: prediction.detectedSymptoms,
    priorityReasoning: prediction.reasoning,
    suggestedHelpers,
    matchedRescuer
  };
}
