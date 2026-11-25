'use client';

import React, { useState } from 'react';
import {
  Building,
  CheckCircle,
  Clock,
  AlertTriangle,
  Plus,
  Search,
  Calendar,
  XCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';
import { CampusFacilityItem, FacilityBookingItem } from '@/lib/admin-data';

export default function CampusFacilitiesPage() {
  const {
    facilities,
    bookings,
    metrics,
    bookFacility,
    updateBookingStatus,
    updateFacilityStatus,
  } = useAdminStore();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [facilityCode, setFacilityCode] = useState(facilities[0]?.facilityCode || 'LAB-STEM-01');
  const [requestedBy, setRequestedBy] = useState('');
  const [department, setDepartment] = useState('');
  const [purpose, setPurpose] = useState('');
  const [eventDate, setEventDate] = useState('2026-11-28');
  const [timeSlot, setTimeSlot] = useState('10:00 AM - 12:00 PM');

  const filteredFacilities = facilities.filter(
    (f) => categoryFilter === 'ALL' || f.category === categoryFilter
  );

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedBy || !purpose) return;

    const selectedFacility = facilities.find((f) => f.facilityCode === facilityCode);

    bookFacility({
      facilityCode,
      facilityName: selectedFacility?.facilityName || 'Campus Venue',
      requestedBy,
      department: department || 'Academic Operations',
      purpose,
      eventDate,
      timeSlot,
    });

    setShowBookingModal(false);
    setRequestedBy('');
    setDepartment('');
    setPurpose('');
    setNotice(`Reservation for ${facilityCode}: this action is not connected to a live service. No request was submitted.`);
  };

  const handleApprove = (id: string) => {
    updateBookingStatus(id, 'APPROVED');
    setNotice(`Booking ${id}: this action is not connected to a live service. No approval was recorded.`);
  };

  const handleReject = (id: string) => {
    updateBookingStatus(id, 'REJECTED');
    setNotice(`Booking ${id}: this action is not connected to a live service. No rejection was recorded.`);
  };

  const toggleMaintenance = (code: string, currentStatus: CampusFacilityItem['status']) => {
    const nextStatus = currentStatus === 'MAINTENANCE_REQUIRED' ? 'OPERATIONAL' : 'MAINTENANCE_REQUIRED';
    updateFacilityStatus(code, nextStatus);
    setNotice(`Facility ${code}: this action is not connected to a live service. No status was changed.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Building className="w-4 h-4" />
            <span>MOD-10 · Campus Infrastructure, Facilities & Lab Logistics</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Campus Facilities, Laboratories & Space Reservations
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            44 specialized campus venues, safety maintenance tracking, and inter-departmental booking approvals
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBookingModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Request Facility Booking</span>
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

      {/* Facilities Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Campus Venues</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.totalFacilities} Venues</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">All Registered</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Classrooms, labs, sports & halls</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Operational Venues</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">{metrics.operationalFacilities}</span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">
              {Math.round((metrics.operationalFacilities / metrics.totalFacilities) * 100)}% Available
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Awaiting live inspection record</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Bookings</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-amber-600 font-heading">{metrics.pendingFacilityBookings}</span>
            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded">Action Required</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Awaiting Admin sign-off</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Under Maintenance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-red-600 font-heading">
              {facilities.filter((f) => f.status === 'MAINTENANCE_REQUIRED').length} Venues
            </span>
            <span className="text-[10px] bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded">Service Due</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Safety calibration in progress</div>
        </Card>
      </div>

      {/* Facilities Roster Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Campus Facilities Inventory</h3>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All Categories</option>
            <option value="STEM_LAB">STEM Laboratories</option>
            <option value="ICT_CENTER">ICT Centers</option>
            <option value="AUDITORIUM">Auditoriums & Halls</option>
            <option value="SPORTS_FACILITY">Sports Complex</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFacilities.map((fac) => (
            <Card key={fac.facilityCode} className="p-5 bg-white border-stitch-border">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <span className="font-mono text-xs font-bold text-stitch-gold-700">{fac.facilityCode}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    fac.status === 'OPERATIONAL'
                      ? 'bg-emerald-100 text-emerald-800'
                      : fac.status === 'RESERVED'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {fac.status}
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 mt-2">{fac.facilityName}</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">{fac.buildingWing}</p>
              <div className="mt-3 pt-3 border-t border-slate-100 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Capacity:</span>
                  <span className="font-bold text-slate-700">{fac.capacity} Persons</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Last Inspected:</span>
                  <span className="font-mono text-slate-600">{fac.lastInspected}</span>
                </div>
                {fac.currentBooking && (
                  <div className="mt-1 p-2 rounded bg-slate-50 text-[10px] text-slate-700 border border-slate-100">
                    <strong>Current:</strong> {fac.currentBooking}
                  </div>
                )}
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => toggleMaintenance(fac.facilityCode, fac.status)}
                  className="text-[11px] font-bold text-stitch-primary hover:underline"
                >
                  {fac.status === 'MAINTENANCE_REQUIRED' ? 'Certify Operational' : 'Flag Maintenance'}
                </button>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Facility Bookings Queue */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-stitch-gold-700" />
            <span>Facility Booking Requests & Event Docket</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Reservations submitted by faculty and grade leaders requiring operational approval
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Booking Code</th>
                <th className="p-3.5">Facility</th>
                <th className="p-3.5">Requester / Dept</th>
                <th className="p-3.5">Purpose</th>
                <th className="p-3.5">Date & Time</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{b.bookingCode}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{b.facilityName}</div>
                    <div className="text-[10px] font-mono text-slate-400">{b.facilityCode}</div>
                  </td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-800">{b.requestedBy}</div>
                    <div className="text-[10px] text-slate-400">{b.department}</div>
                  </td>
                  <td className="p-3.5 max-w-xs text-slate-700 text-[11px] truncate">{b.purpose}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-800">{b.eventDate}</div>
                    <div className="text-[10px] text-slate-400">{b.timeSlot}</div>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        b.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : b.status === 'PENDING_APPROVAL'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {b.status === 'PENDING_APPROVAL' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleApprove(b.id)}
                          className="px-2.5 py-1 rounded bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 text-[11px]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(b.id)}
                          className="px-2.5 py-1 rounded border border-red-200 text-red-700 font-bold hover:bg-red-50 text-[11px]"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[11px] font-medium">Concluded</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal: Book Facility */}
      {showBookingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Request Facility Booking</h3>
              <button
                type="button"
                onClick={() => setShowBookingModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateBooking} className="space-y-3 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Facility *</label>
                <select
                  value={facilityCode}
                  onChange={(e) => setFacilityCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                >
                  {facilities.map((fac) => (
                    <option key={fac.facilityCode} value={fac.facilityCode}>
                      {fac.facilityName} ({fac.facilityCode} · Cap: {fac.capacity})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Requester Full Name *</label>
                  <input
                    type="text"
                    required
                    value={requestedBy}
                    onChange={(e) => setRequestedBy(e.target.value)}
                    placeholder="e.g. Almaz Tadesse"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Secondary Science"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Time Slot</label>
                  <input
                    type="text"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    placeholder="10:00 AM - 12:00 PM"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Event Purpose *</label>
                <textarea
                  rows={2}
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g. Science Olympiad preparation, debate finals"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowBookingModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Submit Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
