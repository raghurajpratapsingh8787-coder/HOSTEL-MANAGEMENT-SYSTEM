import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Building2, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../lib/api';
import type { HostelItem } from '../types/hostel';
import {
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  primaryBtnCls,
  secondaryBtnCls,
  SkeletonRows,
  StatusText,
} from '../components/ui/Primitives';

interface WardenOption {
  id: string;
  fullName: string;
  email: string;
}

export function HostelsPage() {
  const { user, pushToast } = useAuth();
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [wardens, setWardens] = useState<WardenOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [bldModalHostel, setBldModalHostel] = useState<HostelItem | null>(null);
  const [floorModalHostel, setFloorModalHostel] = useState<HostelItem | null>(null);

  // Hostel form state
  const [hForm, setHForm] = useState({
    name: '',
    code: '',
    type: 'UNDERGRADUATE',
    address: '',
    genderEligibility: 'CO_ED',
    wardenId: '',
    contactPhone: '',
    contactEmail: '',
  });
  const [bForm, setBForm] = useState({ name: '', code: '', floorsCount: 2 });
  const [fForm, setFForm] = useState({ buildingId: '', floorNumber: 3, label: 'Third Floor' });
  const [submitting, setSubmitting] = useState(false);

  const loadHostels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ hostels: HostelItem[]; wardens: WardenOption[] }>('/api/hostels');
      setHostels(res.hostels);
      setWardens(res.wardens || []);
    } catch (err) {
      pushToast({ title: 'Failed to load hostels', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadHostels();
  }, [loadHostels]);

  const handleCreateHostel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/hostels', {
        method: 'POST',
        body: { ...hForm, wardenId: hForm.wardenId || null },
      });
      pushToast({ title: 'Hostel created', description: `${hForm.name} is now active.`, variant: 'success' });
      setCreateOpen(false);
      setHForm({ name: '', code: '', type: 'UNDERGRADUATE', address: '', genderEligibility: 'CO_ED', wardenId: '', contactPhone: '', contactEmail: '' });
      loadHostels();
    } catch (err) {
      pushToast({ title: 'Could not create hostel', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignWarden = async (hostelId: string, wardenId: string) => {
    try {
      await apiRequest(`/api/hostels/${hostelId}`, {
        method: 'PATCH',
        body: { wardenId: wardenId || null },
      });
      pushToast({ title: 'Warden updated', variant: 'success' });
      loadHostels();
    } catch (err) {
      pushToast({ title: 'Assignment failed', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleCreateBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bldModalHostel) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/hostels/buildings', {
        method: 'POST',
        body: { hostelId: bldModalHostel.id, ...bForm },
      });
      pushToast({ title: 'Building added', description: `${bForm.name} added to ${bldModalHostel.name}.`, variant: 'success' });
      setBldModalHostel(null);
      setBForm({ name: '', code: '', floorsCount: 2 });
      loadHostels();
    } catch (err) {
      pushToast({ title: 'Error adding building', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!floorModalHostel) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/hostels/floors', {
        method: 'POST',
        body: { hostelId: floorModalHostel.id, ...fForm },
      });
      pushToast({ title: 'Floor added', variant: 'success' });
      setFloorModalHostel(null);
      loadHostels();
    } catch (err) {
      pushToast({ title: 'Error adding floor', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const isAdmin = user?.role === 'SUPER_ADMIN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hostel Management"
        description={
          isAdmin
            ? 'Configure university hostels, residential buildings, floors, and assigned wardens.'
            : 'Overview of your assigned residential hostels, blocks, and floor hierarchy.'
        }
        actions={
          isAdmin && (
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnCls}>
              <Plus className="w-4 h-4" />
              Add Hostel
            </button>
          )
        }
      />

      {loading ? (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
          <SkeletonRows rows={4} cols={4} />
        </div>
      ) : hostels.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <EmptyState
            title="No hostels available"
            description="No residential halls match your access scope yet."
            action={
              isAdmin ? (
                <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnCls}>
                  Create First Hostel
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {hostels.map((h) => {
            const pct = h.totalCapacity > 0 ? Math.round((h.occupiedBeds / h.totalCapacity) * 100) : 0;
            return (
              <article
                key={h.id}
                className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {h.code} · {h.type.replace('_', ' ')} · {h.genderEligibility.replace('_', '-')}
                      </p>
                      <h2 className="mt-1 text-lg font-display font-bold text-slate-900 dark:text-white">
                        {h.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{h.address}</p>
                    </div>
                    <StatusText status={h.status} />
                  </div>

                  {/* Occupancy bar */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-600 dark:text-slate-400">
                        Occupancy: <strong className="font-mono text-slate-900 dark:text-white">{h.occupiedBeds}</strong> / <span className="font-mono">{h.totalCapacity}</span> beds
                      </span>
                      <span className="font-mono font-semibold text-violet-700 dark:text-cyan-400">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-900 via-violet-600 to-cyan-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Structure & Contact */}
                  <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Buildings & Floors</p>
                      <p className="mt-1 font-medium text-slate-900 dark:text-white">
                        {h.buildings.map((b) => b.name).join(', ') || 'No buildings'}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                        {h.buildings.length} block(s) · {h.floors.length} floor(s) · {h.roomsCount} rooms
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Contact & Warden</p>
                      <p className="mt-1 font-medium text-slate-900 dark:text-white">{h.wardenName}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{h.contactPhone}</p>
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor={`warden-${h.id}`} className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Warden:
                      </label>
                      <select
                        id={`warden-${h.id}`}
                        value={h.wardenId || ''}
                        onChange={(e) => handleAssignWarden(h.id, e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">Unassigned</option>
                        {wardens.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBldModalHostel(h)}
                        className={`${secondaryBtnCls} px-3 py-1.5 text-xs`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        Add Building
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFloorModalHostel(h);
                          setFForm({
                            buildingId: h.buildings[0]?.id || '',
                            floorNumber: h.floors.length + 1,
                            label: `Floor ${h.floors.length + 1}`,
                          });
                        }}
                        className={`${secondaryBtnCls} px-3 py-1.5 text-xs`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Add Floor
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Create Hostel Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Hostel">
        <form onSubmit={handleCreateHostel} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="h-name" className={labelCls}>Hostel Name</label>
              <input id="h-name" required value={hForm.name} onChange={(e) => setHForm({ ...hForm, name: e.target.value })} placeholder="e.g. Summit Scholars Hall" className={inputCls} />
            </div>
            <div>
              <label htmlFor="h-code" className={labelCls}>Code</label>
              <input id="h-code" required value={hForm.code} onChange={(e) => setHForm({ ...hForm, code: e.target.value })} placeholder="SSH" className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="h-type" className={labelCls}>Hostel Type</label>
              <select id="h-type" value={hForm.type} onChange={(e) => setHForm({ ...hForm, type: e.target.value })} className={inputCls}>
                <option value="UNDERGRADUATE">Undergraduate</option>
                <option value="POSTGRADUATE">Postgraduate</option>
                <option value="SCHOLARS">Scholars</option>
                <option value="MIXED">Mixed</option>
              </select>
            </div>
            <div>
              <label htmlFor="h-gender" className={labelCls}>Gender Eligibility</label>
              <select id="h-gender" value={hForm.genderEligibility} onChange={(e) => setHForm({ ...hForm, genderEligibility: e.target.value })} className={inputCls}>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="CO_ED">Co-Ed</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="h-addr" className={labelCls}>Campus Address</label>
            <input id="h-addr" required value={hForm.address} onChange={(e) => setHForm({ ...hForm, address: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="h-phone" className={labelCls}>Contact Phone</label>
              <input id="h-phone" required value={hForm.contactPhone} onChange={(e) => setHForm({ ...hForm, contactPhone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="h-email" className={labelCls}>Contact Email</label>
              <input id="h-email" type="email" required value={hForm.contactEmail} onChange={(e) => setHForm({ ...hForm, contactEmail: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="h-warden" className={labelCls}>Assign Warden</label>
            <select id="h-warden" value={hForm.wardenId} onChange={(e) => setHForm({ ...hForm, wardenId: e.target.value })} className={inputCls}>
              <option value="">Unassigned</option>
              {wardens.map((w) => (
                <option key={w.id} value={w.id}>{w.fullName} ({w.email})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>{submitting ? 'Saving...' : 'Create Hostel'}</button>
          </div>
        </form>
      </Modal>

      {/* Add Building Modal */}
      <Modal
        open={Boolean(bldModalHostel)}
        onClose={() => setBldModalHostel(null)}
        title={`Add Building — ${bldModalHostel?.name || ''}`}
      >
        <form onSubmit={handleCreateBuilding} className="space-y-4">
          <div>
            <label htmlFor="b-name" className={labelCls}>Building Name</label>
            <input id="b-name" required value={bForm.name} onChange={(e) => setBForm({ ...bForm, name: e.target.value })} placeholder="East Wing Annex" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="b-code" className={labelCls}>Building Code</label>
              <input id="b-code" required value={bForm.code} onChange={(e) => setBForm({ ...bForm, code: e.target.value })} placeholder="EWA" className={inputCls} />
            </div>
            <div>
              <label htmlFor="b-floors" className={labelCls}>Initial Floors</label>
              <input id="b-floors" type="number" min={1} max={15} required value={bForm.floorsCount} onChange={(e) => setBForm({ ...bForm, floorsCount: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBldModalHostel(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Add Building</button>
          </div>
        </form>
      </Modal>

      {/* Add Floor Modal */}
      <Modal
        open={Boolean(floorModalHostel)}
        onClose={() => setFloorModalHostel(null)}
        title={`Add Floor — ${floorModalHostel?.name || ''}`}
      >
        <form onSubmit={handleCreateFloor} className="space-y-4">
          <div>
            <label htmlFor="f-bld" className={labelCls}>Building</label>
            <select id="f-bld" required value={fForm.buildingId} onChange={(e) => setFForm({ ...fForm, buildingId: e.target.value })} className={inputCls}>
              {floorModalHostel?.buildings.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="f-num" className={labelCls}>Floor Number</label>
              <input id="f-num" type="number" min={0} max={25} required value={fForm.floorNumber} onChange={(e) => setFForm({ ...fForm, floorNumber: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="f-lbl" className={labelCls}>Floor Label</label>
              <input id="f-lbl" required value={fForm.label} onChange={(e) => setFForm({ ...fForm, label: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFloorModalHostel(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Add Floor</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
