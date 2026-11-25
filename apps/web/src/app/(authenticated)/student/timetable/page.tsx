'use client';

import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  User,
  FlaskConical,
  Printer,
  ChevronRight,
  BookOpen,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;

export default function StudentTimetablePage() {
  const { timetable, profile } = useStudentStore();
  const [selectedDay, setSelectedDay] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const filteredPeriods =
    selectedDay === 'All'
      ? timetable
      : timetable.filter((p) => p.dayOfWeek === selectedDay);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <CalendarIcon className="w-4 h-4 text-stitch-gold" />
            <span>Official Academic Timetable · Semester I (2017 E.C.)</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Class Schedule & Laboratory Hours
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Grade {profile.grade} · Section {profile.section} · {profile.stream} · Homeroom: {profile.homeroomTeacher}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                viewMode === 'grid' ? 'bg-white shadow-2xs text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Weekly Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                viewMode === 'list' ? 'bg-white shadow-2xs text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Day List
            </button>
          </div>

          <Button
            onClick={handlePrint}
            variant="outline"
            className="text-xs font-bold border-slate-300"
          >
            <Printer className="w-4 h-4 mr-1 text-slate-600" />
            Print Timetable
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Official Class Schedule: Set centrally by the Academic Vice Principal and Timetable Committee. Room assignments and practical laboratory slots are synchronized institutional master records."
      />

      {/* Day Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setSelectedDay('All')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
            selectedDay === 'All'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Entire Week (Mon–Fri)
        </button>
        {DAYS.map((day) => (
          <button
            key={day}
            onClick={() => setSelectedDay(day)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
              selectedDay === day
                ? 'bg-stitch-primary text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
            }`}
          >
            {day}
          </button>
        ))}
      </div>

      {/* Grid or List View */}
      {viewMode === 'grid' && selectedDay === 'All' ? (
        /* 5-Column Weekly Matrix */
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {DAYS.map((day) => {
            const dayPeriods = timetable
              .filter((p) => p.dayOfWeek === day)
              .sort((a, b) => a.periodNo - b.periodNo);

            return (
              <div key={day} className="space-y-3">
                <div className="bg-stitch-primary/10 border border-stitch-primary/20 px-3 py-2 rounded-xl text-center">
                  <span className="text-xs font-bold text-stitch-primary block uppercase tracking-wider">
                    {day}
                  </span>
                  <span className="text-[10px] text-slate-500">{dayPeriods.length} Periods</span>
                </div>

                <div className="space-y-2.5">
                  {dayPeriods.map((p) => (
                    <Card
                      key={`${day}-${p.periodNo}`}
                      className="p-3.5 bg-white border-stitch-border hover:border-stitch-primary/40 transition-all shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold font-mono text-slate-400">
                          P0{p.periodNo} · {p.startTime}
                        </span>
                        {p.isLab && (
                          <span className="text-[9px] font-bold bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">
                            Lab
                          </span>
                        )}
                      </div>

                      <h4 className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">
                        {p.subjectName}
                      </h4>

                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                        <span className="truncate">{p.teacherName.split(' ')[0]}</span>
                        <span className="font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                          {p.classroom}
                        </span>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Detailed List View */
        <div className="space-y-4">
          {filteredPeriods.map((p, idx) => (
            <Card
              key={idx}
              className="p-5 bg-white border-stitch-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-stitch-primary/40 transition-all shadow-2xs"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-stitch-surface border border-stitch-border flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Period</span>
                  <span className="text-sm font-mono font-bold text-slate-800">0{p.periodNo}</span>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{p.dayOfWeek}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      {p.startTime} – {p.endTime}
                    </span>
                    {p.isLab && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded">
                        <FlaskConical className="w-3 h-3" />
                        Practical Lab Session
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 mt-1">{p.subjectName}</h3>

                  <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{p.teacherName}</span>
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1 font-mono">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{p.classroom}</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="sm:self-center self-start">
                <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-slate-50 border border-slate-200 text-slate-700">
                  {p.subjectCode}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Institutional Bell Schedule Reference */}
      <Card className="p-6 bg-white border-stitch-border mt-8">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
          <Clock className="w-4 h-4 text-stitch-gold-700" />
          Standard Secondary Bell Schedule (Monday – Friday)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Assembly</span>
            <span className="font-mono text-slate-800 font-bold text-xs">08:00–08:25</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 1</span>
            <span className="font-mono text-slate-800 font-bold text-xs">08:30–09:15</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 2</span>
            <span className="font-mono text-slate-800 font-bold text-xs">09:20–10:05</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 3</span>
            <span className="font-mono text-slate-800 font-bold text-xs">10:10–10:55</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 4</span>
            <span className="font-mono text-slate-800 font-bold text-xs">11:00–11:45</span>
          </div>
          <div className="p-2.5 bg-amber-50 rounded-lg text-center border border-amber-200">
            <span className="text-[10px] text-amber-700 font-bold block uppercase">Lunch</span>
            <span className="font-mono text-amber-900 font-bold text-xs">11:45–13:00</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 5</span>
            <span className="font-mono text-slate-800 font-bold text-xs">13:05–13:50</span>
          </div>
          <div className="p-2.5 bg-slate-50 rounded-lg text-center border border-slate-100">
            <span className="text-[10px] text-slate-400 font-bold block uppercase">Period 6 & 7</span>
            <span className="font-mono text-slate-800 font-bold text-xs">13:55–15:25</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
