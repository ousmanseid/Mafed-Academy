'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  LayoutDashboard,
  Users,
  Shield,
  BookOpen,
  DollarSign,
  GraduationCap,
  FileText,
  LifeBuoy,
  X,
  ArrowRight,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Navigation' | 'Records' | 'Security';
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const COMMAND_REGISTRY: CommandItem[] = [
  { id: '1', title: 'Super Admin Console', subtitle: 'Infrastructure & security telemetry', category: 'Navigation', href: '/admin/super', icon: Shield },
  { id: '2', title: 'School Director Workspace', subtitle: 'Executive appeals & institutional KPIs', category: 'Navigation', href: '/director', icon: FileText },
  { id: '3', title: 'Registrar Roster', subtitle: 'Student enrollment & digital ID issuance', category: 'Navigation', href: '/registrar', icon: GraduationCap },
  { id: '4', title: 'Admissions Funnel', subtitle: 'Applicant dossiers & exam scores', category: 'Navigation', href: '/admissions/portal', icon: Users },
  { id: '5', title: 'Finance & Invoicing', subtitle: 'ETB ledger & payment reconciliation', category: 'Navigation', href: '/finance', icon: DollarSign },
  { id: '6', title: 'Teacher Classroom', subtitle: 'Attendance roll call & continuous assessment', category: 'Navigation', href: '/teacher', icon: BookOpen },
  { id: '7', title: 'Student Dossier: Dawit Alemu', subtitle: 'STD-2024-0019 · Grade 11-A STEM', category: 'Records', href: '/student', icon: GraduationCap },
  { id: '8', title: 'Parent Portal: Haile Family', subtitle: 'Linked wards progress & fee settlement', category: 'Records', href: '/parent', icon: Users },
  { id: '9', title: 'Immutable Audit Trail', subtitle: 'Forensic cryptographic log verification', category: 'Security', href: '/admin/super', icon: Shield },
  { id: '10', title: 'IT Support Helpdesk', subtitle: 'Workstation hardware & network status', category: 'Navigation', href: '/it-support', icon: LifeBuoy },
];

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredCommands = COMMAND_REGISTRY.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.subtitle.toLowerCase().includes(query.toLowerCase()) ||
      c.category.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      } else if (isOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % Math.max(filteredCommands.length, 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % Math.max(filteredCommands.length, 1));
        } else if (e.key === 'Enter' && filteredCommands[selectedIndex]) {
          e.preventDefault();
          handleSelect(filteredCommands[selectedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, filteredCommands, onClose]);

  const handleSelect = (item: CommandItem) => {
    onClose();
    router.push(item.href);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/50 backdrop-blur-xs">
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-stitch-border overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="relative border-b border-slate-100 flex items-center px-4">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a command, module, or student record..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="w-full py-4 px-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Command Items List */}
        <div className="max-h-80 overflow-y-auto p-2 divide-y divide-slate-50">
          {filteredCommands.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No results found for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filteredCommands.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={cn(
                    'w-full p-3 rounded-xl flex items-center justify-between text-left transition-colors',
                    isSelected ? 'bg-stitch-primary-50 text-stitch-primary' : 'hover:bg-slate-50 text-slate-700'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                        isSelected ? 'bg-stitch-primary text-white' : 'bg-slate-100 text-slate-600'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-slate-900 truncate">{item.title}</span>
                      <span className="block text-[11px] text-slate-500 truncate">{item.subtitle}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      {item.category}
                    </span>
                    {isSelected && <ArrowRight className="w-3.5 h-3.5 text-stitch-gold-700" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold">
                ↑↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold">
                ↵
              </kbd>{' '}
              Select
            </span>
          </div>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold">
              ESC
            </kbd>{' '}
            Close
          </span>
        </div>
      </div>
    </div>
  );
};
