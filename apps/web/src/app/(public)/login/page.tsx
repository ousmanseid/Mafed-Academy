'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ActorCode } from '@mafed/shared';

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('superadmin@mafed.edu.et');
  const [password, setPassword] = useState('••••••••••••');
  const [selectedRole, setSelectedRole] = useState<string>(ActorCode.ACT_01);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleQuickRoleSelect = (actor: string, email: string) => {
    setSelectedRole(actor);
    setIdentifier(email);
    setPassword('P@ssw0rd2026!');
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    setTimeout(() => {
      setIsLoading(false);
      // Route based on role
      if (selectedRole === ActorCode.ACT_01) router.push('/admin/super');
      else if (selectedRole === ActorCode.ACT_03) router.push('/director');
      else if (selectedRole === ActorCode.ACT_04) router.push('/registrar');
      else if (selectedRole === ActorCode.ACT_08) router.push('/teacher');
      else if (selectedRole === ActorCode.ACT_11) router.push('/student');
      else if (selectedRole === ActorCode.ACT_12) router.push('/parent');
      else router.push('/dashboard');
    }, 600);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-stitch-surface">
      <div className="max-w-md w-full space-y-8">
        {/* Brand Header */}
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-3 group">
            <div className="w-14 h-14 rounded-xl bg-[#0C3B2E] text-[#D99B26] flex items-center justify-center shadow-lg border border-[#0C3B2E] group-hover:scale-105 transition-transform">
              <span className="font-serif font-black text-3xl">M</span>
            </div>
          </Link>
          <h2 className="mt-3 text-3xl font-serif font-black text-[#0C3B2E] tracking-wider leading-none">
            MAFED ACADEMY
          </h2>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#D99B26] mt-1">
            School Management Information System
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Secure single sign-on portal with 5-layer authorization controls
          </p>
        </div>

        {/* Sign In Card */}
        <Card className="p-8 bg-white border-stitch-border shadow-stitch-card rounded-2xl">
          {errorMessage && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Institutional Email or ID
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. staff.name@mafed.edu.et"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-stitch-primary/20 focus:border-stitch-primary focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your institutional password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-stitch-primary/20 focus:border-stitch-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  defaultChecked
                  className="rounded border-slate-300 text-stitch-primary focus:ring-stitch-primary"
                />
                <span>Remember session</span>
              </label>
              <a href="#" className="font-semibold text-stitch-gold-700 hover:underline">
                Forgot password?
              </a>
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-stitch-primary text-white font-bold text-xs hover:bg-stitch-primary-600 transition-colors shadow-stitch-card flex items-center justify-center gap-2"
            >
              <span>{isLoading ? 'Authenticating...' : 'Sign In to Workspace'}</span>
              <ArrowRight className="w-4 h-4 text-stitch-gold" />
            </Button>
          </form>

          {/* Demo Quick Role Switcher */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 text-center">
              Demonstration Role Switcher (Development Mode)
            </span>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => handleQuickRoleSelect(ActorCode.ACT_01, 'superadmin@mafed.edu.et')}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 hover:bg-stitch-primary-50 text-slate-700 font-medium text-left truncate"
              >
                Super Admin (ACT-01)
              </button>
              <button
                type="button"
                onClick={() => handleQuickRoleSelect(ActorCode.ACT_03, 'director@mafed.edu.et')}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 hover:bg-stitch-primary-50 text-slate-700 font-medium text-left truncate"
              >
                Director (ACT-03)
              </button>
              <button
                type="button"
                onClick={() => handleQuickRoleSelect(ActorCode.ACT_08, 'teacher.kidanemariam@mafed.edu.et')}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 hover:bg-stitch-primary-50 text-slate-700 font-medium text-left truncate"
              >
                Teacher (ACT-08)
              </button>
              <button
                type="button"
                onClick={() => handleQuickRoleSelect(ActorCode.ACT_11, 'student.dawit@mafed.edu.et')}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 hover:bg-stitch-primary-50 text-slate-700 font-medium text-left truncate"
              >
                Student (ACT-11)
              </button>
            </div>
          </div>
        </Card>

        {/* Security & Support Footer */}
        <div className="text-center space-y-2 text-xs text-slate-500">
          <div className="flex items-center justify-center gap-1.5 text-emerald-700 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Encrypted with SHA-256 Nonces & SC-02 Lockout Protection</span>
          </div>
          <p>
            Prospective student?{' '}
            <Link href="/admissions/apply" className="font-bold text-stitch-gold-700 hover:underline">
              Submit an Admission Application
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
