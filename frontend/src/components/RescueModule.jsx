import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  MapPin,
  CheckCircle,
  PlusCircle,
  Search,
  Zap,
  Ambulance,
  Navigation,
  ArrowUpDown
} from 'lucide-react';

const RESCUE_STATUSES = [
  'Reported',
  'Assigned',
  'Rescuer On The Way',
  'Animal Rescued',
  'Treatment In Progress',
  'Resolved'
];

const SYMPTOM_FILTERS = [
  { label: 'All Symptoms', value: 'All' },
  { label: 'Bleeding', value: 'bleed' },
  { label: 'Fracture / Limping', value: 'limp' },
  { label: 'Hit by Vehicle', value: 'car' },
  { label: 'Breathing', value: 'breath' },
  { label: 'Wound / Injury', value: 'wound' },
  { label: 'Dehydration / Weak', value: 'weak' }
];

export default function RescueModule({ rescues = [], onOpenRescueModal }) {
  const [filterSeverity, setFilterSeverity] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [symptomFilter, setSymptomFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('priority'); // 'priority' | 'newest'

  const filteredRescues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sym = symptomFilter.toLowerCase();

    const list = rescues.filter((r) => {
      const matchesSeverity =
        filterSeverity === 'All' || (r.severity || '').toLowerCase() === filterSeverity.toLowerCase();

      const matchesStatus =
        filterStatus === 'All' || (r.status || 'Reported').toLowerCase() === filterStatus.toLowerCase();

      const matchesSymptom =
        symptomFilter === 'All' ||
        (r.detectedSymptoms || []).some((ds) => ds.toLowerCase().includes(sym)) ||
        (r.description || '').toLowerCase().includes(sym) ||
        (r.title || '').toLowerCase().includes(sym);

      const matchesQuery =
        !q ||
        (r.title || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (r.animalType || '').toLowerCase().includes(q) ||
        (r.breed || '').toLowerCase().includes(q) ||
        (r.locationName || '').toLowerCase().includes(q) ||
        (r.matchedRescuer?.name || '').toLowerCase().includes(q) ||
        (r.detectedSymptoms || []).some((ds) => ds.toLowerCase().includes(q));

      return matchesSeverity && matchesStatus && matchesSymptom && matchesQuery;
    });

    if (sortBy === 'priority') {
      return [...list].sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));
    }
    return list;
  }, [rescues, filterSeverity, filterStatus, symptomFilter, searchQuery, sortBy]);

  const getPriorityBadge = (item) => {
    const score = item.priorityScore ?? 50;
    const level = item.priorityLevel || (score >= 75 ? 'Critical' : score >= 55 ? 'High' : 'Moderate');
    if (level === 'Critical') {
      return <span className="badge-pastel-urgent">⚡ Critical • {score}/100</span>;
    }
    if (level === 'High') {
      return <span className="badge-pastel-peach">🚨 High • {score}/100</span>;
    }
    return <span className="badge-pastel-mint">💚 {level} • {score}/100</span>;
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Resolved':
        return <span style={{ background: '#D8F3DC', color: '#1B4332', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>🎉 Resolved</span>;
      case 'Treatment In Progress':
        return <span style={{ background: '#E8DEF8', color: '#4A148C', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>🩺 Treatment In Progress</span>;
      case 'Animal Rescued':
        return <span style={{ background: '#DBEAFE', color: '#1E40AF', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>🐾 Animal Rescued</span>;
      case 'Rescuer On The Way':
        return <span style={{ background: '#FFF1C5', color: '#5C4000', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>🚑 Rescuer On The Way</span>;
      case 'Assigned':
        return <span style={{ background: '#FEF3C7', color: '#78350F', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>✅ Assigned</span>;
      default:
        return <span style={{ background: '#FFE5D9', color: '#7A3B2E', padding: '4px 12px', borderRadius: '20px', fontWeight: 700, fontSize: '0.8rem' }}>📌 Reported</span>;
    }
  };

  return (
    <section style={{ padding: '20px 0 40px 0' }}>
      <div className="container">
        {/* Module Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge-pastel-peach">🚨 Emergency Rescue Hub</span>
              <span className="badge-pastel-lilac"><Zap size={13} /> GPS + Priority Triage Active</span>
              <span style={{ fontSize: '0.85rem', color: '#5C677D' }}>{rescues.length} Total Cases</span>
            </div>
            <h2 style={{ fontSize: '2rem', marginTop: '6px', margin: 0 }}>Cure & Save Injured Animals</h2>
            <p style={{ color: '#5C677D', fontSize: '0.95rem' }}>
              Report injured animals with real-time GPS coordinates, check live rescue status, and view nearest suggested responders.
            </p>
          </div>

          <button className="btn-pastel-primary" onClick={onOpenRescueModal}>
            <PlusCircle size={20} />
            <span>Report Injured Animal</span>
          </button>
        </div>

        {/* Smart Search & Priority Sort Bar */}
        <div style={{
          background: '#FFFFFF',
          padding: '16px',
          borderRadius: '20px',
          boxShadow: 'var(--shadow-soft)',
          border: '1px solid rgba(255, 202, 212, 0.45)',
          marginBottom: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ position: 'relative', flex: '1 1 280px', display: 'flex', alignItems: 'center' }}>
              <Search size={17} color="#8D99AE" style={{ position: 'absolute', left: '14px' }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Smart Search: animal, symptom, landmark, or matched clinic..."
                aria-label="Smart search rescue cases"
                style={{
                  width: '100%',
                  padding: '10px 14px 10px 40px',
                  borderRadius: '14px',
                  border: '1.5px solid #EAEAEA',
                  fontSize: '0.92rem',
                  outline: 'none'
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label="Filter by rescue status"
                style={{
                  padding: '9px 14px',
                  borderRadius: '12px',
                  border: '1.5px solid #EAEAEA',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  background: '#FAF6F0',
                  color: '#2B2D42'
                }}
              >
                <option value="All">All Rescue Statuses</option>
                {RESCUE_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
              </select>

              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.84rem', fontWeight: 700, color: '#5C677D' }}>
                <ArrowUpDown size={15} /> Sort:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort rescue cases"
                style={{
                  padding: '9px 14px',
                  borderRadius: '12px',
                  border: '1.5px solid #EAEAEA',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  background: '#FAF6F0',
                  color: '#2B2D42'
                }}
              >
                <option value="priority">Predicted Priority (Critical First)</option>
                <option value="newest">Most Recently Reported</option>
              </select>
            </div>
          </div>

          {/* Symptom Filter Chips */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#8D99AE', textTransform: 'uppercase' }}>
              Symptom Filter:
            </span>
            {SYMPTOM_FILTERS.map((sf) => (
              <button
                key={sf.value}
                type="button"
                onClick={() => setSymptomFilter(sf.value)}
                style={{
                  border: 'none',
                  background: symptomFilter === sf.value ? '#E8DEF8' : '#FAF6F0',
                  color: symptomFilter === sf.value ? '#4A148C' : '#5C677D',
                  padding: '6px 13px',
                  borderRadius: '999px',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer'
                }}
              >
                {sf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Severity Filter Pills */}
        <div style={{ display: 'flex', gap: '10px', marginBottom: '24px', flexWrap: 'wrap' }}>
          {['All', 'Critical', 'High', 'Medium', 'Low'].map(sev => (
            <button
              key={sev}
              type="button"
              onClick={() => setFilterSeverity(sev)}
              style={{
                border: 'none',
                background: filterSeverity === sev ? '#FFCAD4' : '#FFFFFF',
                color: filterSeverity === sev ? '#4A2E35' : '#5C677D',
                padding: '8px 18px',
                borderRadius: '30px',
                fontWeight: filterSeverity === sev ? 700 : 600,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                transition: 'all 0.2s ease'
              }}
            >
              {sev === 'All' ? 'All Rescue Cases' : `${sev} Severity`}
            </button>
          ))}
        </div>

        {/* Rescue Cases Cards */}
        <div className="grid-cards">
          {filteredRescues.length === 0 ? (
            <div className="card-pastel" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px' }}>
              <p style={{ color: '#5C677D', fontWeight: 700, margin: 0 }}>
                No rescue cases match your search or filter. Click "Report Injured Animal" to log a new rescue with GPS.
              </p>
            </div>
          ) : filteredRescues.map(item => {
            const currentStageIdx = Math.max(0, RESCUE_STATUSES.indexOf(item.status || 'Reported'));
            return (
              <div key={item.id} className="card-pastel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  {/* Photo & Badges */}
                  <div style={{ position: 'relative', height: '180px', borderRadius: '16px', overflow: 'hidden', marginBottom: '14px' }}>
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <div style={{ position: 'absolute', top: '12px', left: '12px', display: 'flex', gap: '6px' }}>
                      {getPriorityBadge(item)}
                    </div>
                    <div style={{ position: 'absolute', bottom: '12px', right: '12px' }}>
                      {getStatusBadge(item.status)}
                    </div>
                  </div>

                  {/* Title & Info */}
                  <h3 style={{ fontSize: '1.22rem', marginBottom: '6px' }}>{item.title}</h3>
                  <p style={{ fontSize: '0.9rem', color: '#5C677D', marginBottom: '10px' }}>
                    {item.description}
                  </p>

                  {/* 6-Stage Status Progression Bar */}
                  <div style={{ background: '#F8FAFC', borderRadius: '12px', padding: '8px 10px', marginBottom: '12px', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', gap: '4px', marginBottom: '5px' }}>
                      {RESCUE_STATUSES.map((st, idx) => (
                        <div
                          key={st}
                          title={st}
                          style={{
                            flex: 1,
                            height: '6px',
                            borderRadius: '999px',
                            background: idx <= currentStageIdx ? '#52B788' : '#E2E8F0'
                          }}
                        />
                      ))}
                    </div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1B4332' }}>
                      Stage {currentStageIdx + 1}/6: {item.status}
                    </div>
                  </div>

                  {/* Detected Symptoms */}
                  {item.detectedSymptoms?.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                      {item.detectedSymptoms.map((sym) => (
                        <span key={sym} style={{ background: '#FFF0F3', color: '#7A3B2E', padding: '2px 9px', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 700, border: '1px solid #FFCAD4' }}>
                          {sym}
                        </span>
                      ))}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.85rem', color: '#5C677D', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <MapPin size={16} color="#E07A5F" />
                      <span><strong>Location:</strong> {item.locationName}</span>
                    </div>
                    {Number.isFinite(parseFloat(item.lat)) && Number.isFinite(parseFloat(item.lng)) && (
                      <div style={{ fontSize: '0.78rem', color: '#2563EB', fontWeight: 700 }}>
                        GPS: {Number(item.lat).toFixed(4)}° N, {Number(item.lng).toFixed(4)}° E
                        {item.locationConfirmed ? ' (Confirmed)' : ''}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Clock size={16} color="#74C69D" />
                      <span><strong>Reported:</strong> {new Date(item.reportedAt).toLocaleDateString()} by {item.reporterName}</span>
                    </div>
                  </div>

                  {/* Assigned or Suggested Helper */}
                  {item.matchedRescuer && (
                    <div style={{
                      background: item.assignmentStatus === 'Assigned' ? '#E8F8F0' : '#FFFBEB',
                      border: `1px solid ${item.assignmentStatus === 'Assigned' ? '#B7E4C7' : '#FDE68A'}`,
                      borderRadius: '14px',
                      padding: '10px 12px',
                      marginBottom: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap'
                    }}>
                      <div style={{ fontSize: '0.82rem', color: '#1B4332' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800 }}>
                          <Ambulance size={15} color="#2D6A4F" />
                          <span>
                            {item.assignmentStatus === 'Assigned' ? 'Assigned Helper:' : 'Suggested Match (Pending Confirmation):'}{' '}
                            {item.matchedRescuer.name}
                          </span>
                        </div>
                        {item.matchedRescuer.distanceKm !== null && (
                          <div style={{ fontSize: '0.76rem', color: '#2D6A4F' }}>
                            {item.matchedRescuer.distanceKm} km away • ETA ~{item.matchedRescuer.etaMinutes} min
                          </div>
                        )}
                      </div>
                      <Link
                        to={`/helpers?rescueId=${item.id}`}
                        style={{
                          textDecoration: 'none',
                          background: '#FFFFFF',
                          color: '#1B4332',
                          padding: '5px 10px',
                          borderRadius: '10px',
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          border: '1px solid #95D5B2'
                        }}
                      >
                        <Navigation size={12} /> Track Live
                      </Link>
                    </div>
                  )}
                </div>

                {/* Recovery Status Progress Timeline */}
                <div style={{ background: '#FAF6F0', padding: '12px 14px', borderRadius: '14px', border: '1px solid #FFE5D9' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#5C677D', marginBottom: '8px' }}>
                    Rescue & Healing Timeline
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(item.timeline || []).map((step, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem' }}>
                        <CheckCircle size={14} color="#52B788" style={{ marginTop: '2px', flexShrink: 0 }} />
                        <div>
                          <strong style={{ color: '#2B2D42' }}>{step.status}</strong>{' '}
                          <span style={{ color: '#8D99AE', fontSize: '0.75rem' }}>({step.time})</span>
                          <div style={{ color: '#5C677D', fontSize: '0.78rem' }}>{step.note}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
