'use client';

import React, { useState } from 'react';
import { Building, Plus, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';

const ROOM_TYPES = ['Standard', 'ScienceLab', 'ComputerLab'];

export default function CampusFacilitiesPage() {
  const { facilities, metrics, registerFacility, loadError, isLoaded } = useAdminStore();

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [roomCode, setRoomCode] = useState('');
  const [building, setBuilding] = useState('');
  const [capacity, setCapacity] = useState(40);
  const [roomType, setRoomType] = useState('Standard');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const roomTypes = Array.from(new Set([...ROOM_TYPES, ...facilities.map((f) => f.roomType).filter(Boolean)]));
  const filteredFacilities = facilities.filter((f) => typeFilter === 'ALL' || f.roomType === typeFilter);
  const totalSeats = facilities.reduce((acc, f) => acc + f.capacity, 0);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!roomCode.trim() || !building.trim()) {
      setFormError('Room code and building are required.');
      return;
    }
    if (!Number.isFinite(capacity) || capacity < 1) {
      setFormError('Capacity must be a positive number.');
      return;
    }
    setSubmitting(true);
    const result = await registerFacility({ roomCode, building, capacity, roomType });
    setSubmitting(false);
    if (!result.ok) {
      setFormError(result.error || 'Room could not be registered.');
      return;
    }
    setNotice(`Room ${roomCode.trim()} registered.`);
    setShowModal(false);
    setRoomCode('');
    setBuilding('');
    setCapacity(40);
    setRoomType('Standard');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Building className="w-4 h-4" />
            <span>MOD-10 · Campus Facilities</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Campus Rooms & Laboratories</h1>
          <p className="text-xs text-slate-500 mt-1">Classrooms and labs registered in the system, with seating capacity</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Register Room</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Registered Rooms</span>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 font-heading">{metrics.totalFacilities}</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Seating Capacity</span>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 font-heading">{totalSeats.toLocaleString()}</div>
        </Card>
      </div>

      <Card className="p-4 bg-stitch-surface border border-stitch-border flex items-start gap-2 text-xs text-slate-600">
        <Info className="w-4 h-4 text-stitch-gold shrink-0 mt-0.5" />
        <span>
          Facility bookings and maintenance status are not tracked by the system yet, so reservation requests and
          approvals cannot be made here.
        </span>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Room Inventory</h3>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All room types</option>
            {roomTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {isLoaded && filteredFacilities.length === 0 && !loadError && (
          <Card className="p-5 bg-white border-stitch-border text-xs text-slate-500">No rooms are registered.</Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFacilities.map((fac) => (
            <Card key={fac.id} className="p-5 bg-white border-stitch-border">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <span className="font-mono text-xs font-bold text-stitch-gold-700">{fac.roomCode || '—'}</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">{fac.roomType || '—'}</span>
              </div>
              <div className="mt-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Building:</span>
                  <span className="font-bold text-slate-700">{fac.building || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Capacity:</span>
                  <span className="font-bold text-slate-700">{fac.capacity ? `${fac.capacity} seats` : '—'}</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Register a Room</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleRegister} className="space-y-3 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Room code *</label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Building *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={building}
                    onChange={(e) => setBuilding(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Capacity *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Room type</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    {ROOM_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {formError && <div className="text-red-700 font-bold">{formError}</div>}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs disabled:opacity-60"
                >
                  {submitting ? 'Registering…' : 'Register Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
