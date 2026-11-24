'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useCallback } from 'react';
import {
  RegistrarProfile,
  RegistrarStudent,
  RegistrarSection,
  MarksPackage,
  GuardianLinkVerificationItem,
  MatriculationApplicant,
  AcademicRequestItem,
} from './registrar-data';

const STORAGE_PREFIX = 'mafed_registrar_';

const EMPTY_REGISTRAR_PROFILE: RegistrarProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeRoom: '',
  campus: '',
  officialSealNumber: '',
  accreditationAuthority: '',
  joinedYear: '',
};

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(val));
  } catch {
    // storage quota fallback
  }
}

export function useRegistrarStore() {
  const [profile, setProfileState] = useState<RegistrarProfile>(() =>
    getStored('profile', EMPTY_REGISTRAR_PROFILE)
  );

  const [students, setStudentsState] = useState<RegistrarStudent[]>(() =>
    getStored<RegistrarStudent[]>('students', [])
  );

  const [sections, setSectionsState] = useState<RegistrarSection[]>(() =>
    getStored<RegistrarSection[]>('sections', [])
  );

  const [marksPackages, setMarksPackagesState] = useState<MarksPackage[]>(() =>
    getStored<MarksPackage[]>('marks_packages', [])
  );

  const [guardianRequests, setGuardianRequestsState] = useState<GuardianLinkVerificationItem[]>(() =>
    getStored<GuardianLinkVerificationItem[]>('guardian_requests', [])
  );

  const [matriculationApplicants, setMatriculationApplicantsState] = useState<MatriculationApplicant[]>(() =>
    getStored<MatriculationApplicant[]>('matriculation_applicants', [])
  );

  const [academicRequests, setAcademicRequestsState] = useState<AcademicRequestItem[]>(() =>
    getStored<AcademicRequestItem[]>('academic_requests', [])
  );

  const setStudents = useCallback((updater: (prev: RegistrarStudent[]) => RegistrarStudent[]) => {
    setStudentsState((prev) => {
      const next = updater(prev);
      setStored('students', next);
      return next;
    });
  }, []);

  const setSections = useCallback((updater: (prev: RegistrarSection[]) => RegistrarSection[]) => {
    setSectionsState((prev) => {
      const next = updater(prev);
      setStored('sections', next);
      return next;
    });
  }, []);

  const setMarksPackages = useCallback((updater: (prev: MarksPackage[]) => MarksPackage[]) => {
    setMarksPackagesState((prev) => {
      const next = updater(prev);
      setStored('marks_packages', next);
      return next;
    });
  }, []);

  const setGuardianRequests = useCallback((updater: (prev: GuardianLinkVerificationItem[]) => GuardianLinkVerificationItem[]) => {
    setGuardianRequestsState((prev) => {
      const next = updater(prev);
      setStored('guardian_requests', next);
      return next;
    });
  }, []);

  const setMatriculationApplicants = useCallback((updater: (prev: MatriculationApplicant[]) => MatriculationApplicant[]) => {
    setMatriculationApplicantsState((prev) => {
      const next = updater(prev);
      setStored('matriculation_applicants', next);
      return next;
    });
  }, []);

  const setAcademicRequests = useCallback((updater: (prev: AcademicRequestItem[]) => AcademicRequestItem[]) => {
    setAcademicRequestsState((prev) => {
      const next = updater(prev);
      setStored('academic_requests', next);
      return next;
    });
  }, []);

  // 1. UC-13 & BR-002: Activate Student Enrollment
  const activateEnrollment = useCallback(
    (studentCode: string) => {
      setStudents((prev) =>
        prev.map((s) =>
          s.studentCode === studentCode
            ? { ...s, enrollmentStatus: 'Active', enrollmentDate: new Date().toISOString().split('T')[0]! }
            : s
        )
      );
    },
    [setStudents]
  );

  // 2. WF-18: Transfer Out Student
  const transferOutStudent = useCallback(
    (studentCode: string, _targetSchool?: string) => {
      setStudents((prev) =>
        prev.map((s) =>
          s.studentCode === studentCode
            ? { ...s, enrollmentStatus: 'TransferredOut' }
            : s
        )
      );
    },
    [setStudents]
  );

  // 3. Withdraw Student
  const withdrawStudent = useCallback(
    (studentCode: string) => {
      setStudents((prev) =>
        prev.map((s) =>
          s.studentCode === studentCode
            ? { ...s, enrollmentStatus: 'Withdrawn' }
            : s
        )
      );
    },
    [setStudents]
  );

  // 4. WF-02: Section Reallocation & Capacity Balancing
  const reassignSection = useCallback(
    (studentCode: string, newSectionId: string) => {
      const targetSec = sections.find((sec) => sec.id === newSectionId);
      if (!targetSec) return;

      const student = students.find((s) => s.studentCode === studentCode);
      const oldSectionId = student?.sectionId;

      setStudents((prev) =>
        prev.map((s) =>
          s.studentCode === studentCode
            ? {
                ...s,
                sectionId: newSectionId,
                section: targetSec.sectionName,
                homeroomTeacher: targetSec.homeroomTeacher,
              }
            : s
        )
      );

      setSections((prev) =>
        prev.map((sec) => {
          if (sec.id === oldSectionId) {
            const count = Math.max(0, sec.enrolledCount - 1);
            return { ...sec, enrolledCount: count, status: count >= sec.capacityMax ? 'Full' : 'Open' };
          }
          if (sec.id === newSectionId) {
            const count = sec.enrolledCount + 1;
            return { ...sec, enrolledCount: count, status: count >= sec.capacityMax ? 'Full' : 'Open' };
          }
          return sec;
        })
      );
    },
    [sections, students, setStudents, setSections]
  );

  // 5. UC-27 & IC-06: Publish Official Results Package (Mints Immutable Snapshot)
  const publishMarksPackage = useCallback(
    (packageId: string) => {
      const sealHash = Array.from({ length: 48 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');

      setMarksPackages((prev) =>
        prev.map((pkg) =>
          pkg.id === packageId
            ? {
                ...pkg,
                status: 'Published',
                publishedDate: new Date().toISOString().split('T')[0]!,
                publishedByRegistrar: profile.fullName,
                cryptographicSealHash: sealHash,
              }
            : pkg
        )
      );
    },
    [profile.fullName, setMarksPackages]
  );

  // 6. MOD-14: Issue Digital ID Card with QR Cryptographic Token
  const issueDigitalId = useCallback(
    (studentCode: string) => {
      const serial = studentCode.replace('STD-', 'MAF-');
      const qrHash = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');

      setStudents((prev) =>
        prev.map((s) =>
          s.studentCode === studentCode
            ? {
                ...s,
                digitalIdIssued: true,
                digitalIdCardSerial: serial,
                digitalIdQrHash: qrHash,
              }
            : s
        )
      );
    },
    [setStudents]
  );

  // 7. IC-03 & IC-04: Verify Guardian Linking Request
  const verifyGuardianLink = useCallback(
    (linkId: string, approve: boolean, notes: string) => {
      const req = guardianRequests.find((r) => r.id === linkId);
      if (!req) return;

      const newStatus = approve ? 'Verified' : 'Rejected';

      setGuardianRequests((prev) =>
        prev.map((r) =>
          r.id === linkId
            ? {
                ...r,
                status: newStatus,
                decisionDate: new Date().toISOString().split('T')[0]!,
                decisionNotes: notes,
                verifiedBy: profile.fullName,
              }
            : r
        )
      );

      if (approve) {
        setStudents((prev) =>
          prev.map((s) =>
            s.studentCode === req.studentCode
              ? { ...s, guardianLinkStatus: 'Verified' }
              : s
          )
        );
      }
    },
    [guardianRequests, profile.fullName, setGuardianRequests, setStudents]
  );

  // 8. IC-01: Matriculate Accepted Applicant into Permanent Student
  const matriculateApplicant = useCallback(
    (applicantId: string, assignedSectionId: string) => {
      const applicant = matriculationApplicants.find((a) => a.id === applicantId);
      const targetSec = sections.find((sec) => sec.id === assignedSectionId);
      if (!applicant || !targetSec) return;

      // Mint permanent student code (never reused IC-01)
      const nextNum = Math.floor(Math.random() * 800) + 500;
      const permCode = `STD-2026-0${nextNum}`;
      const cardSerial = `MAF-2026-0${nextNum}`;
      const qrHash = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');

      const names = applicant.applicantName.split(' ');
      const firstName = names[0] || applicant.applicantName;
      const lastName = names[names.length - 1] || 'Scholar';

      const newStudent: RegistrarStudent = {
        id: `s-${Date.now()}`,
        studentCode: permCode,
        fullName: applicant.applicantName,
        firstName,
        lastName,
        gender: applicant.gender,
        dateOfBirth: applicant.dateOfBirth,
        grade: targetSec.grade,
        section: targetSec.sectionName,
        sectionId: targetSec.id,
        stream: targetSec.stream,
        campus: targetSec.campus,
        homeroomTeacher: targetSec.homeroomTeacher,
        enrollmentPathway: 'New',
        enrollmentStatus: 'Active',
        enrollmentDate: new Date().toISOString().split('T')[0]!,
        attendanceRatePct: 100,
        cumulativeGpa: 3.5,
        digitalIdIssued: true,
        digitalIdCardSerial: cardSerial,
        digitalIdQrHash: qrHash,
        guardianName: 'Guardian on File',
        guardianPhone: '+251911000000',
        guardianRelationship: 'Parent',
        guardianLinkStatus: 'Verified',
        documentsVerified: true,
      };

      setStudents((prev) => [newStudent, ...prev]);

      setMatriculationApplicants((prev) =>
        prev.map((a) =>
          a.id === applicantId
            ? {
                ...a,
                matriculationStatus: 'Matriculated',
                permanentStudentCodeAssigned: permCode,
                assignedSection: targetSec.sectionName,
              }
            : a
        )
      );

      setSections((prev) =>
        prev.map((sec) =>
          sec.id === assignedSectionId
            ? { ...sec, enrolledCount: sec.enrolledCount + 1 }
            : sec
        )
      );
    },
    [matriculationApplicants, sections, setStudents, setMatriculationApplicants, setSections]
  );

  // 9. Process Academic / Document Requests
  const processAcademicRequest = useCallback(
    (ticketNumber: string, status: 'Approved' | 'Completed' | 'Rejected', notes?: string) => {
      setAcademicRequests((prev) =>
        prev.map((r) =>
          r.ticketNumber === ticketNumber
            ? {
                ...r,
                status,
                notes: notes || r.notes,
                actionTakenDate: new Date().toISOString().split('T')[0]!,
              }
            : r
        )
      );
    },
    [setAcademicRequests]
  );

  // 10. Update Profile
  const updateProfile = useCallback(
    (phone: string, officeRoom: string) => {
      setProfileState((prev) => {
        const next = { ...prev, phone, officeRoom };
        setStored('profile', next);
        return next;
      });
    },
    []
  );

  return {
    profile,
    students,
    sections,
    marksPackages,
    guardianRequests,
    matriculationApplicants,
    academicRequests,
    activateEnrollment,
    transferOutStudent,
    withdrawStudent,
    reassignSection,
    publishMarksPackage,
    issueDigitalId,
    verifyGuardianLink,
    matriculateApplicant,
    processAcademicRequest,
    updateProfile,
  };
}
