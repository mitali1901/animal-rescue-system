import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Virtual mock for express so backend/routes/rescue.js can run inside the frontend Jest environment
const registeredRoutes = [];
jest.mock(
  'express',
  () => ({
    __esModule: true,
    default: {
      Router: () => {
        const router = {
          get: (path, ...handlers) => registeredRoutes.push({ method: 'GET', path, handlers }),
          post: (path, ...handlers) => registeredRoutes.push({ method: 'POST', path, handlers }),
          put: (path, ...handlers) => registeredRoutes.push({ method: 'PUT', path, handlers }),
          delete: (path, ...handlers) => registeredRoutes.push({ method: 'DELETE', path, handlers })
        };
        return router;
      }
    }
  }),
  { virtual: true }
);

const mockReadDb = jest.fn();
const mockWriteDb = jest.fn();
jest.mock('../../../backend/database/db.js', () => ({
  readDb: (...args) => mockReadDb(...args),
  writeDb: (...args) => mockWriteDb(...args)
}));

const mockSendRescueReportEmail = jest.fn();
jest.mock('../../../backend/services/emailService.js', () => ({
  sendRescueReportEmail: (...args) => mockSendRescueReportEmail(...args)
}));

jest.mock('../../../backend/middleware/auth.js', () => ({
  requireAuth: (req, res, next) => {
    req.user = req.user || { id: 'admin-1', role: 'admin', fullName: 'Admin Coordinator', email: 'admin@pawscare.org' };
    if (next) next();
  },
  requireAdmin: (req, res, next) => {
    if (next) next();
  },
  optionalAuth: (req, res, next) => {
    if (next) next();
  }
}));

import RescueModule from '../components/RescueModule';
import '../../../backend/routes/rescue.js';

function getRouteHandler(method, path) {
  const match = registeredRoutes.find((r) => r.method === method && r.path === path);
  if (!match) {
    throw new Error(`Route not found: ${method} ${path}`);
  }
  return match.handlers[match.handlers.length - 1];
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

const sampleRescues = [
  {
    id: 'res-101',
    animalType: 'Dog',
    title: 'Injured Stray Dog Near Highway',
    description: 'Dog hit by car with severe bleeding on front paw.',
    locationName: 'Sector 17 Market, Chandigarh',
    lat: 30.7415,
    lng: 76.7681,
    locationConfirmed: true,
    severity: 'Critical',
    priorityScore: 95,
    priorityLevel: 'Critical',
    detectedSymptoms: ['Severe Bleeding', 'Hit by Vehicle / Trauma'],
    status: 'Assigned',
    assignmentStatus: 'Assigned',
    reportedAt: '2026-12-10T10:00:00.000Z',
    reporterName: 'Aarav Sharma',
    imageUrl: 'https://example.com/dog.jpg',
    matchedRescuer: {
      helperId: 'hlp-1',
      name: 'Paws Emergency Ambulance',
      distanceKm: 1.8,
      etaMinutes: 7
    },
    timeline: [
      { status: 'Reported', time: '10:00 AM', note: 'Report logged via GPS.' },
      { status: 'Assigned', time: '10:05 AM', note: 'Paws Emergency Ambulance dispatched.' }
    ]
  },
  {
    id: 'res-102',
    animalType: 'Cat',
    title: 'Weak Kitten Under Parked Car',
    description: 'Small kitten appears dehydrated and weak near gate.',
    locationName: 'Model Town, Ludhiana',
    lat: 30.8921,
    lng: 75.8442,
    locationConfirmed: false,
    severity: 'Low',
    priorityScore: 30,
    priorityLevel: 'Low',
    detectedSymptoms: ['Dehydration / Weakness'],
    status: 'Reported',
    assignmentStatus: 'Suggested',
    reportedAt: '2026-12-12T14:30:00.000Z',
    reporterName: 'Neha Verma',
    imageUrl: 'https://example.com/cat.jpg',
    matchedRescuer: {
      helperId: 'hlp-2',
      name: 'KindCare Vet Clinic',
      distanceKm: 3.4,
      etaMinutes: 11
    },
    timeline: [
      { status: 'Reported', time: '02:30 PM', note: 'Initial report submitted.' }
    ]
  }
];

describe('RescueModule.jsx & backend/routes/rescue.js Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // TEST 1: RescueModule Rendering & Modal Trigger
  test('1. renders RescueModule with rescue cards, priority badges, GPS details, and triggers Report Injured Animal modal', () => {
    const mockOpenModal = jest.fn();

    render(
      <MemoryRouter>
        <RescueModule rescues={sampleRescues} onOpenRescueModal={mockOpenModal} />
      </MemoryRouter>
    );

    expect(screen.getByText('Cure & Save Injured Animals')).toBeInTheDocument();
    expect(screen.getByText('2 Total Cases')).toBeInTheDocument();

    expect(screen.getByText('Injured Stray Dog Near Highway')).toBeInTheDocument();
    expect(screen.getByText('Weak Kitten Under Parked Car')).toBeInTheDocument();
    expect(screen.getByText('Stage 2/6: Assigned')).toBeInTheDocument();
    expect(screen.getByText(/30\.7415° N, 76\.7681° E/)).toBeInTheDocument();
    expect(screen.getByText(/Assigned Helper:\s*Paws Emergency Ambulance/)).toBeInTheDocument();

    const trackLinks = screen.getAllByRole('link', { name: /Track Live/i });
    expect(trackLinks[0]).toHaveAttribute('href', '/helpers?rescueId=res-101');

    fireEvent.click(screen.getByRole('button', { name: /Report Injured Animal/i }));
    expect(mockOpenModal).toHaveBeenCalledTimes(1);
  });

  // TEST 2: RescueModule Filtering, Sorting & Empty State
  test('2. filters rescue cases by symptom, status, and search query, preserves priority order, and shows empty state when unmatched', () => {
    render(
      <MemoryRouter>
        <RescueModule rescues={[sampleRescues[1], sampleRescues[0]]} onOpenRescueModal={jest.fn()} />
      </MemoryRouter>
    );

    // Default sort is priority (Critical score 95 appears before Low score 30)
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings[0]).toHaveTextContent('Injured Stray Dog Near Highway');
    expect(headings[1]).toHaveTextContent('Weak Kitten Under Parked Car');

    // Filter by symptom chip
    fireEvent.click(screen.getByRole('button', { name: 'Bleeding' }));
    expect(screen.getByText('Injured Stray Dog Near Highway')).toBeInTheDocument();
    expect(screen.queryByText('Weak Kitten Under Parked Car')).not.toBeInTheDocument();

    // Reset symptom filter to All Symptoms and filter by status dropdown
    fireEvent.click(screen.getByRole('button', { name: 'All Symptoms' }));
    fireEvent.change(screen.getByLabelText('Filter by rescue status'), { target: { value: 'Reported' } });
    expect(screen.getByText('Weak Kitten Under Parked Car')).toBeInTheDocument();
    expect(screen.queryByText('Injured Stray Dog Near Highway')).not.toBeInTheDocument();

    // Search query yielding no results displays empty state
    fireEvent.change(screen.getByLabelText('Smart search rescue cases'), { target: { value: 'nonexistent-landmark-999' } });
    expect(
      screen.getByText('No rescue cases match your search or filter. Click "Report Injured Animal" to log a new rescue with GPS.')
    ).toBeInTheDocument();
  });

  // TEST 3: POST /api/rescue/report Success with Priority Prediction & Helper Matching
  test('3. POST /report saves rescue with predicted priority, matched nearest helper, tracking record, and email notification', async () => {
    const dbState = {
      rescues: [],
      rescueTracking: [],
      helpers: [
        {
          id: 'hlp-near',
          name: 'City Animal Ambulance',
          category: 'Ambulance',
          lat: 30.7420,
          lng: 76.7690,
          verified: true,
          isActive: true,
          services: ['Emergency Rescue', 'Ambulance']
        },
        {
          id: 'hlp-far',
          name: 'Distant Shelter',
          category: 'NGO / Rescue',
          lat: 28.6139,
          lng: 77.2090,
          verified: true,
          isActive: true,
          services: ['Shelter']
        }
      ]
    };

    mockReadDb.mockReturnValue(dbState);
    mockSendRescueReportEmail.mockResolvedValue({ sent: true, mocked: true });

    const handler = getRouteHandler('POST', '/report');
    const req = {
      body: {
        animalType: 'Dog',
        title: 'Dog Hit By Car Bleeding',
        description: 'Bleeding heavily on road and cannot walk.',
        locationName: 'Sector 17, Chandigarh',
        lat: 30.7415,
        lng: 76.7681,
        locationConfirmed: true,
        severity: 'Critical',
        reporterName: 'Riya'
      },
      user: { id: 'usr-1', fullName: 'Riya', email: 'riya@example.com' }
    };
    const res = createMockRes();

    await handler(req, res);

    expect(res.statusCode).toBe(201);
    expect(res.body.rescue.priorityLevel).toBe('Critical');
    expect(res.body.rescue.matchedRescuer.name).toBe('City Animal Ambulance');
    expect(res.body.rescue.location).toEqual({ type: 'Point', coordinates: [76.7681, 30.7415] });
    expect(dbState.rescues).toHaveLength(1);
    expect(dbState.rescueTracking).toHaveLength(1);
    expect(mockWriteDb).toHaveBeenCalledTimes(1);
    expect(mockSendRescueReportEmail).toHaveBeenCalledTimes(1);
  });

  // TEST 4: POST /api/rescue/report Validation & Missing/Invalid GPS Handling
  test('4. POST /report rejects missing details or invalid GPS coordinates with 400 and skips database writes', async () => {
    mockReadDb.mockReturnValue({ rescues: [], helpers: [], rescueTracking: [] });
    const handler = getRouteHandler('POST', '/report');

    // Case A: Missing required field (locationName)
    const missingReq = {
      body: {
        animalType: 'Dog',
        title: 'Injured Dog',
        lat: 30.7415,
        lng: 76.7681
      }
    };
    const missingRes = createMockRes();
    await handler(missingReq, missingRes);

    expect(missingRes.statusCode).toBe(400);
    expect(missingRes.body.error).toMatch(/Missing required rescue details/i);

    // Case B: Invalid GPS coordinates
    const badGpsReq = {
      body: {
        animalType: 'Dog',
        title: 'Injured Dog',
        locationName: 'Sector 17, Chandigarh',
        lat: 'not-a-number',
        lng: null
      }
    };
    const badGpsRes = createMockRes();
    await handler(badGpsReq, badGpsRes);

    expect(badGpsRes.statusCode).toBe(400);
    expect(badGpsRes.body.error).toMatch(/Valid GPS coordinates/i);
    expect(mockWriteDb).not.toHaveBeenCalled();
    expect(mockSendRescueReportEmail).not.toHaveBeenCalled();
  });

  // TEST 5: GET /api/rescue Query Filtering & PUT /api/rescue/:id/status Validation/Update
  test('5. GET / filters and sorts rescues by priority, and PUT /:id/status validates and updates lifecycle status', () => {
    const dbState = {
      helpers: [],
      rescues: [
        { ...sampleRescues[1], timeline: [...sampleRescues[1].timeline] },
        { ...sampleRescues[0], timeline: [...sampleRescues[0].timeline] }
      ]
    };
    mockReadDb.mockReturnValue(dbState);

    // Verify GET / filtering + sorting
    const getHandler = getRouteHandler('GET', '/');
    const getReq = { query: { severity: 'Critical', symptom: 'bleed', sort: 'priority' } };
    const getRes = createMockRes();
    getHandler(getReq, getRes);

    expect(getRes.statusCode).toBe(200);
    expect(getRes.body).toHaveLength(1);
    expect(getRes.body[0].id).toBe('res-101');

    // Verify PUT /:id/status rejects invalid lifecycle status
    const putStatusHandler = getRouteHandler('PUT', '/:id/status');
    const invalidStatusReq = {
      params: { id: 'res-101' },
      body: { status: 'FakeStatus' },
      user: { fullName: 'Admin Coordinator', email: 'admin@pawscare.org' }
    };
    const invalidStatusRes = createMockRes();
    putStatusHandler(invalidStatusReq, invalidStatusRes);

    expect(invalidStatusRes.statusCode).toBe(400);
    expect(invalidStatusRes.body.error).toMatch(/Invalid rescue status/i);

    // Verify PUT /:id/status updates valid lifecycle stage and persists timeline
    const validStatusReq = {
      params: { id: 'res-101' },
      body: { status: 'Rescuer On The Way', note: 'Volunteer ambulance is 5 mins away.' },
      user: { fullName: 'Admin Coordinator', email: 'admin@pawscare.org' }
    };
    const validStatusRes = createMockRes();
    putStatusHandler(validStatusReq, validStatusRes);

    expect(validStatusRes.statusCode).toBe(200);
    expect(validStatusRes.body.rescue.status).toBe('Rescuer On The Way');
    expect(validStatusRes.body.rescue.timeline).toHaveLength(3);
    expect(mockWriteDb).toHaveBeenCalledTimes(1);
  });
});
