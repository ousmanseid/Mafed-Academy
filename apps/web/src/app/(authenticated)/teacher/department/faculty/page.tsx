'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import Link from 'next/link';
import {
  useDeptHeadStore,
  type DeptAssignmentRow,
  type DeptFacultyItem,
} from '@/lib/use-depthead-store';
import {
  getFilteredCurriculumCourses,
  getFilteredSections,
  gradeRequiresStream,
  partitionTeachersForSubject,
} from '@/lib/dept-assignment-helpers';
import {
  Users,
  ArrowLeft,
  AlertTriangle,
  Loader2,
  UserPlus,
  RefreshCw,
  CheckCircle2,
  Search,
  Edit3,
  Power,
  X,
  BookOpen,
  Layers,
  FilterX,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';

export default function TeacherDepartmentFacultyPage() {
  const {
    faculty,
    assignmentOptions,
    loading,
    error,
    assignTeacher,
    reassignAssignment,
    deactivateAssignment,
    loadAssignmentOptions,
    refresh,
  } = useDeptHeadStore();

  // Dynamic Assignment Form State
  const [academicYearId, setAcademicYearId] = useState('');
  const [departmentId, setDepartmentId] = useState(''); // '' = All active departments
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [assignmentRole, setAssignmentRole] = useState<'Primary' | 'CoTeacher'>('Primary');
  const [submitting, setSubmitting] = useState(false);

  // Assignment Table Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDepartmentId, setFilterDepartmentId] = useState('');
  const [filterGradeId, setFilterGradeId] = useState('');
  const [filterSectionId, setFilterSectionId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('');
  const [filterStatus, setFilterStatus] = useState<'Active' | 'All' | 'Inactive'>('Active');

  // Edit / Reassign Modal State
  const [editingRow, setEditingRow] = useState<DeptAssignmentRow | null>(null);
  const [editAcademicYearId, setEditAcademicYearId] = useState('');
  const [editDepartmentId, setEditDepartmentId] = useState('');
  const [editGradeId, setEditGradeId] = useState('');
  const [editStreamId, setEditStreamId] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editRole, setEditRole] = useState<'Primary' | 'CoTeacher'>('Primary');
  const [editActive, setEditActive] = useState(true);

  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [showGapPanel, setShowGapPanel] = useState(true);

  // Hydrate initial defaults once academic options arrive (never overriding user picks)
  useEffect(() => {
    if (!assignmentOptions) return;
    if (!academicYearId) {
      const defYear =
        assignmentOptions.academicYears.find((y) => y.id === assignmentOptions.academicYearId) ||
        assignmentOptions.academicYears.find((y) => y.isActive) ||
        assignmentOptions.academicYears[0];
      if (defYear) setAcademicYearId(defYear.id);
    }
    if (!gradeId && (assignmentOptions.grades?.length ?? 0) > 0) {
      setGradeId(assignmentOptions.grades![0]!.id);
    }
  }, [assignmentOptions, academicYearId, gradeId]);

  const effectiveFaculty = useMemo<DeptFacultyItem[]>(
    () => (assignmentOptions?.faculty && assignmentOptions.faculty.length > 0 ? assignmentOptions.faculty : faculty),
    [assignmentOptions?.faculty, faculty],
  );

  // Derived Form Options (strictly database-driven & grade-stream dependent)
  const selectedYear = assignmentOptions?.academicYears.find((y) => y.id === academicYearId);
  const selectedGrade = assignmentOptions?.grades?.find((g) => g.id === gradeId) || null;
  const needsStream = gradeRequiresStream(selectedGrade);
  const effectiveStreamId = needsStream ? streamId : '';

  const filteredSections = useMemo(
    () =>
      getFilteredSections(assignmentOptions, {
        academicYearId,
        gradeId,
        streamId: effectiveStreamId,
        requiresStream: needsStream,
      }),
    [assignmentOptions, academicYearId, gradeId, effectiveStreamId, needsStream],
  );

  const filteredCourses = useMemo(
    () =>
      getFilteredCurriculumCourses(assignmentOptions, {
        academicYearId,
        departmentId,
        gradeId,
        streamId: effectiveStreamId,
        requiresStream: needsStream,
      }),
    [assignmentOptions, academicYearId, departmentId, gradeId, effectiveStreamId, needsStream],
  );

  const selectedCourse = filteredCourses.find((c) => c.subjectId === subjectId) || null;
  const appointedDeptIds = useMemo(
    () =>
      new Set(
        assignmentOptions?.appointedDepartmentIds?.length
          ? assignmentOptions.appointedDepartmentIds
          : assignmentOptions?.departmentId
            ? [assignmentOptions.departmentId]
            : [],
      ),
    [assignmentOptions?.appointedDepartmentIds, assignmentOptions?.departmentId],
  );
  const canManageSelectedDept = Boolean(
    !selectedCourse?.departmentId ||
      appointedDeptIds.size === 0 ||
      appointedDeptIds.has(selectedCourse.departmentId),
  );
  const {
    matched: matchedTeachers,
    other: otherTeachers,
    reasons: ineligibleReasons,
  } = useMemo(
    () =>
      partitionTeachersForSubject(effectiveFaculty, {
        subjectId,
        subjectName: selectedCourse?.subjectName || '',
        subjectCode: selectedCourse?.subjectCode || '',
        subjectDepartmentId: selectedCourse?.departmentId ?? null,
        departmentFilterId: departmentId,
      }),
    [effectiveFaculty, subjectId, selectedCourse, departmentId],
  );

  // Auto-sync valid defaults when parent fields leave single obvious valid option or nothing invalid
  useEffect(() => {
    if (sectionId && !filteredSections.some((s) => s.id === sectionId)) {
      setSectionId('');
    }
  }, [filteredSections, sectionId]);

  useEffect(() => {
    if (subjectId && !filteredCourses.some((c) => c.subjectId === subjectId)) {
      setSubjectId('');
    }
  }, [filteredCourses, subjectId]);

  useEffect(() => {
    if (subjectId && employeeId && !matchedTeachers.some((t) => t.employeeId === employeeId)) {
      setEmployeeId('');
    }
  }, [subjectId, employeeId, matchedTeachers]);

  // Parent dropdown change handlers — immediately clear dependent children!
  const handleAcademicYearChange = (nextYearId: string) => {
    setAcademicYearId(nextYearId);
    setStreamId('');
    setSectionId('');
    setSubjectId('');
    setEmployeeId('');
    if (nextYearId) {
      void loadAssignmentOptions(nextYearId);
    }
  };

  const handleDepartmentChange = (nextDeptId: string) => {
    setDepartmentId(nextDeptId);
    setSubjectId('');
  };

  const handleGradeChange = (nextGradeId: string) => {
    setGradeId(nextGradeId);
    // Switching grade always clears stream, section, and subject cleanly (and enforces no stream on Grades 9-10).
    setStreamId('');
    setSectionId('');
    setSubjectId('');
  };

  const handleStreamChange = (nextStreamId: string) => {
    setStreamId(nextStreamId);
    setSectionId('');
    setSubjectId('');
  };

  const handleSectionChange = (nextSectionId: string) => {
    setSectionId(nextSectionId);
    // Keep subject/course only if still valid for section scope; if section already defines a stream, sync it cleanly.
    const chosenSec = assignmentOptions?.sections.find((s) => s.id === nextSectionId);
    if (needsStream && chosenSec?.streamId && chosenSec.streamId !== streamId) {
      setStreamId(chosenSec.streamId);
    }
  };

  const slotConflictInfo = useMemo(() => {
    if (!academicYearId || !sectionId || !subjectId) return null;
    const existingActive = (assignmentOptions?.assignments || []).filter(
      (a) =>
        a.isActive &&
        a.academicYearId === academicYearId &&
        a.sectionId === sectionId &&
        a.subjectId === subjectId,
    );
    const sameTeacher = employeeId
      ? existingActive.find((a) => a.employeeId === employeeId)
      : null;
    const existingPrimary =
      assignmentRole === 'Primary'
        ? existingActive.find((a) => a.assignmentRole === 'Primary')
        : null;
    return { existingActive, sameTeacher, existingPrimary };
  }, [assignmentOptions?.assignments, academicYearId, sectionId, subjectId, employeeId, assignmentRole]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!academicYearId || !gradeId || !sectionId || !subjectId || !employeeId) {
      toast.error('Please select Academic Year, Grade, Section, Subject/Course, and Teacher.');
      return;
    }
    if (needsStream && !streamId) {
      toast.error('Grades 11 and 12 require selecting an Academic Stream (Natural or Social Science).');
      return;
    }
    if (slotConflictInfo?.sameTeacher) {
      toast.error('This teacher is already actively assigned to this exact Section, Subject, and Academic Year.');
      return;
    }
    setSubmitting(true);
    try {
      await assignTeacher({
        academicYearId,
        departmentId: departmentId || undefined,
        gradeId,
        streamId: needsStream ? streamId : null,
        sectionId,
        subjectId,
        employeeId,
        assignmentRole,
      });
      toast.success('Teacher assigned successfully. Teacher & Grade Head dashboards updated.');
      setSubjectId('');
      setEmployeeId('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save teaching assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  // Uncovered slot quick-fill helper
  const prefillFromUncovered = (slot: NonNullable<NonNullable<typeof assignmentOptions>['coverage']>['uncoveredSlots'][number]) => {
    if (slot.departmentId) setDepartmentId('');
    if (slot.gradeId) setGradeId(slot.gradeId);
    const slotGrade = assignmentOptions?.grades?.find((g) => g.id === slot.gradeId) || null;
    const slotNeedsStream = gradeRequiresStream(slotGrade);
    setStreamId(slotNeedsStream && slot.streamId ? slot.streamId : '');
    setSectionId(slot.sectionId);
    setSubjectId(slot.subjectId);
    setAssignmentRole('Primary');
    toast.info(`Loaded ${slot.subjectName} (${slot.sectionLabel}). Select a teacher and click Assign Teacher.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Filtered Assignment Management Table rows
  const allAssignments = useMemo<DeptAssignmentRow[]>(() => {
    if (assignmentOptions?.assignments && assignmentOptions.assignments.length > 0) {
      return assignmentOptions.assignments;
    }
    // Fallback synthesis from faculty list if older cached payload arrives
    const rows: DeptAssignmentRow[] = [];
    for (const f of effectiveFaculty) {
      for (const a of f.assignments || []) {
        rows.push({
          id: a.id,
          employeeId: f.employeeId,
          employeeCode: f.employeeCode,
          teacherName: f.fullName,
          teachingMajor: f.teachingMajor || null,
          departmentId: a.departmentId ?? null,
          departmentName: a.departmentName ?? null,
          gradeId: a.gradeId ?? null,
          gradeName: a.gradeName || '',
          gradeNumber: a.gradeNumber ?? null,
          requiresStream: Boolean(a.requiresStream),
          streamId: a.requiresStream ? a.streamId ?? null : null,
          streamName: a.requiresStream ? a.streamName ?? null : null,
          sectionId: a.sectionId,
          sectionName: a.sectionName || a.sectionLabel,
          sectionLabel: a.sectionLabel,
          subjectId: a.subjectId,
          subjectCode: a.subjectCode || '',
          subjectName: a.subjectName,
          academicYearId: a.academicYearId,
          academicYearName: a.academicYearName || '',
          assignmentRole: a.assignmentRole,
          isActive: a.isActive !== false,
          status: a.isActive === false ? 'Inactive' : 'Active',
        });
      }
    }
    return rows;
  }, [assignmentOptions?.assignments, effectiveFaculty]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAssignments.filter((row) => {
      if (filterStatus === 'Active' && !row.isActive) return false;
      if (filterStatus === 'Inactive' && row.isActive) return false;
      if (filterDepartmentId && row.departmentId !== filterDepartmentId) return false;
      if (filterGradeId && row.gradeId !== filterGradeId) return false;
      if (filterSectionId && row.sectionId !== filterSectionId) return false;
      if (filterSubjectId && row.subjectId !== filterSubjectId) return false;
      if (filterTeacherId && row.employeeId !== filterTeacherId) return false;
      if (q) {
        const hay = [
          row.teacherName,
          row.employeeCode,
          row.departmentName,
          row.gradeName,
          row.requiresStream ? row.streamName : '',
          row.sectionName,
          row.sectionLabel,
          row.subjectName,
          row.subjectCode,
          row.academicYearName,
          row.assignmentRole,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allAssignments,
    searchQuery,
    filterDepartmentId,
    filterGradeId,
    filterSectionId,
    filterSubjectId,
    filterTeacherId,
    filterStatus,
  ]);

  // Edit Modal derived filters
  const editSelectedGrade = assignmentOptions?.grades?.find((g) => g.id === editGradeId) || null;
  const editNeedsStream = gradeRequiresStream(editSelectedGrade);
  const editFilteredSections = useMemo(
    () =>
      getFilteredSections(assignmentOptions, {
        academicYearId: editAcademicYearId,
        gradeId: editGradeId,
        streamId: editNeedsStream ? editStreamId : '',
        requiresStream: editNeedsStream,
      }),
    [assignmentOptions, editAcademicYearId, editGradeId, editStreamId, editNeedsStream],
  );
  const editFilteredCourses = useMemo(
    () =>
      getFilteredCurriculumCourses(assignmentOptions, {
        academicYearId: editAcademicYearId,
        departmentId: editDepartmentId,
        gradeId: editGradeId,
        streamId: editNeedsStream ? editStreamId : '',
        requiresStream: editNeedsStream,
      }),
    [assignmentOptions, editAcademicYearId, editDepartmentId, editGradeId, editStreamId, editNeedsStream],
  );
  const editSelectedCourse = editFilteredCourses.find((c) => c.subjectId === editSubjectId) || null;
  const editTeachers = useMemo(
    () =>
      partitionTeachersForSubject(effectiveFaculty, {
        subjectId: editSubjectId,
        subjectName: editSelectedCourse?.subjectName || '',
        subjectCode: editSelectedCourse?.subjectCode || '',
        subjectDepartmentId: editSelectedCourse?.departmentId ?? null,
        departmentFilterId: editDepartmentId,
      }),
    [effectiveFaculty, editSubjectId, editSelectedCourse, editDepartmentId],
  );

  const openEditModal = (row: DeptAssignmentRow) => {
    const reqStream = Boolean(row.requiresStream ?? (row.gradeNumber !== null && row.gradeNumber >= 11));
    setEditingRow(row);
    setEditAcademicYearId(row.academicYearId);
    setEditDepartmentId(row.departmentId || '');
    setEditGradeId(row.gradeId || '');
    setEditStreamId(reqStream ? row.streamId || '' : '');
    setEditSectionId(row.sectionId);
    setEditSubjectId(row.subjectId);
    setEditEmployeeId(row.employeeId);
    setEditRole(row.assignmentRole === 'CoTeacher' ? 'CoTeacher' : 'Primary');
    setEditActive(row.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    if (!editAcademicYearId || !editGradeId || !editSectionId || !editSubjectId || !editEmployeeId) {
      toast.error('Academic Year, Grade, Section, Subject, and Teacher are all required.');
      return;
    }
    if (editNeedsStream && !editStreamId) {
      toast.error('Grades 11 and 12 require an Academic Stream.');
      return;
    }
    setBusyActionId(editingRow.id);
    try {
      await reassignAssignment(editingRow.id, {
        academicYearId: editAcademicYearId,
        departmentId: editDepartmentId || undefined,
        gradeId: editGradeId,
        streamId: editNeedsStream ? editStreamId : null,
        sectionId: editSectionId,
        subjectId: editSubjectId,
        employeeId: editEmployeeId,
        assignmentRole: editRole,
        isActive: editActive,
      });
      toast.success('Teaching assignment updated cleanly across dashboards.');
      setEditingRow(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update assignment.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeactivate = async (row: DeptAssignmentRow) => {
    const go = await confirmDialog({
      title: 'Remove this assignment?',
      message: `${row.teacherName} no longer teaches ${row.subjectName} (${row.sectionLabel}).`,
      confirmLabel: 'Remove assignment',
      tone: 'danger',
    });
    if (!go) return;
    setBusyActionId(row.id);
    try {
      await deactivateAssignment(row.id);
      toast.success(`Assignment removed for ${row.subjectName} (${row.sectionLabel}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to deactivate assignment.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleReactivate = async (row: DeptAssignmentRow) => {
    setBusyActionId(row.id);
    try {
      await reassignAssignment(row.id, { isActive: true });
      toast.success(`Reactivated assignment for ${row.teacherName} (${row.subjectName}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to reactivate assignment.');
    } finally {
      setBusyActionId(null);
    }
  };

  const coverage = assignmentOptions?.coverage;
  const activeCount = allAssignments.filter((a) => a.isActive).length;
  const unassignedCount = coverage?.uncoveredSlots.length ?? 0;
  const unassignedSectionsCount = coverage?.unassignedSections?.length ?? 0;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <Link
            href="/teacher/department"
            className="text-xs font-bold text-[#0B1843] hover:underline inline-flex items-center gap-1 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Department Head Desk
          </Link>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            Teacher, Subject, Grade &amp; Section Assignments
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Assign active school faculty across Grades 9–12, academic streams (11–12 only), sections, and curriculum subjects from the school’s records.
            {assignmentOptions?.departmentName && (
              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-[#0B1843] font-semibold text-[11px]">
                Appointed Dept: {assignmentOptions.departmentName}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href="/teacher/department/curriculum">
            <Button variant="outline" size="sm" className="text-xs font-bold cursor-pointer">
              <BookOpen className="w-3.5 h-3.5 mr-1.5" /> Curriculum Courses
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refresh(true)}
            className="text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Curriculum Coverage</p>
          <p className="text-2xl font-serif font-black text-[#0B1843] mt-1">
            {coverage?.coveragePercent ?? 100}%
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {coverage?.coveredSlotsCount ?? 0} of {coverage?.totalExpectedSlots ?? 0} section-course slots
          </p>
        </Card>
        <Card className="p-4 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Assignments</p>
          <p className="text-2xl font-serif font-black text-emerald-700 mt-1">{activeCount}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Across {assignmentOptions?.sections.length ?? 0} active section(s)
          </p>
        </Card>
        <Card className="p-4 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Unassigned Subjects / Sections</p>
          <p className={`text-2xl font-serif font-black mt-1 ${unassignedCount > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
            {unassignedCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {unassignedSectionsCount} section(s) without any teacher
          </p>
        </Card>
        <Card className="p-4 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Teaching Faculty</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">{effectiveFaculty.length}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {coverage?.teachersWithoutAssignments.length ?? 0} awaiting first class
          </p>
        </Card>
      </div>

      {coverage && coverage.duplicateAssignments.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-800 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Multiple Primary Teachers Detected on Same Section &amp; Subject
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {coverage.duplicateAssignments.map((d) => (
              <li key={d.key}>
                <span className="font-bold">{d.subjectName}</span> — {d.sectionLabel}: {d.teachers.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Dynamic Dependent Assignment Form */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0B1843]" />
              <span>Assign Teacher to Course &amp; Section</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              A teacher can teach multiple sections of the same grade, multiple grades (9–12), and multiple authorized subjects. Exact duplicates are prevented.
            </p>
          </div>
          {selectedYear && (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#F2F4FA] text-[#0B1843] font-bold">
              {selectedYear.name} {selectedYear.status ? `· ${selectedYear.status}` : ''}
            </span>
          )}
        </div>

        <form onSubmit={handleAssignSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {/* 1. Academic Year */}
          <div>
            <label htmlFor="assign-year" className="block font-bold text-slate-700 mb-1">
              1. Academic Year *
            </label>
            <select
              id="assign-year"
              value={academicYearId}
              onChange={(e) => handleAcademicYearChange(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium"
              required
            >
              {(assignmentOptions?.academicYears || []).map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Current)' : y.status ? `(${y.status})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Department */}
          <div>
            <label htmlFor="assign-dept" className="block font-bold text-slate-700 mb-1">
              2. Department
            </label>
            <select
              id="assign-dept"
              value={departmentId}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium"
            >
              <option value="">All Active Departments (Recommended)</option>
              {(assignmentOptions?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.isAppointed ? '★ Appointed' : '(Read-Only Preview)'}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Grade (Grades 9-12 directly from DB) */}
          <div>
            <label htmlFor="assign-grade" className="block font-bold text-slate-700 mb-1">
              3. Grade (9–12) *
            </label>
            <select
              id="assign-grade"
              value={gradeId}
              onChange={(e) => handleGradeChange(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium"
              required
            >
              <option value="">Select Grade…</option>
              {(assignmentOptions?.grades || []).map((g) => {
                const secCount = (assignmentOptions?.sections || []).filter(
                  (s) => s.gradeId === g.id && (!academicYearId || s.academicYearId === academicYearId),
                ).length;
                return (
                  <option key={g.id} value={g.id}>
                    {g.name} ({secCount} section{secCount === 1 ? '' : 's'})
                  </option>
                );
              })}
            </select>
          </div>

          {/* 4. Stream — STRICTLY ONLY for Grades 11 and 12 */}
          {needsStream && (
            <div>
              <label htmlFor="assign-stream" className="block font-bold text-slate-700 mb-1">
                4. Academic Stream (Grades 11–12) *
              </label>
              <select
                id="assign-stream"
                value={streamId}
                onChange={(e) => handleStreamChange(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-emerald-300 bg-emerald-50/40 font-medium"
                required
              >
                <option value="">Select Stream (Natural / Social Science)…</option>
                {(assignmentOptions?.streams || []).map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 5. Section */}
          <div>
            <label htmlFor="assign-section" className="block font-bold text-slate-700 mb-1">
              {needsStream ? '5. Section *' : '4. Section *'}
            </label>
            <select
              id="assign-section"
              value={sectionId}
              onChange={(e) => handleSectionChange(e.target.value)}
              disabled={!gradeId || filteredSections.length === 0}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium disabled:bg-slate-50 disabled:text-slate-400"
              required
            >
              <option value="">
                {!gradeId
                  ? 'Select Grade first…'
                  : filteredSections.length === 0
                    ? `No sections configured for ${selectedGrade?.name || 'grade'}`
                    : 'Select Section…'}
              </option>
              {filteredSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.gradeName} - {s.name}
                  {needsStream && s.streamName ? ` (${s.streamName})` : ''} · {s.enrolledCount ?? 0}/{s.capacity ?? 40} students
                </option>
              ))}
            </select>
          </div>

          {/* 6. Subject / Course (strictly from active Grade+Stream Curriculum) */}
          <div className="lg:col-span-2">
            <label htmlFor="assign-subject" className="block font-bold text-slate-700 mb-1">
              {needsStream ? '6. Subject / Course (Active Curriculum) *' : '5. Subject / Course (Active Curriculum) *'}
            </label>
            <select
              id="assign-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              disabled={!gradeId || (needsStream && !streamId) || filteredCourses.length === 0}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium disabled:bg-slate-50 disabled:text-slate-400"
              required
            >
              <option value="">
                {!gradeId
                  ? 'Select Grade first…'
                  : needsStream && !streamId
                    ? 'Select Stream (Natural / Social Science) first to load its courses…'
                    : filteredCourses.length === 0
                      ? 'No active curriculum subjects found for this filter'
                      : `Select Subject / Course (${filteredCourses.length} available)…`}
              </option>
              {filteredCourses.map((c) => {
                const alreadyHasPrimary =
                  sectionId &&
                  allAssignments.some(
                    (a) =>
                      a.isActive &&
                      a.academicYearId === academicYearId &&
                      a.sectionId === sectionId &&
                      a.subjectId === c.subjectId &&
                      a.assignmentRole === 'Primary',
                  );
                return (
                  <option key={c.subjectId} value={c.subjectId}>
                    {c.subjectName} ({c.subjectCode}) · {c.weeklyPeriods}p/wk
                    {!departmentId && c.departmentName ? ` · ${c.departmentName}` : ''}
                    {alreadyHasPrimary ? ' · [Primary Assigned]' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* 7. Teacher */}
          <div>
            <label htmlFor="assign-teacher" className="block font-bold text-slate-700 mb-1">
              {needsStream ? '7. Teacher *' : '6. Teacher *'}
            </label>
            <select
              id="assign-teacher"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              disabled={!subjectId}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium disabled:bg-slate-50 disabled:text-slate-400"
              required
            >
              <option value="">
                {!subjectId ? 'Select Subject / Course first…' : 'Select Teacher…'}
              </option>
              {matchedTeachers.length > 0 && (
                <optgroup label="Eligible Teachers (Same Department & Qualified Subject)">
                  {matchedTeachers.map((t) => {
                    const isDup =
                      sectionId &&
                      allAssignments.some(
                        (a) =>
                          a.isActive &&
                          a.academicYearId === academicYearId &&
                          a.sectionId === sectionId &&
                          a.subjectId === subjectId &&
                          a.employeeId === t.employeeId,
                      );
                    return (
                      <option key={t.employeeId} value={t.employeeId} disabled={Boolean(isDup)}>
                        {t.fullName} ({t.employeeCode} · {t.teachingMajor || t.departmentName || 'Faculty'} · {t.activeAssignmentCount ?? 0}/{t.maxWorkload ?? 24})
                        {isDup ? ' — Already Assigned' : ''}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {otherTeachers.length > 0 && (
                <optgroup label="Ineligible Teachers (Qualification / Department Rule)">
                  {otherTeachers.map((t) => (
                    <option key={t.employeeId} value={t.employeeId} disabled>
                      {t.fullName} ({t.employeeCode}) — {ineligibleReasons[t.employeeId] || 'Not qualified / different department'}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* 8. Role */}
          <div>
            <label htmlFor="assign-role" className="block font-bold text-slate-700 mb-1">
              {needsStream ? '8. Assignment Role' : '7. Assignment Role'}
            </label>
            <select
              id="assign-role"
              value={assignmentRole}
              onChange={(e) => setAssignmentRole(e.target.value as 'Primary' | 'CoTeacher')}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium"
            >
              <option value="Primary">Primary Teacher (Main Instructor)</option>
              <option value="CoTeacher">Co-Teacher (Supporting)</option>
            </select>
          </div>

          {/* Diagnostics & Helpful Notices */}
          {selectedCourse && !canManageSelectedDept && (
            <div className="md:col-span-2 lg:col-span-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <strong>Read-only scope notice:</strong> <strong>{selectedCourse.subjectName}</strong> belongs to{' '}
              <strong>{selectedCourse.departmentName || 'another department'}</strong>, which is outside your active Department Head appointment(s). To assign teachers or review marks for this department under Mafed permissions, the School Director must grant an active <strong>DepartmentHead</strong> appointment for it.
            </div>
          )}

          {selectedCourse && canManageSelectedDept && matchedTeachers.length === 0 && (
            <div className="md:col-span-2 lg:col-span-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <strong>Qualification rule:</strong> No active teacher currently belongs to{' '}
              <strong>{selectedCourse.departmentName || 'this department'}</strong> with{' '}
              <strong>{selectedCourse.subjectName}</strong> authorized in their HR profile. Assign or update a teacher&apos;s Department and{' '}
              <strong>Qualified Subjects</strong> via <strong>HR &rarr; Employees</strong> before assigning classes.
            </div>
          )}

          {gradeId && filteredSections.length === 0 && (
            <div className="md:col-span-2 lg:col-span-4 rounded-xl border border-amber-200 bg-amber-50 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-900">
              <span>
                <strong>No active sections found</strong> for {selectedGrade?.name}
                {needsStream && effectiveStreamId
                  ? ` (${assignmentOptions?.streams?.find((s) => s.id === effectiveStreamId)?.name || 'Selected Stream'})`
                  : ''}{' '}
                in {selectedYear?.name || 'this academic year'}. Ask the Registrar to create sections for this grade in{' '}
                <strong>Registrar → Sections</strong> so teachers can be assigned. Active courses for {selectedGrade?.name} are still previewable in the Subject list.
              </span>
            </div>
          )}

          {slotConflictInfo?.sameTeacher && (
            <div className="md:col-span-2 lg:col-span-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-semibold">
              Duplicate prevented: This teacher is already actively assigned to this subject and section for {selectedYear?.name}.
            </div>
          )}
          {!slotConflictInfo?.sameTeacher && slotConflictInfo?.existingPrimary && (
            <div className="md:col-span-2 lg:col-span-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Note: <strong>{slotConflictInfo.existingPrimary.teacherName}</strong> is already the active <strong>Primary Teacher</strong> for this subject and section. Switch Assignment Role to <strong>Co-Teacher</strong> or edit/reassign the existing row below.
            </div>
          )}

          <div className="md:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              {selectedCourse
                ? `Selected Course: ${selectedCourse.subjectName} (${selectedCourse.subjectCode}) · Dept: ${selectedCourse.departmentName || 'General'} · ${selectedCourse.weeklyPeriods} periods/wk`
                : 'Select Grade, Section (if available), and Subject to assign a teacher.'}
            </span>
            <Button
              type="submit"
              disabled={
                submitting ||
                !canManageSelectedDept ||
                !academicYearId ||
                !gradeId ||
                (needsStream && !streamId) ||
                !sectionId ||
                !subjectId ||
                !employeeId ||
                Boolean(slotConflictInfo?.sameTeacher) ||
                Boolean(slotConflictInfo?.existingPrimary)
              }
              className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold px-6 cursor-pointer"
            >
              {submitting ? 'Assigning…' : 'Assign Teacher'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Unassigned Curriculum Slots & Uncovered Sections Panel */}
      {coverage && (coverage.uncoveredSlots.length > 0 || (coverage.unassignedSections?.length ?? 0) > 0) && (
        <Card className="p-5 bg-amber-50/60 border-amber-200 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-700" />
                <span>Unassigned Subjects &amp; Uncovered Section Slots ({coverage.uncoveredSlots.length})</span>
              </h2>
              <p className="text-[11px] text-amber-900/80 mt-0.5">
                Active curriculum subjects in active sections that do not yet have an assigned teacher. Click Assign Now to load the slot directly into the form.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowGapPanel((v) => !v)}
              className="text-xs font-bold bg-white border-amber-300 text-amber-900 cursor-pointer"
            >
              {showGapPanel ? 'Hide Gaps' : 'Show Gaps'}
            </Button>
          </div>

          {showGapPanel && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {coverage.uncoveredSlots.map((slot) => (
                <div
                  key={`${slot.sectionId}::${slot.subjectId}`}
                  className="bg-white border border-amber-200 rounded-lg p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">
                      {slot.subjectName} <span className="font-mono text-[10px] text-slate-500">({slot.subjectCode})</span>
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {slot.sectionLabel}
                      {slot.departmentName ? ` · ${slot.departmentName}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => prefillFromUncovered(slot)}
                    className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-[11px] font-bold h-7 px-2.5 shrink-0 cursor-pointer"
                  >
                    Assign
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Assignment Management Table with Search & Filters */}
      <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B1843]" />
                <span>Teaching Assignments Registry</span>
                <span className="text-xs font-mono font-normal text-slate-500">
                  ({filteredAssignments.length} shown)
                </span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Search, filter, edit/reassign, or deactivate teaching assignments across academic years, grades, streams, sections, and courses.
              </p>
            </div>
            {(searchQuery || filterDepartmentId || filterGradeId || filterSectionId || filterSubjectId || filterTeacherId || filterStatus !== 'Active') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setFilterDepartmentId('');
                  setFilterGradeId('');
                  setFilterSectionId('');
                  setFilterSubjectId('');
                  setFilterTeacherId('');
                  setFilterStatus('Active');
                }}
                className="text-xs font-bold cursor-pointer self-start sm:self-auto"
              >
                <FilterX className="w-3.5 h-3.5 mr-1" /> Reset Filters
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search teacher, subject, department, grade, or section..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <select
              aria-label="Filter table by academic year"
              value={academicYearId}
              onChange={(e) => handleAcademicYearChange(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium"
            >
              {(assignmentOptions?.academicYears || []).map((y) => (
                <option key={y.id} value={y.id}>
                  Year: {y.name}{y.isActive ? ' (Current)' : ''}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter table by department"
              value={filterDepartmentId}
              onChange={(e) => setFilterDepartmentId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="">All Departments</option>
              {(assignmentOptions?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter table by grade"
              value={filterGradeId}
              onChange={(e) => {
                setFilterGradeId(e.target.value);
                setFilterSectionId('');
              }}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="">All Grades (9–12)</option>
              {(assignmentOptions?.grades || []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter table by section"
              value={filterSectionId}
              onChange={(e) => setFilterSectionId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="">All Sections</option>
              {(assignmentOptions?.sections || [])
                .filter((s) => !filterGradeId || s.gradeId === filterGradeId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
            </select>
            <select
              aria-label="Filter table by subject"
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="">All Subjects</option>
              {(assignmentOptions?.subjects || [])
                .filter((s) => !filterDepartmentId || s.departmentId === filterDepartmentId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
            </select>
            <div className="flex gap-2">
              <select
                aria-label="Filter table by teacher"
                value={filterTeacherId}
                onChange={(e) => setFilterTeacherId(e.target.value)}
                className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <option value="">All Teachers</option>
                {effectiveFaculty.map((t) => (
                  <option key={t.employeeId} value={t.employeeId}>
                    {t.fullName}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter table by status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'Active' | 'All' | 'Inactive')}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold shrink-0"
              >
                <option value="Active">Active</option>
                <option value="All">All</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading && allAssignments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
              <span>Loading teaching assignments...</span>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No teaching assignments matched the active filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Teacher</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-3">Grade</th>
                  <th className="py-3 px-3">Stream</th>
                  <th className="py-3 px-3">Section</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-3">Academic Year</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAssignments.map((row) => {
                  const showStream = Boolean(
                    row.requiresStream ?? (row.gradeNumber !== null && row.gradeNumber >= 11),
                  );
                  const isBusy = busyActionId === row.id;
                  return (
                    <tr key={row.id} className={`hover:bg-slate-50/70 ${!row.isActive ? 'opacity-70 bg-slate-50/40' : ''}`}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.teacherName}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {row.employeeCode} · {row.assignmentRole === 'CoTeacher' ? 'Co-Teacher' : 'Primary'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{row.departmentName || '—'}</td>
                      <td className="py-3 px-3 font-semibold text-slate-900">{row.gradeName || '—'}</td>
                      <td className="py-3 px-3">
                        {showStream && row.streamName ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                            {row.streamName}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700 font-medium">{row.sectionName || row.sectionLabel}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#0B1843]">{row.subjectName}</span>
                        {row.subjectCode && (
                          <span className="ml-1.5 text-[10px] font-mono text-slate-500">({row.subjectCode})</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">{row.academicYearName}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            row.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {row.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(row)}
                          className="inline-flex items-center gap-1 text-[#0B1843] font-bold hover:underline cursor-pointer disabled:opacity-50"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                        {row.isActive ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeactivate(row)}
                            className="inline-flex items-center gap-1 text-red-700 font-bold hover:underline cursor-pointer disabled:opacity-50"
                          >
                            <Power className="w-3 h-3" /> Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReactivate(row)}
                            className="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline cursor-pointer disabled:opacity-50"
                          >
                            Reactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Faculty Multi-Grade & Multi-Section Load Overview */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Teacher Workload &amp; Multi-Class Overview ({effectiveFaculty.length})
          </h2>
          <p className="text-[11px] text-slate-500">
            View multi-grade, multi-section, and multi-subject distribution per teacher.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {effectiveFaculty.map((member) => {
            const memberAssignments = member.assignments || [];
            const isAssigned = (member.assignmentStatus || (memberAssignments.length > 0 ? 'ASSIGNED' : 'AWAITING_ASSIGNMENT')) === 'ASSIGNED';
            const distinctGrades = [...new Set(memberAssignments.map((a) => a.gradeName).filter(Boolean))];
            return (
              <Card key={member.employeeId} className="p-5 bg-white border-slate-200 shadow-sm space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{member.fullName}</h3>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {member.employeeCode} {member.departmentName ? `· ${member.departmentName}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                        isAssigned
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {isAssigned ? 'ASSIGNED' : 'AWAITING'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                      Load: {memberAssignments.length}/{member.maxWorkload ?? 24}
                    </span>
                    {distinctGrades.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] font-semibold">
                        Grades: {distinctGrades.join(', ')}
                      </span>
                    )}
                    {member.teachingMajor && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        Major: {member.teachingMajor}
                      </span>
                    )}
                  </div>

                  {memberAssignments.length === 0 ? (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      No active assignments yet for this academic year.
                    </p>
                  ) : (
                    <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                      {memberAssignments.map((a) => (
                        <div
                          key={a.id}
                          className="text-[11px] px-2.5 py-1.5 rounded border border-slate-100 bg-slate-50 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 truncate">
                            {a.subjectName} · {a.sectionLabel}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">{a.assignmentRole}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterTeacherId(member.employeeId);
                      setFilterStatus('Active');
                    }}
                    className="text-[#0B1843] font-bold hover:underline cursor-pointer"
                  >
                    Filter Table ({memberAssignments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeId(member.employeeId);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-emerald-700 font-bold hover:underline cursor-pointer"
                  >
                    + Add Class
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Edit / Reassign Modal */}
      {editingRow && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0B1843]" />
                  <span>Edit / Reassign Teaching Assignment</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Reassign this subject to another teacher, update the role, or move the assignment to another valid grade/section/course.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingRow(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Academic Year</label>
                <select
                  value={editAcademicYearId}
                  onChange={(e) => {
                    setEditAcademicYearId(e.target.value);
                    setEditStreamId('');
                    setEditSectionId('');
                    setEditSubjectId('');
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  required
                >
                  {(assignmentOptions?.academicYears || []).map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Department</label>
                <select
                  value={editDepartmentId}
                  onChange={(e) => {
                    setEditDepartmentId(e.target.value);
                    setEditSubjectId('');
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="">All Departments</option>
                  {(assignmentOptions?.departments || []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Grade (9–12)</label>
                <select
                  value={editGradeId}
                  onChange={(e) => {
                    setEditGradeId(e.target.value);
                    setEditStreamId('');
                    setEditSectionId('');
                    setEditSubjectId('');
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  required
                >
                  {(assignmentOptions?.grades || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {editNeedsStream && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Academic Stream (Grades 11–12)</label>
                  <select
                    value={editStreamId}
                    onChange={(e) => {
                      setEditStreamId(e.target.value);
                      setEditSectionId('');
                      setEditSubjectId('');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-emerald-300 bg-emerald-50/40"
                    required
                  >
                    <option value="">Select Stream…</option>
                    {(assignmentOptions?.streams || []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Section</label>
                <select
                  value={editSectionId}
                  onChange={(e) => setEditSectionId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  required
                >
                  <option value="">Select Section…</option>
                  {editFilteredSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Subject / Course</label>
                <select
                  value={editSubjectId}
                  onChange={(e) => setEditSubjectId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  required
                >
                  <option value="">Select Course…</option>
                  {editFilteredCourses.map((c) => (
                    <option key={c.subjectId} value={c.subjectId}>
                      {c.subjectName} ({c.subjectCode}) {c.departmentName ? `· ${c.departmentName}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Teacher</label>
                <select
                  value={editEmployeeId}
                  onChange={(e) => setEditEmployeeId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  required
                >
                  {editTeachers.matched.length > 0 && (
                    <optgroup label="Eligible Teachers (Same Department & Qualified)">
                      {editTeachers.matched.map((t) => (
                        <option key={t.employeeId} value={t.employeeId}>
                          {t.fullName} ({t.employeeCode} · {t.teachingMajor || t.departmentName || 'Faculty'})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {editTeachers.other.length > 0 && (
                    <optgroup label="Ineligible (Qualification / Department Rule)">
                      {editTeachers.other.map((t) => (
                        <option key={t.employeeId} value={t.employeeId} disabled>
                          {t.fullName} ({t.employeeCode}) — {editTeachers.reasons[t.employeeId] || 'Ineligible'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Assignment Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as 'Primary' | 'CoTeacher')}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="Primary">Primary Teacher</option>
                  <option value="CoTeacher">Co-Teacher</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Assignment Status</label>
                <select
                  value={editActive ? 'Active' : 'Inactive'}
                  onChange={(e) => setEditActive(e.target.value === 'Active')}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              {editFilteredSections.length === 0 && (
                <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  No active sections exist for {editSelectedGrade?.name || 'the selected grade'}
                  {editNeedsStream && editStreamId ? ' and stream' : ''} in this academic year.
                </div>
              )}

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingRow(null)}
                  className="text-xs font-bold cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={busyActionId === editingRow.id || !editSectionId || !editSubjectId || !editEmployeeId}
                  className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold cursor-pointer"
                >
                  {busyActionId === editingRow.id ? 'Saving…' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
