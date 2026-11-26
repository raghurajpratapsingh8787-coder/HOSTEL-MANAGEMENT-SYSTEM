import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Wrench, Trash2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, formatCurrency } from '../lib/api';
import type { HostelItem, RoomItem } from '../types/hostel';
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

export function RoomsPage() {
  const { user, pushToast } = useAuth();
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [hostelFilter, setHostelFilter] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [inspectRoom, setInspectRoom] = useState<RoomItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    hostelId: '',
    buildingId: '',
    floorId: '',
    roomNumber: '',
    roomType: 'DOUBLE' as RoomItem['roomType'],
    bedCapacity: 2,
    monthlyFee: 6800,
    facilitiesText: 'High-Speed Wi-Fi, Study Desk, Wardrobe',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, rRes] = await Promise.all([
        apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
        apiRequest<{ rooms: RoomItem[] }>('/api/hostels/rooms'),
      ]);
      setHostels(hRes.hostels);
      setRooms(rRes.rooms);
      if (hRes.hostels.length > 0 && !form.hostelId) {
        const first = hRes.hostels[0];
        setForm((prev) => ({
          ...prev,
          hostelId: first.id,
          buildingId: first.buildings[0]?.id || '',
          floorId: first.floors[0]?.id || '',
        }));
      }
    } catch (err) {
      pushToast({ title: 'Failed to load rooms', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast, form.hostelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedHostelObj = hostels.find((h) => h.id === form.hostelId);
  const availableFloorsForFilter = useMemo(() => {
    const target = hostelFilter ? hostels.filter((h) => h.id === hostelFilter) : hostels;
    return target.flatMap((h) => h.floors.map((f) => ({ ...f, hostelCode: h.code })));
  }, [hostels, hostelFilter]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (hostelFilter && r.hostelId !== hostelFilter) return false;
      if (floorFilter && r.floorId !== floorFilter) return false;
      if (typeFilter && r.roomType !== typeFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (search && !r.roomNumber.toLowerCase().includes(search.toLowerCase()) && !r.hostelName.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [rooms, hostelFilter, floorFilter, typeFilter, statusFilter, search]);

  const canManage = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  const handleRoomTypeChange = (rt: RoomItem['roomType']) => {
    const defaultCap: Record<RoomItem['roomType'], number> = {
      SINGLE: 1,
      DOUBLE: 2,
      TRIPLE: 3,
      FOUR_SHARING: 4,
      CUSTOM: 5,
    };
    setForm((prev) => ({ ...prev, roomType: rt, bedCapacity: defaultCap[rt] }));
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/hostels/rooms', {
        method: 'POST',
        body: {
          hostelId: form.hostelId,
          buildingId: form.buildingId,
          floorId: form.floorId,
          roomNumber: form.roomNumber,
          roomType: form.roomType,
          bedCapacity: Number(form.bedCapacity),
          monthlyFee: Number(form.monthlyFee),
          facilities: form.facilitiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
      pushToast({ title: 'Room created', description: `Room ${form.roomNumber} added with ${form.bedCapacity} beds.`, variant: 'success' });
      setAddOpen(false);
      setForm((prev) => ({ ...prev, roomNumber: '' }));
      loadData();
    } catch (err) {
      pushToast({ title: 'Could not create room', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMaintenance = async (room: RoomItem) => {
    const nextStatus = room.status === 'UNDER_MAINTENANCE' ? 'AVAILABLE' : 'UNDER_MAINTENANCE';
    try {
      await apiRequest(`/api/hostels/rooms/${room.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      pushToast({
        title: `Room ${room.roomNumber} updated`,
        description: nextStatus === 'UNDER_MAINTENANCE' ? 'Marked under maintenance.' : 'Returned to active service.',
        variant: 'success',
      });
      loadData();
    } catch (err) {
      pushToast({ title: 'Update rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    }
  };

  const handleDeleteRoom = async (room: RoomItem) => {
    try {
      await apiRequest(`/api/hostels/rooms/${room.id}`, { method: 'DELETE' });
      pushToast({ title: `Room ${room.roomNumber} removed`, variant: 'info' });
      loadData();
    } catch (err) {
      pushToast({ title: 'Delete blocked', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Room Management"
        description={
          canManage
            ? 'Search rooms, filter by hostel, floor, or type, inspect bed occupancy, and manage maintenance availability.'
            : 'Details of your allocated residential room, bed assignment, and included facilities.'
        }
        actions={
          canManage && (
            <button type="button" onClick={() => setAddOpen(true)} className={primaryBtnCls}>
              <Plus className="w-4 h-4" />
              Add Room
            </button>
          )
        }
      />

      {/* Filter Bar */}
      {canManage && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room number..."
              aria-label="Search room number"
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by hostel"
            value={hostelFilter}
            onChange={(e) => {
              setHostelFilter(e.target.value);
              setFloorFilter('');
            }}
            className={inputCls}
          >
            <option value="">All Hostels</option>
            {hostels.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          <select aria-label="Filter by floor" value={floorFilter} onChange={(e) => setFloorFilter(e.target.value)} className={inputCls}>
            <option value="">All Floors</option>
            {availableFloorsForFilter.map((f) => (
              <option key={f.id} value={f.id}>{f.hostelCode} · {f.label}</option>
            ))}
          </select>
          <select aria-label="Filter by room type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputCls}>
            <option value="">All Room Types</option>
            <option value="SINGLE">Single Sharing</option>
            <option value="DOUBLE">Double Sharing</option>
            <option value="TRIPLE">Triple Sharing</option>
            <option value="FOUR_SHARING">Four Sharing</option>
            <option value="CUSTOM">Custom Capacity</option>
          </select>
          <select aria-label="Filter by room status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
            <option value="">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="PARTIALLY_OCCUPIED">Partially Occupied</option>
            <option value="FULLY_OCCUPIED">Fully Occupied</option>
            <option value="UNDER_MAINTENANCE">Under Maintenance</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      )}

      {/* Rooms Table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows rows={6} cols={6} />
        ) : filteredRooms.length === 0 ? (
          <EmptyState
            title="No rooms match your filter"
            description="Adjust your search criteria or add a new room to this hostel floor."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Room</th>
                  <th className="py-3 px-4">Hostel & Floor</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Beds (Occ / Cap)</th>
                  <th className="py-3 px-4 text-right">Monthly Fee</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredRooms.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-mono font-semibold text-slate-900 dark:text-white">{r.roomNumber}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                        {r.facilities.join(' · ')}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{r.hostelName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.buildingName} · {r.floorLabel}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {r.roomType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{r.occupiedBeds}</span>
                      <span className="text-slate-400"> / {r.bedCapacity}</span>
                      <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                        {r.availableBeds} avail
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                      {formatCurrency(r.monthlyFee)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectRoom(r)}
                          aria-label={`Inspect beds and occupants for room ${r.roomNumber}`}
                          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Inspect beds & occupants"
                        >
                          <Users className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleMaintenance(r)}
                              aria-label={`Toggle maintenance for room ${r.roomNumber}`}
                              className="p-2 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                              title={r.status === 'UNDER_MAINTENANCE' ? 'Restore room to service' : 'Mark under maintenance'}
                            >
                              <Wrench className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRoom(r)}
                              aria-label={`Delete room ${r.roomNumber}`}
                              className="p-2 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Delete vacant room"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Room Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add New Room">
        <form onSubmit={handleCreateRoom} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rm-hostel" className={labelCls}>Hostel</label>
              <select
                id="rm-hostel"
                required
                value={form.hostelId}
                onChange={(e) => {
                  const h = hostels.find((item) => item.id === e.target.value);
                  setForm({
                    ...form,
                    hostelId: e.target.value,
                    buildingId: h?.buildings[0]?.id || '',
                    floorId: h?.floors[0]?.id || '',
                  });
                }}
                className={inputCls}
              >
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-building" className={labelCls}>Building</label>
              <select
                id="rm-building"
                required
                value={form.buildingId}
                onChange={(e) => {
                  const flrs = selectedHostelObj?.floors.filter((f) => f.buildingId === e.target.value) || [];
                  setForm({ ...form, buildingId: e.target.value, floorId: flrs[0]?.id || '' });
                }}
                className={inputCls}
              >
                {selectedHostelObj?.buildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rm-floor" className={labelCls}>Floor</label>
              <select
                id="rm-floor"
                required
                value={form.floorId}
                onChange={(e) => setForm({ ...form, floorId: e.target.value })}
                className={inputCls}
              >
                {selectedHostelObj?.floors
                  .filter((f) => !form.buildingId || f.buildingId === form.buildingId)
                  .map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-num" className={labelCls}>Room Number</label>
              <input
                id="rm-num"
                required
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                placeholder="e.g. N-304"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rm-type" className={labelCls}>Room Type</label>
              <select
                id="rm-type"
                value={form.roomType}
                onChange={(e) => handleRoomTypeChange(e.target.value as RoomItem['roomType'])}
                className={inputCls}
              >
                <option value="SINGLE">Single Sharing</option>
                <option value="DOUBLE">Double Sharing</option>
                <option value="TRIPLE">Triple Sharing</option>
                <option value="FOUR_SHARING">Four Sharing</option>
                <option value="CUSTOM">Custom Capacity</option>
              </select>
            </div>
            <div>
              <label htmlFor="rm-cap" className={labelCls}>Bed Capacity</label>
              <input
                id="rm-cap"
                type="number"
                min={1}
                max={12}
                required
                value={form.bedCapacity}
                onChange={(e) => setForm({ ...form, bedCapacity: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="rm-fee" className={labelCls}>Monthly Fee (₹)</label>
              <input
                id="rm-fee"
                type="number"
                min={0}
                required
                value={form.monthlyFee}
                onChange={(e) => setForm({ ...form, monthlyFee: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label htmlFor="rm-fac" className={labelCls}>Facilities (comma separated)</label>
            <input
              id="rm-fac"
              value={form.facilitiesText}
              onChange={(e) => setForm({ ...form, facilitiesText: e.target.value })}
              className={inputCls}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>
              {submitting ? 'Creating...' : 'Save Room'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bed & Occupants Inspector Modal */}
      <Modal
        open={Boolean(inspectRoom)}
        onClose={() => setInspectRoom(null)}
        title={`Room ${inspectRoom?.roomNumber || ''} — Bed Matrix`}
        description={`${inspectRoom?.hostelName || ''} · ${inspectRoom?.buildingName || ''} · ${inspectRoom?.floorLabel || ''}`}
      >
        {inspectRoom && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs pb-3 border-b border-slate-200 dark:border-slate-800">
              <span>Monthly Fee: <strong className="font-mono">{formatCurrency(inspectRoom.monthlyFee)}</strong></span>
              <StatusText status={inspectRoom.status} />
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {inspectRoom.beds.map((bed) => (
                <div key={bed.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white">{bed.bedLabel}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {bed.occupantName ? `${bed.occupantName} (${bed.occupantCode})` : 'Unoccupied'}
                    </p>
                  </div>
                  <StatusText status={bed.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
