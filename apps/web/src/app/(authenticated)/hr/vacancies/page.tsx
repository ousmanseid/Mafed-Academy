'use client';

import React, { useState, useEffect } from 'react';
import { readable } from '@/lib/display-text';
import { useHrStore } from '@/lib/use-hr-store';
import { JobVacancyItem } from '@/lib/hr-data';
import {
  Plus,
  Building,
  Calendar,
  Users,
  Lock,
  AlertTriangle,
  Loader2,
  Edit3,
  Megaphone,
  Eye,
  X,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrVacanciesPage() {
  const {
    vacancies,
    departments,
    subjects,
    loading,
    error,
    publishVacancy,
    updateVacancy,
    publishDraftVacancy,
    closeVacancy,
    getVacancyApplicants,
  } = useHrStore();

  const [showForm, setShowForm] = useState(false);
  const [editingVacancy, setEditingVacancy] = useState<JobVacancyItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [requiredMajor, setRequiredMajor] = useState('');
  const [openPositions, setOpenPositions] = useState(1);
  const [qualification, setQualification] = useState('');
  const [experienceRequired, setExperienceRequired] = useState('');
  const [requiredDocuments, setRequiredDocuments] = useState(
    'CV / Resume, Academic Degree Certificate, Teaching License / PGDT',
  );
  const [eligibilityRequirements, setEligibilityRequirements] = useState('');
  const [openDate, setOpenDate] = useState(new Date().toISOString().split('T')[0]!);
  const [deadline, setDeadline] = useState('2026-12-31');

  const [applicantsModal, setApplicantsModal] = useState<{
    vacancyTitle: string;
    applicants: any[];
  } | null>(null);
  const [loadingApplicants, setLoadingApplicants] = useState(false);

  useEffect(() => {
    if (!departmentId && departments.length > 0) {
      setDepartmentId(departments[0]!.id);
    }
  }, [departments, departmentId]);

  const deptSubjects = subjects.filter((s) => !departmentId || s.departmentId === departmentId);

  const resetForm = () => {
    setTitle('');
    setSubjectId('');
    setRequiredMajor('');
    setOpenPositions(1);
    setQualification('');
    setExperienceRequired('');
    setRequiredDocuments('CV / Resume, Academic Degree Certificate, Teaching License / PGDT');
    setEligibilityRequirements('');
    setOpenDate(new Date().toISOString().split('T')[0]!);
    setDeadline('2026-12-31');
    setEditingVacancy(null);
  };

  const openEditForm = (vac: JobVacancyItem) => {
    setEditingVacancy(vac);
    setTitle(vac.title);
    setDepartmentId(vac.departmentId || departments[0]?.id || '');
    setSubjectId(vac.subjectId || '');
    setRequiredMajor(vac.requiredMajor || '');
    setOpenPositions(vac.openPositions);
    setQualification(vac.qualificationRequired);
    setExperienceRequired(vac.experienceRequired || '');
    setRequiredDocuments(
      (vac.requiredDocuments && vac.requiredDocuments.length > 0
        ? vac.requiredDocuments
        : ['CV / Resume', 'Academic Degree Certificate']
      ).join(', '),
    );
    setEligibilityRequirements(vac.eligibilityRequirements || '');
    setOpenDate(vac.openDate || vac.postedDate || new Date().toISOString().split('T')[0]!);
    setDeadline(vac.deadlineDate);
    setShowForm(true);
  };

  const handleSave = async (publishNow: boolean) => {
    if (!title.trim() || !qualification.trim()) {
      toast.error('Vacancy title and academic qualifications are required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title,
        departmentId,
        subjectId: subjectId || undefined,
        requiredMajor: requiredMajor || undefined,
        openPositions: Number(openPositions),
        qualificationRequired: qualification,
        experienceRequired: experienceRequired || undefined,
        requiredDocuments,
        eligibilityRequirements: eligibilityRequirements || undefined,
        openDate,
        deadlineDate: deadline,
      };

      if (editingVacancy) {
        await updateVacancy(editingVacancy.id, payload);
        if (publishNow && editingVacancy.status === 'Draft') {
          await publishDraftVacancy(editingVacancy.id);
          toast.success(`Vacancy ${editingVacancy.vacancyCode} updated and published to Public Announcements.`);
        } else {
          toast.success(`Vacancy ${editingVacancy.vacancyCode} updated.`);
        }
      } else {
        const created = await publishVacancy({
          ...payload,
          status: publishNow ? 'Published' : 'Draft',
          publishNow,
        });
        toast.success(
          publishNow
            ? `Vacancy ${created.vacancyCode || created.title} published directly to the Public Announcements feed.`
            : `Vacancy ${created.vacancyCode || created.title} saved as Draft.`,
        );
      }

      setShowForm(false);
      resetForm();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save job vacancy.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishDraft = async (vacId: string) => {
    try {
      await publishDraftVacancy(vacId);
      toast.success('Vacancy published to the Public Announcements noticeboard.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to publish vacancy.');
    }
  };

  const handleToggleClose = async (vacId: string) => {
    try {
      await closeVacancy(vacId);
      toast.success('Vacancy closed and linked public announcement withdrawn.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to close vacancy.');
    }
  };

  const handleViewApplicants = async (vac: JobVacancyItem) => {
    setLoadingApplicants(true);
    try {
      const data = await getVacancyApplicants(vac.id);
      setApplicantsModal({
        vacancyTitle: `${vac.vacancyCode} · ${vac.title}`,
        applicants: Array.isArray(data?.applications) ? data.applications : [],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load applicants.');
    } finally {
      setLoadingApplicants(false);
    }
  };

  const filters = useFilters({ search: '', status: '', department: '' });
  const { search, status, department } = filters.applied;
  const visible = vacancies.filter(
    (v) =>
      matchesSearch(search, v.title, v.vacancyCode, v.subjectName, v.requiredMajor) &&
      (!status || v.status === status) &&
      (!department || v.department === department),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Recruitment Operations
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Academic &amp; Administrative Job Vacancies
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Create draft requisitions, publish directly to the public Announcements noticeboard, manage deadlines, and review applicants.
          </p>
        </div>

        <Button
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              resetForm();
            } else {
              resetForm();
              setShowForm(true);
            }
          }}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4 text-[#B07D4F]" />
          <span>{showForm ? 'Cancel Requisition' : 'Create Job Vacancy'}</span>
        </Button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showForm && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-serif font-black text-slate-900">
              {editingVacancy
                ? `Edit Vacancy: ${editingVacancy.vacancyCode}`
                : 'Teacher Vacancy Requisition (Draft or Public Notice)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define teaching subject, major, qualifications, experience, required documents, and application dates.
            </p>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Vacancy Title *</label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Senior Secondary Mathematics Teacher"
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Required Teaching Major *</label>
                <Input
                  value={requiredMajor}
                  onChange={(e) => setRequiredMajor(e.target.value)}
                  placeholder="e.g. Mathematics, Physics, Chemistry"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Target Department</label>
                <select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setSubjectId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Teaching Subject (Optional)</label>
                <select
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    const match = subjects.find((s) => s.id === e.target.value);
                    if (match && !requiredMajor) setRequiredMajor(match.name);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="">General / All Department Subjects</option>
                  {deptSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Open Positions</label>
                <Input
                  type="number"
                  min={1}
                  max={25}
                  value={openPositions}
                  onChange={(e) => setOpenPositions(Number(e.target.value))}
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Opening Date</label>
                <Input
                  type="date"
                  value={openDate}
                  onChange={(e) => setOpenDate(e.target.value)}
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Closing Date *</label>
                <Input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Experience Requirement</label>
                <Input
                  value={experienceRequired}
                  onChange={(e) => setExperienceRequired(e.target.value)}
                  placeholder="e.g. Minimum 3 years secondary teaching"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Academic Qualifications *
              </label>
              <textarea
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                rows={2}
                placeholder="e.g. B.Sc. / B.Ed. or M.Sc. in Mathematics with valid MoE pedagogical certification..."
                className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-hidden"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Required Documents (comma separated)
                </label>
                <Input
                  value={requiredDocuments}
                  onChange={(e) => setRequiredDocuments(e.target.value)}
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Additional Eligibility Requirements
                </label>
                <Input
                  value={eligibilityRequirements}
                  onChange={(e) => setEligibilityRequirements(e.target.value)}
                  placeholder="e.g. Clear Ethiopian police clearance, fluency in English..."
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="rounded-xl text-xs"
              >
                Cancel
              </Button>
              {(!editingVacancy || editingVacancy.status === 'Draft') && (
                <Button
                  type="button"
                  disabled={submitting}
                  variant="outline"
                  onClick={() => void handleSave(false)}
                  className="rounded-xl text-xs font-bold border-slate-300"
                >
                  Save as Draft
                </Button>
              )}
              <Button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave(true)}
                className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl flex items-center gap-1.5"
              >
                <Megaphone className="w-3.5 h-3.5 text-[#B07D4F]" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : editingVacancy
                      ? editingVacancy.status === 'Draft'
                        ? 'Save & Publish Announcement'
                        : 'Save Changes'
                      : 'Publish to Public Announcements'}
                </span>
              </Button>
            </div>
          </div>
        </Card>
      )}

      {applicantsModal && (
        <Card className="p-6 bg-white border border-emerald-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Vacancy Applicants: {applicantsModal.vacancyTitle}
              </h3>
              <p className="text-xs text-slate-500">
                {applicantsModal.applicants.length} application(s) recorded
              </p>
            </div>
            <button
              type="button"
              onClick={() => setApplicantsModal(null)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {applicantsModal.applicants.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No public or HR-registered applications have been submitted for this vacancy yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {applicantsModal.applicants.map((app) => (
                <div key={app.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[#0B1843] mr-2">
                      {app.applicationCode}
                    </span>
                    <strong className="text-slate-900">{app.candidateName}</strong>
                    <span className="text-slate-500 ml-2">
                      ({app.email} · Major: {app.teachingMajor || 'Unspecified'} · {app.experienceYears} yrs)
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800">
                    {readable(app.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {vacancies.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Title, code, subject or major' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(vacancies, (v) => v.status, readable) },
            { id: 'department', type: 'select', label: 'Department', allLabel: 'All departments', options: optionsFrom(vacancies, (v) => v.department) },
          ]}
        />
      )}

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : vacancies.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/80 rounded-3xl text-center text-xs text-slate-500">
          No job vacancies posted yet. Use Create Job Vacancy to save a draft or publish an opening.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((vac) => (
            <Card
              key={vac.id}
              className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2.5 py-0.5 rounded">
                      {vac.vacancyCode}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        vac.status === 'Closed'
                          ? 'bg-slate-100 text-slate-600'
                          : vac.status === 'Draft'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {readable(vac.status)}
                    </span>
                    {vac.publishedAnnouncementId && vac.status !== 'Closed' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                        Public Announcement Active
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-serif font-bold text-slate-900 mt-1">{vac.title}</h3>
                  <p className="text-xs text-slate-600">
                    <strong>Qualifications:</strong> {vac.qualificationRequired}
                    {vac.requiredMajor ? ` · Major: ${vac.requiredMajor}` : ''}
                    {vac.experienceRequired ? ` · Experience: ${vac.experienceRequired}` : ''}
                  </p>
                  {vac.requiredDocuments && vac.requiredDocuments.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      <strong>Required Docs:</strong> {vac.requiredDocuments.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    disabled={loadingApplicants}
                    onClick={() => void handleViewApplicants(vac)}
                    className="text-xs font-bold rounded-xl border-slate-200 text-slate-700 flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Applicants ({vac.applicantsCount})</span>
                  </Button>
                  {vac.status !== 'Closed' && (
                    <Button
                      variant="outline"
                      onClick={() => openEditForm(vac)}
                      className="text-xs font-bold rounded-xl border-slate-200 text-slate-700 flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </Button>
                  )}
                  {vac.status === 'Draft' && (
                    <Button
                      onClick={() => void handlePublishDraft(vac.id)}
                      className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl flex items-center gap-1.5"
                    >
                      <Megaphone className="w-3.5 h-3.5 text-[#B07D4F]" />
                      <span>Publish</span>
                    </Button>
                  )}
                  {vac.status !== 'Closed' && (
                    <Button
                      variant="outline"
                      onClick={() => void handleToggleClose(vac.id)}
                      className="text-xs font-bold rounded-xl border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Close Vacancy</span>
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span className="flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  {vac.department} {vac.subjectName ? `· ${vac.subjectName}` : ''}
                </span>
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {vac.openPositions} Positions · {vac.applicantsCount} Applicants
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Window: {vac.openDate || vac.postedDate} to {vac.deadlineDate}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
