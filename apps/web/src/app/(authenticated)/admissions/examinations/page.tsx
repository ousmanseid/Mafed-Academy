'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  Clock,
  CheckCircle2,
  Calendar,
  Building,
  Users,
  Search,
  Filter,
  Award,
  Edit3,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function AdmissionsExaminationsPage() {
  const { exams, applicants, recordExamScore } = useAdmissionsStore();
  const [scoringAppId, setScoringAppId] = useState<string | null>(null);
  const [examScore, setExamScore] = useState<number>(75);
  const [interviewScore, setInterviewScore] = useState<number>(40);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSaveScore = async (appId: string) => {
    try {
      await recordExamScore(appId, examScore, interviewScore);
      setFeedback(`Candidate ${appId}: entrance assessment score persisted successfully.`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Failed to persist entrance assessment score.');
    }
    setScoringAppId(null);
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Entrance Evaluation · REQ-ADM-04
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Entrance Examinations & Scholastic Assessment
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Coordinate entrance testing schedules, invigilation dockets, and record aptitude assessment results.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Exam Sessions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {exams.map((exam) => (
          <Card
            key={exam.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  {exam.examCode}
                </span>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {exam.title}
                </h3>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  exam.status === 'Completed'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-blue-50 text-blue-800'
                }`}
              >
                {exam.status}
              </span>
            </div>

            <div className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Date: {exam.examDate}</span>
              </div>
              <div className="flex items-center gap-2">
                <Building className="w-3.5 h-3.5 text-slate-400" />
                <span>Location: {exam.hallLocation}</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Candidates: {exam.candidatesScheduled} Scheduled · {exam.completedScoringCount} Scored
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              Lead Invigilator: <strong>{exam.invigilatorName}</strong>
            </div>
          </Card>
        ))}
      </div>

      {/* Score Recording Modal */}
      {scoringAppId && (
        <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">
              Record Entrance Scores for Candidate: {scoringAppId}
            </h3>
            <button
              onClick={() => setScoringAppId(null)}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Written Examination Score (0 - 100%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={examScore}
                onChange={(e) => setExamScore(Number(e.target.value))}
                className="rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Scholastic Interview Score (0 - 50)
              </label>
              <Input
                type="number"
                min={0}
                max={50}
                value={interviewScore}
                onChange={(e) => setInterviewScore(Number(e.target.value))}
                className="rounded-xl text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setScoringAppId(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleSaveScore(scoringAppId)}
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl"
            >
              Save Assessment Results
            </Button>
          </div>
        </Card>
      )}

      {/* Candidates Scoring Docket */}
      <div className="space-y-4">
        <h2 className="text-base font-serif font-black text-slate-900">
          Candidate Assessment Docket
        </h2>

        <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="py-3 px-6">Application Ref</th>
                <th className="py-3 px-4">Candidate Name</th>
                <th className="py-3 px-4">Target Cohort</th>
                <th className="py-3 px-4">Exam Score</th>
                <th className="py-3 px-4">Interview</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {applicants.map((app) => (
                <tr key={app.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-6 font-mono font-bold text-slate-900">
                    {app.applicationNumber}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-800">{app.fullName}</td>
                  <td className="py-3 px-4 text-slate-600">{app.gradeTarget}</td>
                  <td className="py-3 px-4">
                    {app.entranceExamScore !== undefined ? (
                      <span className="font-bold text-slate-900">{app.entranceExamScore}%</span>
                    ) : (
                      <span className="text-slate-400 italic">Not evaluated</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {app.interviewScore !== undefined ? (
                      <span className="font-bold text-slate-900">{app.interviewScore} / 50</span>
                    ) : (
                      <span className="text-slate-400 italic">—</span>
                    )}
                  </td>
                  <td className="py-3 px-6 text-right">
                    <Button
                      onClick={() => {
                        setScoringAppId(app.id);
                        setExamScore(app.entranceExamScore || 75);
                        setInterviewScore(app.interviewScore || 40);
                      }}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold rounded-lg px-2.5 py-1"
                    >
                      <Edit3 className="w-3 h-3 mr-1" />
                      Score
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
