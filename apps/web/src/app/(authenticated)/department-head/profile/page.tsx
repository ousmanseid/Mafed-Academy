'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  User,
  Mail,
  Phone,
  Building2,
  Calendar,
  CheckCircle,
  ArrowLeft,
  Award,
  Shield,
  Edit2,
  Save,
  BookOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

export default function DepartmentHeadProfilePage() {
  const { profile, updateProfile } = useDeptHeadStore();

  const [editing, setEditing] = useState(false);
  const [formData, setFormData] = useState({
    email: profile.email,
    phone: profile.phone,
    officeLocation: profile.officeLocation,
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile(formData);
    setEditing(false);
    setFeedback('This action is not connected to a live service. No live record was updated.');
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Department Head Profile & Credentials
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              Actor ACT-09
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Academic leadership appointment, departmental jurisdiction, and institutional supervision charter
          </p>
        </div>

        <button
          onClick={() => setEditing(!editing)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stitch-gold text-slate-950 hover:bg-[#c98d20] shadow-sm transition-colors"
        >
          {editing ? (
            <>Cancel Editing</>
          ) : (
            <>
              <Edit2 className="w-4 h-4" />
              Edit Contact Info
            </>
          )}
        </button>
      </div>

      {/* Toast Feedback */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Main Profile Card */}
      <Card className="p-6 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center gap-6 pb-6 border-b border-slate-100">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-stitch-primary to-[#08261E] border border-stitch-primary-700 flex items-center justify-center text-stitch-gold font-serif font-black text-3xl shadow-lg">
            {profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'N/A'}
          </div>

          <div className="flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 font-serif">{profile.fullName}</h2>
              <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
                Appointed Academic Leadership
              </Badge>
            </div>
            <p className="text-xs font-semibold text-stitch-gold tracking-wide uppercase">
              {profile.roleTitle}
            </p>
            <p className="text-xs text-slate-500 font-mono">
              Staff ID: {profile.staffId} · {profile.departmentName}
            </p>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSave} className="space-y-4 pt-6 text-xs max-w-lg">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Institutional Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Office Telephone</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Office Suite</label>
              <input
                type="text"
                value={formData.officeLocation}
                onChange={(e) => setFormData({ ...formData, officeLocation: e.target.value })}
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
                required
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-stitch-primary text-white rounded-lg font-semibold hover:bg-stitch-primary-700"
              >
                <Save className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-6 text-xs">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-slate-600">
                <Mail className="w-4 h-4 text-slate-400" />
                <span className="font-medium">Email:</span>
                <span className="text-slate-900 font-mono">{profile.email}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Phone className="w-4 h-4 text-slate-400" />
                <span className="font-medium">Phone:</span>
                <span className="text-slate-900">{profile.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Building2 className="w-4 h-4 text-slate-400" />
                <span className="font-medium">Office:</span>
                <span className="text-slate-900">{profile.officeLocation}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-slate-600">
                <Calendar className="w-4 h-4 text-slate-400" />
                <span className="font-medium">Academic Year:</span>
                <span className="text-slate-900">{profile.academicYear}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Award className="w-4 h-4 text-slate-400" />
                <span className="font-medium">Supervised Faculty:</span>
                <span className="text-slate-900">{profile.facultyCount} Senior Instructors</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Supervised Disciplines */}
      <Card className="p-6 border-slate-200 bg-white space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-bold font-serif text-sm">
          <BookOpen className="w-4 h-4 text-stitch-gold" />
          <span>Supervised Subject Disciplines & Curriculum Tracks</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          {profile.supervisedSubjects.map((sub, idx) => (
            <div
              key={idx}
              className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800"
            >
              {sub}
            </div>
          ))}
        </div>
      </Card>

      {/* Authority Boundary */}
      <Card className="p-6 border-slate-200 bg-white space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-bold font-serif text-sm">
          <Shield className="w-4 h-4 text-stitch-gold" />
          <span>Curricular Moderation & Leadership Governance Boundary (ACT-09)</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-100">
          {profile.authorityStatement}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-[11px] text-slate-500">
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
            <span className="font-semibold text-slate-800 block">Assessment Moderation</span>
            <span>Verifies statistical mark distribution under BR-005.</span>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
            <span className="font-semibold text-slate-800 block">Syllabus Certification</span>
            <span>Enforces Ethiopian MOE pacing standards (MOD-06).</span>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
            <span className="font-semibold text-slate-800 block">Report Card Lock</span>
            <span>Final publication reserved for Registrar (ACT-04).</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
