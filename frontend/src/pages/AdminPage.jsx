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
  Ambulance
} from 'lucide-react';
import {
  fetchAdminOverview,
  updateRescueStatus,
  deleteRescueCase,
  createAdoptionPet,
  deleteAdoptionPet,
  updateApplicationStatus,
  updateConsultationStatus,
  createHelper,
  deleteHelper,
  updateUserRole,
  rematchRescueHelper
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import './AdminPage.css';

const RESCUE_STATUSES = ['Reported', 'Dispatched', 'Under Vet Care', 'Recovered'];
const APPLICATION_STATUSES = ['Pending Review', 'Approved', 'Rejected'];
const CONSULTATION_STATUSES = ['Assigned to Vet', 'In Progress', 'Completed', 'Cancelled'];

const TABS = [
  { id: 'rescues', label: 'Rescue Cases', icon: ShieldAlert },
  { id: 'applications', label: 'Adoption Apps', icon: FileText },
  { id: 'pets', label: 'Adoption Pets', icon: Heart },
  { id: 'consultations', label: 'Vet Consultations', icon: Stethoscope },
  { id: 'helpers', label: 'Helpers & Clinics', icon: MapPin },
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
  name: '',
  type: 'Vet Clinic',
  role: 'Emergency Veterinarian',
  address: '',
  phone: '',
  services: 'Emergency Care, Surgery, Vaccination',
  lat: '40.7580',
  lng: '-73.9855',
  available247: true
};

function getRescuePillClass(status) {
  if (status === 'Recovered') return 'mint';
  if (status === 'Under Vet Care') return 'lilac';
  if (status === 'Dispatched') return 'amber';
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
  const [activeTab, setActiveTab] = useState('rescues');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [toast, setToast] = useState(null);

  // Forms & Confirmation Dialog State
  const [petForm, setPetForm] = useState(INITIAL_PET_FORM);
  const [helperForm, setHelperForm] = useState(INITIAL_HELPER_FORM);
  const [confirmTarget, setConfirmTarget] = useState(null);

  // Native <dialog> refs (Modern Web Guidance)
  const addPetDialogRef = useRef(null);
  const addHelperDialogRef = useRef(null);
  const confirmDialogRef = useRef(null);
  const tabRefs = useRef([]);

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3200);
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

  const handleRematchRescuer = async (id) => {
    try {
      const res = await rematchRescueHelper(id);
      showToast(`Matched ${res.rescue?.matchedRescuer?.name || 'nearest rescuer'}`);
      await loadOverview();
      onDataChanged?.();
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

  const handleCreateHelper = async (e) => {
    e.preventDefault();
    try {
      await createHelper(helperForm);
      showToast(`${helperForm.name} added to helper network!`);
      setHelperForm(INITIAL_HELPER_FORM);
      addHelperDialogRef.current?.close();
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
  const users = overview?.users || [];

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
    applications: applications.length,
    pets: adoptions.length,
    consultations: consultations.length,
    helpers: helpers.length,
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
          </div>
          <h2 style={{ fontSize: '2.1rem', margin: 0 }}>PawsCare Operations & Management</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginTop: '4px' }}>
            Manage live rescue dispatches, adoption applications, shelter pets, vet consultations, helpers, and user roles.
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
            onClick={() => addHelperDialogRef.current?.showModal()}
          >
            <Plus size={17} /> Add Helper / Clinic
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
            <span className="admin-kpi-label">Vet Consults</span>
            <span className="admin-kpi-icon" style={{ background: '#E8DEF8', color: '#4A148C' }}>
              <Stethoscope size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalConsultations ?? 0}</div>
          <div className="admin-kpi-sub">{stats.openConsultations ?? 0} open requests</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Helper Network</span>
            <span className="admin-kpi-icon" style={{ background: '#E0F2FE', color: '#0369A1' }}>
              <MapPin size={19} />
            </span>
          </div>
          <div className="admin-kpi-value">{stats.totalHelpers ?? 0}</div>
          <div className="admin-kpi-sub">{stats.helpers247 ?? 0} open 24/7</div>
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
              activeTab === 'applications' ? filteredApplications.length :
              activeTab === 'pets' ? filteredPets.length :
              activeTab === 'consultations' ? filteredConsultations.length :
              activeTab === 'helpers' ? filteredHelpers.length :
              filteredUsers.length
            } records
          </span>
        </div>

        {/* 1. RESCUE CASES TABLE */}
        {activeTab === 'rescues' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="rescues-table-caption">
            <table className="admin-table">
              <caption id="rescues-table-caption">Rescue Cases Management Table</caption>
              <thead>
                <tr>
                  <th>Case Title</th>
                  <th>Predicted Priority</th>
                  <th>Location</th>
                  <th>Matched Rescuer</th>
                  <th>Status</th>
                  <th>Update Status</th>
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
                ) : filteredRescues.map((r) => (
                  <tr key={r.id}>
                    <th>
                      <div>{r.title}</div>
                      <small style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                        {r.animalType} ({r.breed || 'Unknown'})
                      </small>
                    </th>
                    <td data-label="Predicted Priority">
                      <span className={`status-pill ${r.priorityLevel === 'Critical' ? 'rose' : r.priorityLevel === 'High' ? 'amber' : 'mint'}`}>
                        <Zap size={12} /> {r.priorityLevel || r.severity} ({r.priorityScore || 50}/100)
                      </span>
                      {r.detectedSymptoms?.length > 0 && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {r.detectedSymptoms.slice(0, 2).join(', ')}
                        </div>
                      )}
                    </td>
                    <td data-label="Location">{r.locationName}</td>
                    <td data-label="Matched Rescuer">
                      {r.matchedRescuer ? (
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{r.matchedRescuer.name}</div>
                          <small style={{ color: '#2D6A4F', fontWeight: 700 }}>
                            {r.matchedRescuer.distanceKm} km • ETA ~{r.matchedRescuer.etaMinutes}m
                          </small>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Unmatched</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span className={`status-pill ${getRescuePillClass(r.status)}`}>{r.status}</span>
                    </td>
                    <td data-label="Update Status">
                      <select
                        className="admin-select"
                        aria-label={`Change status for ${r.title}`}
                        value={r.status}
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
                          title="Auto-match nearest rescuer"
                          onClick={() => handleRematchRescuer(r.id)}
                        >
                          <Ambulance size={14} /> Match
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn danger"
                          onClick={() => openConfirmDelete('rescue', r.id, r.title)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. ADOPTION APPLICATIONS TABLE */}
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

        {/* 3. ADOPTION PETS TABLE */}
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

        {/* 4. VET CONSULTATIONS TABLE */}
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

        {/* 5. HELPERS & CLINICS TABLE */}
        {activeTab === 'helpers' && (
          <div className="admin-table-wrapper" tabIndex={0} role="region" aria-labelledby="helpers-table-caption">
            <table className="admin-table">
              <caption id="helpers-table-caption">Helpers, Clinics and Ambulances Table</caption>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Address</th>
                  <th>Phone</th>
                  <th>Availability</th>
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
                  <tr key={h.id}>
                    <th>{h.name}</th>
                    <td data-label="Type">
                      <span className="status-pill lilac">{h.type}</span>
                    </td>
                    <td data-label="Address">{h.address}</td>
                    <td data-label="Phone">{h.phone}</td>
                    <td data-label="Availability">
                      <span className={`status-pill ${h.available247 ? 'mint' : 'amber'}`}>
                        {h.available247 ? '24/7 Emergency' : 'Standard Hours'}
                      </span>
                    </td>
                    <td data-label="Actions">
                      <button
                        type="button"
                        className="admin-icon-btn danger"
                        onClick={() => openConfirmDelete('helper', h.id, h.name)}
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

        {/* 6. USERS TABLE */}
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
                placeholder="e.g. Golden Retriever"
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

      {/* Native <dialog>: Add Helper Modal */}
      <dialog ref={addHelperDialogRef} className="admin-dialog" aria-labelledby="add-helper-title">
        <div className="admin-dialog-header">
          <h3 id="add-helper-title" style={{ margin: 0, fontSize: '1.4rem' }}>📍 Add Helper / Vet Clinic</h3>
          <button
            type="button"
            className="admin-icon-btn"
            aria-label="Close dialog"
            onClick={() => addHelperDialogRef.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        <form className="admin-dialog-form" onSubmit={handleCreateHelper}>
          <div className="admin-form-row">
            <label className="admin-field">
              Facility / Helper Name *
              <input
                required
                autoFocus
                className="admin-input"
                value={helperForm.name}
                onChange={(e) => setHelperForm({ ...helperForm, name: e.target.value })}
                placeholder="e.g. Happy Paws Vet Clinic"
              />
            </label>
            <label className="admin-field">
              Type *
              <select
                className="admin-select"
                value={helperForm.type}
                onChange={(e) => setHelperForm({ ...helperForm, type: e.target.value })}
              >
                <option value="Vet Clinic">Vet Clinic</option>
                <option value="Rescue Ambulance">Rescue Ambulance</option>
                <option value="Animal Shelter">Animal Shelter</option>
                <option value="Volunteer Responder">Volunteer Responder</option>
              </select>
            </label>
          </div>

          <label className="admin-field">
            Address *
            <input
              required
              className="admin-input"
              value={helperForm.address}
              onChange={(e) => setHelperForm({ ...helperForm, address: e.target.value })}
              placeholder="e.g. 245 Oak Street, Downtown"
            />
          </label>

          <div className="admin-form-row">
            <label className="admin-field">
              Phone
              <input
                className="admin-input"
                value={helperForm.phone}
                onChange={(e) => setHelperForm({ ...helperForm, phone: e.target.value })}
                placeholder="+1 (555) 234-5678"
              />
            </label>
            <label className="admin-field">
              Role / Specialty
              <input
                className="admin-input"
                value={helperForm.role}
                onChange={(e) => setHelperForm({ ...helperForm, role: e.target.value })}
              />
            </label>
          </div>

          <div className="admin-form-row">
            <label className="admin-field">
              Latitude
              <input
                type="number"
                step="any"
                className="admin-input"
                value={helperForm.lat}
                onChange={(e) => setHelperForm({ ...helperForm, lat: e.target.value })}
              />
            </label>
            <label className="admin-field">
              Longitude
              <input
                type="number"
                step="any"
                className="admin-input"
                value={helperForm.lng}
                onChange={(e) => setHelperForm({ ...helperForm, lng: e.target.value })}
              />
            </label>
          </div>

          <label className="admin-field">
            Services (comma-separated)
            <input
              className="admin-input"
              value={helperForm.services}
              onChange={(e) => setHelperForm({ ...helperForm, services: e.target.value })}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={helperForm.available247}
              onChange={(e) => setHelperForm({ ...helperForm, available247: e.target.checked })}
            />
            Available 24/7 for Emergency Rescue
          </label>

          <div className="admin-dialog-actions">
            <button type="button" className="btn-pastel-outline" onClick={() => addHelperDialogRef.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn-pastel-amber">
              Add Helper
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

