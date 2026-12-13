import mongoose from 'mongoose';

const GeoPointSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['Point'],
    default: 'Point'
  },
  coordinates: {
    type: [Number], // [longitude, latitude]
    default: [0, 0]
  }
}, { _id: false });

const UserSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, default: 'member' },
  isVerified: { type: Boolean, default: false },
  createdAt: { type: String, default: () => new Date().toISOString() }
}, { timestamps: true });

const RescueSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  animalType: { type: String, required: true },
  breed: { type: String, default: 'Unknown' },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  locationName: { type: String, required: true },
  addressDetails: {
    area: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pincode: { type: String, default: '' }
  },
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  location: { type: GeoPointSchema, default: () => ({ type: 'Point', coordinates: [0, 0] }) },
  locationConfirmed: { type: Boolean, default: false },
  locationAccuracy: { type: Number, default: null },
  severity: { type: String, default: 'Medium' },
  priorityScore: { type: Number, default: 50 },
  priorityLevel: { type: String, default: 'Moderate' },
  detectedSymptoms: [String],
  priorityReasoning: { type: String, default: '' },
  matchedRescuer: { type: mongoose.Schema.Types.Mixed, default: null },
  assignedHelper: { type: mongoose.Schema.Types.Mixed, default: null },
  assignmentStatus: { type: String, default: 'Unassigned' }, // Unassigned | Suggested | Pending Confirmation | Assigned
  assignmentHistory: [{
    helperId: String,
    helperName: String,
    helperType: String,
    assignedBy: String,
    assignedAt: String,
    status: String,
    note: String
  }],
  status: {
    type: String,
    default: 'Reported'
  },
  reportedAt: { type: String, default: () => new Date().toISOString() },
  lastGpsUpdate: { type: String, default: '' },
  reporterName: { type: String, default: 'Anonymous' },
  reporterEmail: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  userId: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  timeline: [{
    status: String,
    time: String,
    note: String
  }]
}, { timestamps: true });

RescueSchema.index({ location: '2dsphere' });

const AdoptionPetSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  species: { type: String, required: true },
  breed: { type: String, default: '' },
  age: { type: String, default: '' },
  gender: { type: String, default: 'Unknown' },
  size: { type: String, default: 'Medium' },
  vaccinated: { type: Boolean, default: false },
  neutered: { type: Boolean, default: false },
  urgency: { type: String, default: 'Normal' },
  category: { type: String, default: '' },
  location: { type: String, default: '' },
  description: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  tags: [String]
}, { timestamps: true });

const AdoptionApplicationSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  petId: { type: String, default: '' },
  petName: { type: String, default: '' },
  petBreed: { type: String, default: '' },
  petAge: { type: String, default: '' },
  applicantName: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  housingType: { type: String, default: 'Apartment' },
  hasOtherPets: { type: String, default: 'No' },
  message: { type: String, default: '' },
  submittedAt: { type: String, default: () => new Date().toISOString() },
  status: { type: String, default: 'Pending Review' }
}, { timestamps: true });

const ConsultationRequestSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  petOwnerName: { type: String, required: true },
  petName: { type: String, required: true },
  animalType: { type: String, default: 'Dog' },
  symptomDescription: { type: String, default: '' },
  preferredTime: { type: String, default: '' },
  phone: { type: String, default: '' },
  createdAt: { type: String, default: () => new Date().toISOString() },
  status: { type: String, default: 'Assigned to Vet' }
}, { timestamps: true });

const PetCareGuideSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  title: { type: String, required: true },
  category: { type: String, default: 'General' },
  targetAnimal: { type: String, default: 'All Animals' },
  symptoms: [String],
  steps: [String],
  warningSign: { type: String, default: '' }
}, { timestamps: true });

const HelperSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  organization: { type: String, default: '' },
  role: { type: String, default: '' },
  type: { type: String, default: 'Clinic' },
  categories: [String],
  address: { type: String, default: '' },
  area: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  pincode: { type: String, default: '' },
  phone: { type: String, default: '' },
  alternatePhones: [String],
  phoneVerified: { type: Boolean, default: false },
  website: { type: String, default: '' },
  operatingHours: { type: String, default: '' },
  hoursVerified: { type: Boolean, default: false },
  available247: { type: Boolean, default: false },
  isVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  source: { type: String, default: 'Admin' },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  location: { type: GeoPointSchema, default: () => ({ type: 'Point', coordinates: [0, 0] }) },
  services: [String],
  rating: { type: Number, default: null },
  distanceKm: { type: Number, default: null }
}, { timestamps: true });

HelperSchema.index({ location: '2dsphere' });
HelperSchema.index({ type: 1, city: 1, isActive: 1 });

const HospitalSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  organization: { type: String, default: '' },
  category: { type: String, default: 'Hospital' },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  pincode: { type: String, default: '' },
  phone: { type: String, default: '' },
  phoneVerified: { type: Boolean, default: false },
  website: { type: String, default: '' },
  operatingHours: { type: String, default: '' },
  hoursVerified: { type: Boolean, default: false },
  isVerified: { type: Boolean, default: true },
  isActive: { type: Boolean, default: true },
  services: [String],
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  location: { type: GeoPointSchema, default: () => ({ type: 'Point', coordinates: [0, 0] }) }
}, { timestamps: true });

HospitalSchema.index({ location: '2dsphere' });

const RescueTrackingSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  rescueId: { type: String, default: '' },
  helperId: { type: String, default: '' },
  helperName: { type: String, default: '' },
  userId: { type: String, default: '' },
  eventType: { type: String, default: 'location_update' }, // location_update | dispatch_signal | assignment
  status: { type: String, default: 'Pending Admin Assignment' },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  accuracy: { type: Number, default: null },
  address: { type: String, default: '' },
  notes: { type: String, default: '' },
  requestedBy: { type: String, default: '' },
  location: { type: GeoPointSchema, default: () => ({ type: 'Point', coordinates: [0, 0] }) },
  recordedAt: { type: String, default: () => new Date().toISOString() }
}, { timestamps: true });

RescueTrackingSchema.index({ location: '2dsphere' });
RescueTrackingSchema.index({ rescueId: 1, recordedAt: -1 });

export const User = mongoose.model('User', UserSchema);
export const Rescue = mongoose.model('Rescue', RescueSchema);
export const RescueRequest = Rescue;
export const AdoptionPet = mongoose.model('AdoptionPet', AdoptionPetSchema);
export const AdoptionApplication = mongoose.model('AdoptionApplication', AdoptionApplicationSchema);
export const ConsultationRequest = mongoose.model('ConsultationRequest', ConsultationRequestSchema);
export const PetCareGuide = mongoose.model('PetCareGuide', PetCareGuideSchema);
export const Helper = mongoose.model('Helper', HelperSchema);
export const Hospital = mongoose.model('Hospital', HospitalSchema);
export const RescueTracking = mongoose.model('RescueTracking', RescueTrackingSchema);
