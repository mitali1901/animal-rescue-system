import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Heart,
  FileText,
  Stethoscope,
  MapPin,
  Users,
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Search,
  Database,
  X,
  Zap,
  Ambulance,
  Edit3,
  Power,
  Radio,
  AlertTriangle
} from 'lucide-react';
import {
  fetchAdminOverview,
  updateRescueStatus,
  assignHelperToRescue,
  updateDispatchStatus,
  deleteRescueCase,
  createAdoptionPet,
  deleteAdoptionPet,
  updateApplicationStatus,
  updateConsultationStatus,
  createHelper,
  updateHelper,
  toggleHelperActiveStatus,
  deleteHelper,
  updateUserRole,
  rematchRescueHelper,
  searchIndianLocations
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import AdminOperationsMap from '../components/AdminOperationsMap';
import './AdminPage.css';

const RESCUE_STATUSES = [
  'Reported',
  'Assigned',
  'Rescuer On The Way',
  'Animal Rescued',
  'Treatment In Progress',
  'Resolved'
];
const APPLICATION_STATUSES = ['Pending Review', 'Approved', 'Rejected'];
const CONSULTATION_STATUSES = ['Assigned to Vet', 'In Progress', 'Completed', 'Cancelled'];

const TABS = [
  { id: 'rescues', label: 'Rescue Cases & Map', icon: ShieldAlert },
  { id: 'dispatches', label: 'Dispatch & History', icon: Radio },
  { id: 'helpers', label: 'Helpers & Hospitals', icon: MapPin },
  { id: 'applications', label: 'Adoption Apps', icon: FileText },
  { id: 'pets', label: 'Adoption Pets', icon: Heart },
  { id: 'consultations', label: 'Vet Consultations', icon: Stethoscope },
  { id: 'users', label: 'Users', icon: Users }
];

const INITIAL_PET_FORM = {
  name: '',
  species: 'Dog',
  breed: '',
  age: '',
  gender: 'Male',
  size: 'Medium',
  urgency: 'Normal',
  location: 'Main Rescue Shelter',
  imageUrl: '',
  description: '',
  vaccinated: true,
  neutered: false
};

const INITIAL_HELPER_FORM = {
  id: '',
  name: '',
  organization: '',
  type: 'Clinic',
  role: 'Veterinary Clinic',
  address: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  phoneVerified: false,
  website: '',
  operatingHours: '',
  hoursVerified: false,
  services: 'Veterinary Care, Emergency Care',
  lat: '',
  lng: '',
  available247: false,
  isVerified: true
};

function getRescuePillClass(status) {
  if (status === 'Resolved') return 'mint';
  if (status === 'Treatment In Progress' || status === 'Animal Rescued') return 'lilac';
  if (status === 'Assigned' || status === 'Rescuer On The Way') return 'amber';
  return 'rose';
}

function getAppPillClass(status) {
  if (status === 'Approved') return 'mint';
  if (status === 'Rejected') return 'rose';
  return 'amber';
}

function getConsultPillClass(status) {
  if (status === 'Completed') return 'mint';
  if (status === 'Cancelled') return 'rose';
  if (status === 'In Progress') return 'lilac';
  return 'peach';
}

export default function AdminPage({ onDataChanged }) {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin';

  const [activeTab, setActiveTab] = useState('rescues');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [toast, setToast] = useState(null);

  // Assignment state per rescue row
  const [assignSelections, setAssignSelections] = useState({});

  // Forms & Confirmation Dialog State
  const [petForm, setPetForm] = useState(INITIAL_PET_FORM);
  const [helperForm, setHelperForm] = useState(INITIAL_HELPER_FORM);
  const [editingHelperId, setEditingHelperId] = useState(null);
  const [lookupResults, setLookupResults] = useState([]);
  const [lookingUpCoords, setLookingUpCoords] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);

  // Native <dialog> refs
  const addPetDialogRef = useRef(null);
  const addHelperDialogRef = useRef(null);
  const confirmDialogRef = useRef(null);
  const tabRefs = useRef([]);

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  };

  const loadOverview = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
    } catch (err) {
      showToast(err.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setStatusFilter('All');
    setSearchQuery('');
  };

  const handleTabKeyDown = (e, index) => {
    if (e.key === 'ArrowRight') {
      const next = (index + 1) % TABS.length;
      handleTabChange(TABS[next].id);
      tabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      const prev = (index - 1 + TABS.length) % TABS.length;
      handleTabChange(TABS[prev].id);
      tabRefs.current[prev]?.focus();
    }
  };

  const openConfirmDelete = (type, id, label) => {
    setConfirmTarget({ type, id, label });
    confirmDialogRef.current?.showModal();
  };

  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;
    try {
      if (confirmTarget.type === 'rescue') {
        await deleteRescueCase(confirmTarget.id);
        showToast('Rescue case removed');
      } else if (confirmTarget.type === 'pet') {
        await deleteAdoptionPet(confirmTarget.id);
        showToast('Pet listing removed');
      } else if (confirmTarget.type === 'helper') {
        await deleteHelper(confirmTarget.id);
        showToast('Helper removed');
      }
      await loadOverview();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message);
    } finally {
      confirmDialogRef.current?.close();
      setConfirmTarget(null);
    }
  };

  const handleRescueStatusChange = async (id, newStatus) => {
    try {
      await updateRescueStatus(id, newStatus, `Admin updated status to ${newStatus}`);
      showToast(`Rescue status updated to ${newStatus}`);
      await loadOverview();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleAssignHelper = async (rescueId, defaultHelperId) => {
    const helperId = assignSelections[rescueId] || defaultHelperId;
    if (!helperId) {
      showToast('Select a helper first before assigning.');
      return;
    }
    try {
      const res = await assignHelperToRescue(rescueId, helperId);
      showToast(res.message || 'Helper assigned to rescue!');
      await loadOverview();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleRematchRescuer = async (id) => {
    try {
      const res = await rematchRescueHelper(id);
      showToast(`Suggested ${res.rescue?.matchedRescuer?.name || 'nearest rescuer'}`);
      await loadOverview();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDispatchStatus = async (dispatchId, status) => {
    try {
      await updateDispatchStatus(dispatchId, status);
      showToast(`Dispatch marked ${status}`);
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleAppStatusChange = async (id, newStatus) => {
    try {
      await updateApplicationStatus(id, newStatus);
      showToast(`Adoption application marked ${newStatus}`);
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleConsultStatusChange = async (id, newStatus) => {
    try {
      await updateConsultationStatus(id, newStatus);
      showToast(`Consultation updated to ${newStatus}`);
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleRoleToggle = async (targetUser) => {
    const nextRole = targetUser.role === 'admin' ? 'member' : 'admin';
    try {
      await updateUserRole(targetUser.id || targetUser.uid, nextRole);
      showToast(`${targetUser.fullName || targetUser.email} is now ${nextRole}`);
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleCreatePet = async (e) => {
    e.preventDefault();
    try {
      await createAdoptionPet(petForm);
      showToast(`${petForm.name} added to adoption directory!`);
      setPetForm(INITIAL_PET_FORM);
      addPetDialogRef.current?.close();
      await loadOverview();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message);
    }
  };

  const openAddHelperDialog = () => {
    setEditingHelperId(null);
    setHelperForm(INITIAL_HELPER_FORM);
    setLookupResults([]);
    addHelperDialogRef.current?.showModal();
  };

  const openEditHelperDialog = (h) => {
    setEditingHelperId(h.id);
    setHelperForm({
      id: h.id,
      name: h.name || '',
      organization: h.organization || '',
      type: h.type || 'Clinic',
      role: h.role || '',
      address: h.address || '',
      city: h.city || '',
      state: h.state || '',
      pincode: h.pincode || '',
      phone: h.phone || '',
      phoneVerified: Boolean(h.phoneVerified),
      website: h.website || '',
      operatingHours: h.operatingHours || '',
      hoursVerified: Boolean(h.hoursVerified),
      services: Array.isArray(h.services) ? h.services.join(', ') : '',
      lat: String(h.lat ?? ''),
      lng: String(h.lng ?? ''),
      available247: Boolean(h.available247),
      isVerified: Boolean(h.isVerified)
    });
    setLookupResults([]);
    addHelperDialogRef.current?.showModal();
  };

  const handleLookupHelperCoords = async () => {
    const query = [helperForm.address, helperForm.city, helperForm.state].filter(Boolean).join(', ');
    if (query.trim().length < 2) {
      showToast('Enter an address or city first to look up coordinates.');
      return;
    }
    setLookingUpCoords(true);
    try {
      const res = await searchIndianLocations(query);
      setLookupResults(res.results || []);
      if (!res.results || res.results.length === 0) {
        showToast('No matching Indian coordinates found. Try a shorter city/area name.');
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setLookingUpCoords(false);
    }
  };

  const handleSaveHelper = async (e) => {
    e.preventDefault();
    try {
      if (editingHelperId) {
        await updateHelper(editingHelperId, helperForm);
        showToast(`${helperForm.name} updated!`);
      } else {
        await createHelper(helperForm);
        showToast(`${helperForm.name} added to helper network!`);
      }
      setHelperForm(INITIAL_HELPER_FORM);
      setEditingHelperId(null);
      addHelperDialogRef.current?.close();
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleToggleHelperActive = async (helper) => {
    const nextActive = helper.isActive === false;
    try {
      await toggleHelperActiveStatus(helper.id, nextActive);
      showToast(`${helper.name} ${nextActive ? 'activated' : 'deactivated'}`);
      await loadOverview();
    } catch (err) {
      showToast(err.message);
    }
  };

  if (loading) {
    return (
      <div className="container admin-page" style={{ textAlign: 'center', paddingTop: '80px' }}>
        <p style={{ fontSize: '1.15rem', fontWeight: 700, color: '#7A3B2E' }}>
          🐾 Loading PawsCare Admin Command Center...
        </p>
      </div>
    );
  }

  const stats = overview?.stats || {};
  const mongo = overview?.mongo || {};
  const rescues = overview?.rescues || [];
  const adoptions = overview?.adoptions || [];
  const applications = overview?.adoptionApplications || [];
  const consultations = overview?.consultationRequests || [];
  const helpers = overview?.helpers || [];
  const dispatches = overview?.dispatches || [];
  const rescueTracking = overview?.rescueTracking || [];
  const users = overview?.users || [];
  const activeHelpers = helpers.filter(h => h.isActive !== false);

  const q = searchQuery.trim().toLowerCase();

  const filteredRescues = rescues.filter((r) => {
    const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
    const matchesSearch = !q ||
      r.title?.toLowerCase().includes(q) ||
      r.animalType?.toLowerCase().includes(q) ||
      r.locationName?.toLowerCase().includes(q) ||
      r.reporterName?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredTracking = rescueTracking.filter((t) => {
    const matchesStatus = statusFilter === 'All' || t.eventType === statusFilter;
    const matchesSearch = !q ||
      t.helperName?.toLowerCase().includes(q) ||
      t.address?.toLowerCase().includes(q) ||
      t.notes?.toLowerCase().includes(q) ||
      t.rescueId?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredApplications = applications.filter((a) => {
    const matchesStatus = statusFilter === 'All' || a.status === statusFilter;
    const matchesSearch = !q ||
      a.applicantName?.toLowerCase().includes(q) ||
      a.petName?.toLowerCase().includes(q) ||
      a.email?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredPets = adoptions.filter((p) => {
    const matchesSearch = !q ||
      p.name?.toLowerCase().includes(q) ||
      p.species?.toLowerCase().includes(q) ||
      p.breed?.toLowerCase().includes(q) ||
      p.location?.toLowerCase().includes(q);
    return matchesSearch;
  });

  const filteredConsultations = consultations.filter((c) => {
    const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
    const matchesSearch = !q ||
      c.petOwnerName?.toLowerCase().includes(q) ||
      c.petName?.toLowerCase().includes(q) ||
      c.symptomDescription?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredHelpers = helpers.filter((h) => {
    const matchesSearch = !q ||
      h.name?.toLowerCase().includes(q) ||
      h.type?.toLowerCase().includes(q) ||
      h.city?.toLowerCase().includes(q) ||
      h.address?.toLowerCase().includes(q);
    return matchesSearch;
  });

  const filteredUsers = users.filter((u) => {
    const matchesSearch = !q ||
      u.fullName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.role?.toLowerCase().includes(q);
    return matchesSearch;
  });

  const tabCounts = {
    rescues: rescues.length,
    dispatches: rescueTracking.length,
    helpers: helpers.length,
    applications: applications.length,
    pets: adoptions.length,
    consultations: consultations.length,
    users: users.length
  };

  return (
    <div className="container admin-page">
      {/* Header */}
      <div className="admin-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
            <span className="badge-pastel-lilac">
              <ShieldCheck size={14} /> Admin Command Center
            </span>
            <span className="admin-db-pill">
              <span className={`admin-db-dot ${mongo.connected ? 'connected' : 'fallback'}`} />
              <Database size={13} />
              {mongo.connected ? 'MongoDB Atlas Connected' : 'JSON Local Store Active'}
            </span>
            <span className={`status-pill ${isAdmin ? 'mint' : 'amber'}`}>
              {isAdmin ? 'Admin Authenticated' : `Signed in as ${currentUser?.role || 'member'}`}
            </span>
          </div>
          <h2 style={{ fontSize: '2.1rem', margin: 0 }}>PawsCare Operations & Management</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginTop: '4px' }}>
            Manage live India rescue maps, assign nearby hospitals/helpers, track dispatches, and maintain verified helper records.
          </p>
        </div>

        <div className="admin-header-actions">
          <button
            type="button"
            className="btn-pastel-mint"
            onClick={() => addPetDialogRef.current?.showModal()}
          >
            <Plus size={17} /> Add Adoption Pet
          </button>
          <button
            type="button"
            className="btn-pastel-amber"
            onClick={openAddHelperDialog}
            disabled={!isAdmin}
            title={!isAdmin ? 'Administrator role required to manage helper records' : 'Add Helper / Hospital'}
          >
            <Plus size={17} /> Add Helper / Hospital
          </button>
          <button
            type="button"
            className="btn-pastel-outline"
            onClick={() => loadOverview(true)}
            disabled={refreshing}
          >
            <RefreshCw size={16} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Role Notice for Non-Admin Users */}
      {!isAdmin && (
        <div
          style={{
            background: '#FEF3C7',
            border: '1.5px solid #FCD34D',
            color: '#78350F',
            borderRadius: '16px',
            padding: '12px 16px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.88rem',
            fontWeight: 700
          }}
        >
          <AlertTriangle size={18} />
          <span>
            Read-only view: Helper record management, rescue assignments, and rescue status updates require an authenticated Administrator account (<code>role: admin</code>).
          </span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <section aria-label="System overview metrics" className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Rescue Cases</span>
            <span className="admin-kpi-icon" style={{ background: '#FFE5D9', color: '#E07A5F' }}>
              <ShieldAlert size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalRescues ?? 0}</div>
          <div className="admin-kpi-sub">
            {stats.activeRescues ?? 0} active • {stats.criticalRescues ?? 0} critical
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Pending Dispatches</span>
            <span className="admin-kpi-icon" style={{ background: '#FFE4E6', color: '#BE123C' }}>
              <Radio size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.pendingDispatches ?? 0}</div>
          <div className="admin-kpi-sub">{dispatches.length} total signals</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Helper Network</span>
            <span className="admin-kpi-icon" style={{ background: '#E0F2FE', color: '#0369A1' }}>
              <MapPin size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalHelpers ?? 0}</div>
          <div className="admin-kpi-sub">{stats.helpers247 ?? 0} verified 24/7</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Adoption Apps</span>
            <span className="admin-kpi-icon" style={{ background: '#FFF1C5', color: '#9C4100' }}>
              <FileText size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalApplications ?? 0}</div>
          <div className="admin-kpi-sub">{stats.pendingApplications ?? 0} pending review</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Pets for Adoption</span>
            <span className="admin-kpi-icon" style={{ background: '#D8F3DC', color: '#1B4332' }}>
              <Heart size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalPets ?? 0}</div>
          <div className="admin-kpi-sub">{stats.urgentFosterPets ?? 0} urgent foster</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Registered Users</span>
            <span className="admin-kpi-icon" style={{ background: '#FFCAD4', color: '#4A2E35' }}>
              <Users size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalUsers ?? 0}</div>
          <div className="admin-kpi-sub">{stats.totalGuides ?? 0} pet care guides</div>
        </div>
      </section>

      {/* Accessible Tablist */}
      <div className="admin-tablist" role="tablist" aria-label="Admin management sections">
        {TABS.map((tab, idx) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[idx] = el; }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              className="admin-tab-btn"
              onClick={() => handleTabChange(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
              <span className="admin-tab-count">{tabCounts[tab.id]}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panel */}
      <div
        className="admin-panel"
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {/* Shared Filter & Search Toolbar */}
        <div className="admin-toolbar">
          <div className="admin-toolbar-filters">
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={16} style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)' }} />
              <input
                type="search"
                className="admin-search-input"
                style={{ paddingLeft: '36px', minWidth: '240px' }}
                placeholder={`Search ${TABS.find(t => t.id === activeTab)?.label.toLowerCase()}...`}
                aria-label="Search records"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {activeTab === 'rescues' && (
              <select
                className="admin-select"
                aria-label="Filter rescue status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                {RESCUE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}

            {activeTab === 'dispatches' && (
              <select
                className="admin-select"
                aria-label="Filter tracking event type"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Events</option>
                <option value="dispatch_signal">Dispatch Signals</option>
                <option value="assignment">Helper Assignments</option>
                <option value="rescue_reported">Rescue Reports</option>
                <option value="location_update">Live GPS Checkpoints</option>
              </select>
            )}

            {activeTab === 'applications' && (
              <select
                className="admin-select"
                aria-label="Filter application status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                {APPLICATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}

            {activeTab === 'consultations' && (
              <select
                className="admin-select"
                aria-label="Filter consultation status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                {CONSULTATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>

          <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            Showing {
              activeTab === 'rescues' ? filteredRescues.length :
              activeTab === 'dispatches' ? filteredTracking.length :
              activeTab === 'helpers' ? filteredHelpers.length :
              activeTab === 'applications' ? filteredApplications.length :
              activeTab === 'pets' ? filteredPets.length :
              activeTab === 'consultations' ? filteredConsultations.length :
              filteredUsers.length
            } records
          </span>
        </div>

        {/* 1. RESCUE CASES + LIVE INDIA OPERATIONS MAP */}
        {activeTab === 'rescues' && (
          <>
            <AdminOperationsMap rescues={rescues} helpers={helpers} dispatches={dispatches} />

            <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="rescues-table-caption">
              <table className="admin-table">
                <caption id="rescues-table-caption">Rescue Cases Management Table</caption>
                <thead>
                  <tr>
                    <th>Case Title</th>
                    <th>Priority</th>
                    <th>GPS & Address</th>
                    <th>Assigned / Suggested Helper</th>
                    <th>Assign Nearby Helper</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRescues.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        No rescue cases match your filter.
                      </td>
                    </tr>
                  ) : filteredRescues.map((r) => {
                    const helperOptions = (r.suggestedHelpers && r.suggestedHelpers.length > 0)
                      ? r.suggestedHelpers
                      : activeHelpers.map(h => ({ helperId: h.id, name: h.name, distanceKm: null }));
                    const selectedHelperId = assignSelections[r.id] || r.assignedHelper?.helperId || helperOptions[0]?.helperId || '';

                    return (
                      <tr key={r.id}>
                        <th>
                          <div>{r.title}</div>
                          <small style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                            {r.animalType} ({r.breed || 'Unknown'})
                          </small>
                        </th>
                        <td data-label="Priority">
                          <span className={`status-pill ${r.priorityLevel === 'Critical' ? 'rose' : r.priorityLevel === 'High' ? 'amber' : 'mint'}`}>
                            <Zap size={12} /> {r.priorityLevel || r.severity} ({r.priorityScore || 50}/100)
                          </span>
                        </td>
                        <td data-label="GPS & Address">
                          <div>{r.locationName}</div>
                          {Number.isFinite(parseFloat(r.lat)) && Number.isFinite(parseFloat(r.lng)) && (
                            <small style={{ color: '#2563EB', fontWeight: 700 }}>
                              {Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}
                            </small>
                          )}
                        </td>
                        <td data-label="Assigned / Suggested">
                          {r.assignedHelper ? (
                            <div>
                              <span className="status-pill mint" style={{ marginBottom: '3px' }}>Confirmed</span>
                              <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{r.assignedHelper.name}</div>
                            </div>
                          ) : r.matchedRescuer ? (
                            <div>
                              <span className="status-pill amber" style={{ marginBottom: '3px' }}>Suggested</span>
                              <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{r.matchedRescuer.name}</div>
                              {r.matchedRescuer.distanceKm !== null && (
                                <small style={{ color: '#2D6A4F', fontWeight: 700 }}>
                                  {r.matchedRescuer.distanceKm} km • ETA ~{r.matchedRescuer.etaMinutes}m
                                </small>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>No GPS / Unmatched</span>
                          )}
                        </td>
                        <td data-label="Assign Helper">
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <select
                              className="admin-select"
                              style={{ maxWidth: '175px', fontSize: '0.8rem', padding: '6px 8px' }}
                              value={selectedHelperId}
                              onChange={(e) => setAssignSelections(prev => ({ ...prev, [r.id]: e.target.value }))}
                              disabled={!isAdmin}
                            >
                              {helperOptions.map(opt => (
                                <option key={opt.helperId} value={opt.helperId}>
                                  {opt.name}{opt.distanceKm !== null ? ` (${opt.distanceKm} km)` : ''}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="admin-icon-btn approve"
                              disabled={!isAdmin}
                              onClick={() => handleAssignHelper(r.id, selectedHelperId)}
                            >
                              Assign
                            </button>
                          </div>
                        </td>
                        <td data-label="Status">
                          <select
                            className="admin-select"
                            aria-label={`Change status for ${r.title}`}
                            value={r.status}
                            disabled={!isAdmin}
                            onChange={(e) => handleRescueStatusChange(r.id, e.target.value)}
                          >
                            {RESCUE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </td>
                        <td data-label="Actions">
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="admin-icon-btn approve"
                              title="Re-match nearest rescuer"
                              onClick={() => handleRematchRescuer(r.id)}
                            >
                              <Ambulance size={14} /> Match
                            </button>
                            <button
                              type="button"
                              className="admin-icon-btn danger"
                              disabled={!isAdmin}
                              onClick={() => openConfirmDelete('rescue', r.id, r.title)}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* 2. DISPATCH SIGNALS & ASSIGNMENT HISTORY */}
        {activeTab === 'dispatches' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="dispatches-table-caption">
            <table className="admin-table">
              <caption id="dispatches-table-caption">Dispatch Signals & Rescue Tracking History</caption>
              <thead>
                <tr>
                  <th>Event Type</th>
                  <th>Helper / Facility</th>
                  <th>Location & Coordinates</th>
                  <th>Notes / Requested By</th>
                  <th>Time</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTracking.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No dispatch signals or GPS tracking events recorded yet.
                    </td>
                  </tr>
                ) : filteredTracking.map(t => (
                  <tr key={t.id}>
                    <th>
                      <span className={`status-pill ${t.eventType === 'dispatch_signal' ? 'rose' : t.eventType === 'assignment' ? 'mint' : 'lilac'}`}>
                        {t.eventType}
                      </span>
                    </th>
                    <td data-label="Helper">{t.helperName || '—'}</td>
                    <td data-label="Location">
                      <div>{t.address || 'GPS Checkpoint'}</div>
                      <small style={{ color: '#2563EB' }}>{Number(t.lat).toFixed(4)}, {Number(t.lng).toFixed(4)}</small>
                    </td>
                    <td data-label="Notes">
                      <div>{t.notes}</div>
                      <small style={{ color: 'var(--text-muted)' }}>By: {t.requestedBy}</small>
                    </td>
                    <td data-label="Time">{t.recordedAt ? new Date(t.recordedAt).toLocaleString() : '—'}</td>
                    <td data-label="Status">
                      <span className={`status-pill ${t.status === 'Confirmed' || t.status === 'Assigned' ? 'mint' : 'amber'}`}>
                        {t.status}
                      </span>
                    </td>
                    <td data-label="Action">
                      {t.eventType === 'dispatch_signal' && (
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="admin-icon-btn approve"
                            disabled={!isAdmin}
                            onClick={() => handleDispatchStatus(t.id, 'Confirmed')}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn danger"
                            disabled={!isAdmin}
                            onClick={() => handleDispatchStatus(t.id, 'Dismissed')}
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. HELPERS & HOSPITALS TABLE (Add / Edit / Deactivate / Delete) */}
        {activeTab === 'helpers' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="helpers-table-caption">
            <table className="admin-table">
              <caption id="helpers-table-caption">Registered Indian Animal Hospitals, Clinics, NGOs & Volunteers</caption>
              <thead>
                <tr>
                  <th>Name & Organisation</th>
                  <th>Category</th>
                  <th>City & Address</th>
                  <th>Contact & Hours</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredHelpers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No helpers match your search.
                    </td>
                  </tr>
                ) : filteredHelpers.map((h) => (
                  <tr key={h.id} style={{ opacity: h.isActive === false ? 0.6 : 1 }}>
                    <th>
                      <div>{h.name}</div>
                      <small style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                        {h.isVerified ? '✅ Verified Record' : 'Unverified'} • {h.lat?.toFixed(4)}, {h.lng?.toFixed(4)}
                      </small>
                    </th>
                    <td data-label="Category">
                      <span className="status-pill lilac">{h.type}</span>
                    </td>
                    <td data-label="Address">
                      <div>{h.address}</div>
                      {h.city && <small style={{ color: 'var(--text-muted)' }}>{h.city}, {h.state}</small>}
                    </td>
                    <td data-label="Contact & Hours">
                      <div>{h.phoneVerified && h.phone ? h.phone : 'Phone not verified'}</div>
                      <small style={{ color: h.hoursVerified ? '#2D6A4F' : 'var(--text-muted)' }}>
                        {h.hoursVerified ? h.operatingHours : 'Hours not verified'}
                      </small>
                    </td>
                    <td data-label="Status">
                      <span className={`status-pill ${h.isActive === false ? 'rose' : 'mint'}`}>
                        {h.isActive === false ? 'Deactivated' : 'Active'}
                      </span>
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          disabled={!isAdmin}
                          onClick={() => openEditHelperDialog(h)}
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          disabled={!isAdmin}
                          onClick={() => handleToggleHelperActive(h)}
                        >
                          <Power size={13} /> {h.isActive === false ? 'Activate' : 'Deactivate'}
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn danger"
                          disabled={!isAdmin}
                          onClick={() => openConfirmDelete('helper', h.id, h.name)}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 4. ADOPTION APPLICATIONS TABLE */}
        {activeTab === 'applications' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="apps-table-caption">
            <table className="admin-table">
              <caption id="apps-table-caption">Adoption Applications Review Table</caption>
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Pet</th>
                  <th>Contact</th>
                  <th>Housing & Other Pets</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {filteredApplications.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No adoption applications found.
                    </td>
                  </tr>
                ) : filteredApplications.map((a) => (
                  <tr key={a.id}>
                    <th>{a.applicantName}</th>
                    <td data-label="Pet">{a.petName} ({a.petSpecies || 'Pet'})</td>
                    <td data-label="Contact">
                      <div>{a.email}</div>
                      <small style={{ color: 'var(--text-muted)' }}>{a.phone}</small>
                    </td>
                    <td data-label="Housing">
                      <div>{a.housingType}</div>
                      <small style={{ color: 'var(--text-muted)' }}>Other pets: {a.hasOtherPets}</small>
                    </td>
                    <td data-label="Submitted">
                      {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString() : '—'}
                    </td>
                    <td data-label="Status">
                      <span className={`status-pill ${getAppPillClass(a.status)}`}>{a.status}</span>
                    </td>
                    <td data-label="Decision">
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="admin-icon-btn approve"
                          onClick={() => handleAppStatusChange(a.id, 'Approved')}
                          disabled={a.status === 'Approved'}
                        >
                          <CheckCircle2 size={14} /> Approve
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn danger"
                          onClick={() => handleAppStatusChange(a.id, 'Rejected')}
                          disabled={a.status === 'Rejected'}
                        >
                          <XCircle size={14} /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 5. ADOPTION PETS TABLE */}
        {activeTab === 'pets' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="pets-table-caption">
            <table className="admin-table">
              <caption id="pets-table-caption">Adoption Pets Directory Table</caption>
              <thead>
                <tr>
                  <th>Pet Name</th>
                  <th>Species & Breed</th>
                  <th>Age / Size</th>
                  <th>Medical</th>
                  <th>Urgency</th>
                  <th>Location</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPets.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No adoption pets match your search.
                    </td>
                  </tr>
                ) : filteredPets.map((p) => (
                  <tr key={p.id}>
                    <th>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {p.imageUrl && (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            style={{ width: '38px', height: '38px', borderRadius: '10px', objectFit: 'cover' }}
                          />
                        )}
                        <span>{p.name}</span>
                      </div>
                    </th>
                    <td data-label="Species">{p.species} • {p.breed}</td>
                    <td data-label="Age / Size">{p.age} • {p.size} ({p.gender})</td>
                    <td data-label="Medical">
                      {p.vaccinated ? 'Vaccinated' : 'Unvaccinated'} • {p.neutered ? 'Neutered' : 'Intact'}
                    </td>
                    <td data-label="Urgency">
                      <span className={`status-pill ${p.urgency === 'Urgent Foster' ? 'rose' : 'mint'}`}>
                        {p.urgency}
                      </span>
                    </td>
                    <td data-label="Location">{p.location}</td>
                    <td data-label="Actions">
                      <button
                        type="button"
                        className="admin-icon-btn danger"
                        onClick={() => openConfirmDelete('pet', p.id, p.name)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. VET CONSULTATIONS TABLE */}
        {activeTab === 'consultations' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="consult-table-caption">
            <table className="admin-table">
              <caption id="consult-table-caption">Veterinary Consultation Requests Table</caption>
              <thead>
                <tr>
                  <th>Pet & Owner</th>
                  <th>Animal</th>
                  <th>Symptoms</th>
                  <th>Preferred Time</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Update Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredConsultations.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No consultation requests found.
                    </td>
                  </tr>
                ) : filteredConsultations.map((c) => (
                  <tr key={c.id}>
                    <th>
                      <div>{c.petName}</div>
                      <small style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Owner: {c.petOwnerName}</small>
                    </th>
                    <td data-label="Animal">{c.animalType}</td>
                    <td data-label="Symptoms" style={{ maxWidth: '260px' }}>{c.symptomDescription}</td>
                    <td data-label="Preferred Time">{c.preferredTime}</td>
                    <td data-label="Phone">{c.phone}</td>
                    <td data-label="Status">
                      <span className={`status-pill ${getConsultPillClass(c.status)}`}>{c.status}</span>
                    </td>
                    <td data-label="Update Status">
                      <select
                        className="admin-select"
                        aria-label={`Update consultation status for ${c.petName}`}
                        value={c.status}
                        onChange={(e) => handleConsultStatusChange(c.id, e.target.value)}
                      >
                        {CONSULTATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 7. USERS TABLE */}
        {activeTab === 'users' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="users-table-caption">
            <table className="admin-table">
              <caption id="users-table-caption">Registered Users and Roles Table</caption>
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Verified</th>
                  <th>Joined</th>
                  <th>Role Control</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      No registered users found.
                    </td>
                  </tr>
                ) : filteredUsers.map((u) => {
                  const uid = u.id || u.uid;
                  const isSelf = currentUser && (currentUser.id === uid || currentUser.email === u.email);
                  return (
                    <tr key={uid || u.email}>
                      <th>{u.fullName || 'Member'} {isSelf && <small style={{ color: '#E07A5F' }}>(You)</small>}</th>
                      <td data-label="Email">{u.email}</td>
                      <td data-label="Role">
                        <span className={`status-pill ${u.role === 'admin' ? 'lilac' : 'mint'}`}>
                          {u.role || 'member'}
                        </span>
                      </td>
                      <td data-label="Verified">{u.isVerified || u.emailVerified ? 'Verified' : 'Pending'}</td>
                      <td data-label="Joined">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</td>
                      <td data-label="Role Control">
                        <button
                          type="button"
                          className="admin-icon-btn"
                          disabled={!isAdmin}
                          onClick={() => handleRoleToggle(u)}
                        >
                          Make {u.role === 'admin' ? 'Member' : 'Admin'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Native <dialog>: Add Pet Modal */}
      <dialog ref={addPetDialogRef} className="admin-dialog" aria-labelledby="add-pet-title">
        <div className="admin-dialog-header">
          <h3 id="add-pet-title" style={{ margin: 0, fontSize: '1.4rem' }}>🐾 Add Adoption Pet</h3>
          <button
            type="button"
            className="admin-icon-btn"
            aria-label="Close dialog"
            onClick={() => addPetDialogRef.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        <form className="admin-dialog-form" onSubmit={handleCreatePet}>
          <div className="admin-form-row">
            <label className="admin-field">
              Pet Name *
              <input
                required
                autoFocus
                className="admin-input"
                value={petForm.name}
                onChange={(e) => setPetForm({ ...petForm, name: e.target.value })}
                placeholder="e.g. Bella"
              />
            </label>
            <label className="admin-field">
              Species *
              <select
                className="admin-select"
                value={petForm.species}
                onChange={(e) => setPetForm({ ...petForm, species: e.target.value })}
              >
                <option value="Dog">Dog</option>
                <option value="Cat">Cat</option>
                <option value="Rabbit">Rabbit</option>
                <option value="Bird">Bird</option>
                <option value="Other">Other</option>
              </select>
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Breed
              <input
                className="admin-input"
                value={petForm.breed}
                onChange={(e) => setPetForm({ ...petForm, breed: e.target.value })}
                placeholder="e.g. Indian Pariah / Indie"
              />
            </label>
            <label className="admin-field">
              Age
              <input
                className="admin-input"
                value={petForm.age}
                onChange={(e) => setPetForm({ ...petForm, age: e.target.value })}
                placeholder="e.g. 2 years"
              />
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Gender
              <select
                className="admin-select"
                value={petForm.gender}
                onChange={(e) => setPetForm({ ...petForm, gender: e.target.value })}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </label>
            <label className="admin-field">
              Size
              <select
                className="admin-select"
                value={petForm.size}
                onChange={(e) => setPetForm({ ...petForm, size: e.target.value })}
              >
                <option value="Small">Small</option>
                <option value="Medium">Medium</option>
                <option value="Large">Large</option>
              </select>
            </label>
            <label className="admin-field">
              Urgency
              <select
                className="admin-select"
                value={petForm.urgency}
                onChange={(e) => setPetForm({ ...petForm, urgency: e.target.value })}
              >
                <option value="Normal">Normal</option>
                <option value="Urgent Foster">Urgent Foster</option>
              </select>
            </label>
          </div>

          <label className="admin-field">
            Shelter Location
            <input
              className="admin-input"
              value={petForm.location}
              onChange={(e) => setPetForm({ ...petForm, location: e.target.value })}
            />
          </label>

          <label className="admin-field">
            Photo URL (optional)
            <input
              type="url"
              className="admin-input"
              value={petForm.imageUrl}
              onChange={(e) => setPetForm({ ...petForm, imageUrl: e.target.value })}
              placeholder="https://images.unsplash.com/..."
            />
          </label>

          <label className="admin-field">
            Description
            <textarea
              rows={3}
              className="admin-textarea"
              value={petForm.description}
              onChange={(e) => setPetForm({ ...petForm, description: e.target.value })}
              placeholder="Temperament, medical history, and ideal home..."
            />
          </label>

          <div style={{ display: 'flex', gap: '20px', fontSize: '0.88rem', fontWeight: 700 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={petForm.vaccinated}
                onChange={(e) => setPetForm({ ...petForm, vaccinated: e.target.checked })}
              />
              Vaccinated
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={petForm.neutered}
                onChange={(e) => setPetForm({ ...petForm, neutered: e.target.checked })}
              />
              Neutered / Spayed
            </label>
          </div>

          <div className="admin-dialog-actions">
            <button type="button" className="btn-pastel-outline" onClick={() => addPetDialogRef.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn-pastel-mint">
              Save Pet Listing
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Add / Edit Helper Modal */}
      <dialog ref={addHelperDialogRef} className="admin-dialog" aria-labelledby="add-helper-title">
        <div className="admin-dialog-header">
          <h3 id="add-helper-title" style={{ margin: 0, fontSize: '1.4rem' }}>
            {editingHelperId ? '✏️ Edit Helper / Hospital' : '📍 Add Helper / Vet Facility'}
          </h3>
          <button
            type="button"
            className="admin-icon-btn"
            aria-label="Close dialog"
            onClick={() => addHelperDialogRef.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        <form className="admin-dialog-form" onSubmit={handleSaveHelper}>
          <div className="admin-form-row">
            <label className="admin-field">
              Facility / Helper Name *
              <input
                required
                autoFocus
                className="admin-input"
                value={helperForm.name}
                onChange={(e) => setHelperForm({ ...helperForm, name: e.target.value })}
                placeholder="e.g. Indiranagar Pet Hospital"
              />
            </label>
            <label className="admin-field">
              Category *
              <select
                className="admin-select"
                value={helperForm.type}
                onChange={(e) => setHelperForm({ ...helperForm, type: e.target.value })}
              >
                <option value="Hospital">Hospital</option>
                <option value="Clinic">Clinic</option>
                <option value="Ambulance">Ambulance</option>
                <option value="NGO">NGO</option>
                <option value="Rescue">Rescue Organisation</option>
                <option value="Volunteer">Volunteer</option>
              </select>
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Organisation Name
              <input
                className="admin-input"
                value={helperForm.organization}
                onChange={(e) => setHelperForm({ ...helperForm, organization: e.target.value })}
                placeholder="e.g. CUPA / Blue Cross"
              />
            </label>
            <label className="admin-field">
              City *
              <input
                required
                className="admin-input"
                value={helperForm.city}
                onChange={(e) => setHelperForm({ ...helperForm, city: e.target.value })}
                placeholder="e.g. Bengaluru"
              />
            </label>
          </div>

          <label className="admin-field">
            Full Street Address *
            <input
              required
              className="admin-input"
              value={helperForm.address}
              onChange={(e) => setHelperForm({ ...helperForm, address: e.target.value })}
              placeholder="Complete verified street address in India"
            />
          </label>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="admin-icon-btn"
              onClick={handleLookupHelperCoords}
              disabled={lookingUpCoords}
            >
              <Search size={13} /> {lookingUpCoords ? 'Looking up...' : 'Lookup Coordinates from Address'}
            </button>
          </div>

          {lookupResults.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {lookupResults.slice(0, 3).map(res => (
                <button
                  key={res.placeId}
                  type="button"
                  onClick={() => {
                    setHelperForm(prev => ({
                      ...prev,
                      lat: String(res.lat),
                      lng: String(res.lng),
                      city: prev.city || res.city,
                      state: prev.state || res.state,
                      pincode: prev.pincode || res.pincode
                    }));
                    setLookupResults([]);
                  }}
                  style={{ textAlign: 'left', padding: '6px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#FAF6F0', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  📍 {res.displayName} ({res.lat.toFixed(4)}, {res.lng.toFixed(4)})
                </button>
              ))}
            </div>
          )}

          <div className="admin-form-row">
            <label className="admin-field">
              Latitude *
              <input
                required
                type="number"
                step="any"
                className="admin-input"
                value={helperForm.lat}
                onChange={(e) => setHelperForm({ ...helperForm, lat: e.target.value })}
                placeholder="e.g. 12.9716"
              />
            </label>
            <label className="admin-field">
              Longitude *
              <input
                required
                type="number"
                step="any"
                className="admin-input"
                value={helperForm.lng}
                onChange={(e) => setHelperForm({ ...helperForm, lng: e.target.value })}
                placeholder="e.g. 77.5946"
              />
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Verified Phone
              <input
                className="admin-input"
                value={helperForm.phone}
                onChange={(e) => setHelperForm({ ...helperForm, phone: e.target.value })}
                placeholder="+91 ..."
              />
            </label>
            <label className="admin-field">
              Official Website
              <input
                type="url"
                className="admin-input"
                value={helperForm.website}
                onChange={(e) => setHelperForm({ ...helperForm, website: e.target.value })}
                placeholder="https://..."
              />
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Verified Operating Hours
              <input
                className="admin-input"
                value={helperForm.operatingHours}
                onChange={(e) => setHelperForm({ ...helperForm, operatingHours: e.target.value })}
                placeholder="e.g. 9:00 AM – 8:00 PM"
              />
            </label>
            <label className="admin-field">
              Services (comma-separated)
              <input
                className="admin-input"
                value={helperForm.services}
                onChange={(e) => setHelperForm({ ...helperForm, services: e.target.value })}
              />
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '0.84rem', fontWeight: 700 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={helperForm.isVerified}
                onChange={(e) => setHelperForm({ ...helperForm, isVerified: e.target.checked })}
              />
              Verified Organisation
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={helperForm.phoneVerified}
                onChange={(e) => setHelperForm({ ...helperForm, phoneVerified: e.target.checked })}
              />
              Phone Verified
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={helperForm.hoursVerified}
                onChange={(e) => setHelperForm({ ...helperForm, hoursVerified: e.target.checked })}
              />
              Hours Verified
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={helperForm.available247}
                onChange={(e) => setHelperForm({ ...helperForm, available247: e.target.checked })}
              />
              Verified 24/7
            </label>
          </div>

          <div className="admin-dialog-actions">
            <button type="button" className="btn-pastel-outline" onClick={() => addHelperDialogRef.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn-pastel-amber">
              {editingHelperId ? 'Update Helper' : 'Save Helper'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Destructive Action Confirmation */}
      <dialog ref={confirmDialogRef} className="admin-dialog" aria-labelledby="confirm-delete-title">
        <h3 id="confirm-delete-title" style={{ margin: '0 0 10px 0', fontSize: '1.3rem' }}>
          Confirm Removal
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', margin: 0 }}>
          Are you sure you want to remove <strong>{confirmTarget?.label}</strong>? This action cannot be undone.
        </p>
        <div className="admin-dialog-actions">
          <button
            type="button"
            autoFocus
            className="btn-pastel-outline"
            onClick={() => {
              confirmDialogRef.current?.close();
              setConfirmTarget(null);
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-pastel-primary"
            style={{ background: '#FFE5E5', color: '#A4161A' }}
            onClick={handleConfirmDelete}
          >
            <Trash2 size={16} /> Delete
          </button>
        </div>
      </dialog>

      {/* Toast Notification */}
      {toast && (
        <div className="admin-toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} color="#74C69D" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
