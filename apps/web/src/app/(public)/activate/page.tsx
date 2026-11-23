'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  User,
  GraduationCap,
  ArrowRight,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface TokenData {
  studentId: string;
  studentFullName: string;
  username: string;
  grade: string;
  section: string;
  academicYear: string;
  recipientEmail: string;
  isAlreadyActive: boolean;
}

function AccountActivationContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [isLoading, setIsLoading] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenData, setTokenData] = useState<TokenData | null>(null);

  // Form state
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setIsLoading(false);
      setTokenError('No activation token found in link. Please click the full activation link sent to your registered email.');
      return;
    }

    async function verifyToken() {
      try {
        const res = await fetch(`/api/v1/auth/activate?token=${encodeURIComponent(token!)}`);
        const data = await res.json();
        if (data.success && data.data) {
          setTokenData(data.data);
        } else {
          setTokenError(data.error || 'Invalid or expired activation link.');
        }
      } catch (err: any) {
        setTokenError(err.message || 'Network error verifying activation link.');
      } finally {
        setIsLoading(false);
      }
    }

    verifyToken();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (password.length < 8) {
      setFormError('Password must contain at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setFormError('Password confirmation does not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          password,
          confirmPassword,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setIsSuccess(true);
      } else {
        setFormError(data.error || 'Failed to activate account.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Network error activating account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stitch-surface flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8">
      {/* Brand Header */}
      <div className="text-center mb-8">
        <Link href="/" className="inline-flex items-center gap-3 group">
          <div className="w-12 h-12 rounded-2xl bg-stitch-primary text-stitch-gold flex items-center justify-center font-serif font-black text-2xl shadow-md">
            M
          </div>
          <div className="text-left">
            <span className="block text-xl font-serif font-black tracking-wider text-stitch-primary leading-tight">
              MAFED ACADEMY
            </span>
            <span className="block text-[10px] font-bold uppercase tracking-[0.25em] text-stitch-gold-700 leading-none mt-0.5">
              Secure Account Activation
            </span>
          </div>
        </Link>
      </div>

      <div className="max-w-md w-full">
        {/* State 1: Loading Verification */}
        {isLoading && (
          <Card className="p-8 bg-white border-stitch-border text-center space-y-4 shadow-xl rounded-3xl animate-pulse">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-stitch-primary">
              <Lock className="w-6 h-6 animate-spin text-stitch-gold" />
            </div>
            <h2 className="text-lg font-bold text-slate-800">Verifying Activation Credentials...</h2>
            <p className="text-xs text-slate-500">Checking your secure one-time cryptographic link with the institutional registrar.</p>
          </Card>
        )}

        {/* State 2: Invalid or Expired Token */}
        {!isLoading && tokenError && (
          <Card className="p-8 bg-white border-red-200 text-center space-y-5 shadow-xl rounded-3xl">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Activation Link Expired or Invalid</h2>
              <p className="text-xs text-slate-600 mt-2">{tokenError}</p>
            </div>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                href="/login"
                className="w-full py-2.5 px-4 bg-stitch-primary text-white text-xs font-bold rounded-xl hover:bg-stitch-primary-700 transition-colors"
              >
                Go to Portal Login
              </Link>
              <Link
                href="/admissions/requests"
                className="w-full py-2.5 px-4 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200 transition-colors"
              >
                Contact Admissions / Registrar Support
              </Link>
            </div>
          </Card>
        )}

        {/* State 3: Activation Success */}
        {!isLoading && !tokenError && isSuccess && (
          <Card className="p-8 bg-white border-emerald-200 text-center space-y-5 shadow-xl rounded-3xl animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100/70 px-2.5 py-1 rounded-full">
                Account Successfully Activated
              </span>
              <h2 className="text-xl font-serif font-black text-slate-900 mt-2">
                Welcome, {tokenData?.studentFullName}!
              </h2>
              <p className="text-xs text-slate-600 mt-2">
                Your personal password has been securely saved. You can now log into your MAFED student workspace.
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-left text-xs space-y-1 font-mono">
              <div className="text-slate-500 text-[11px]">Your Login Credentials:</div>
              <div className="text-slate-900 font-bold">Username: {tokenData?.username}</div>
              <div className="text-slate-600">Student ID: {tokenData?.studentId}</div>
            </div>

            <Button
              onClick={() => router.push('/login')}
              className="w-full py-3 bg-stitch-primary hover:bg-stitch-primary-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <span>Sign In to Student Portal</span>
              <ArrowRight className="w-4 h-4 text-stitch-gold" />
            </Button>
          </Card>
        )}

        {/* State 4: Form to Set Password */}
        {!isLoading && !tokenError && !isSuccess && tokenData && (
          <Card className="p-8 bg-white border-stitch-border shadow-2xl rounded-3xl space-y-6">
            <div className="space-y-1 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-stitch-gold/20 text-stitch-gold-700 border border-stitch-gold/30">
                <Sparkles className="w-3 h-3 text-stitch-gold" />
                <span>Identity Verified</span>
              </span>
              <h2 className="text-2xl font-serif font-black text-slate-900 mt-2">
                Create Your Account Password
              </h2>
              <p className="text-xs text-slate-500">
                Set a private password to complete your institutional account activation.
              </p>
            </div>

            {/* Verified Student Details Banner */}
            <div className="bg-stitch-surface p-4 rounded-2xl border border-stitch-border space-y-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-stitch-primary" />
                <span className="text-xs font-bold text-slate-800">{tokenData.studentFullName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/60 font-mono">
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Official Username:</span>
                  <span className="font-bold text-stitch-primary">{tokenData.username}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Student ID:</span>
                  <span className="font-bold text-slate-800">{tokenData.studentId}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Assigned Class:</span>
                  <span>{tokenData.grade} ({tokenData.section})</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[9px] uppercase font-sans">Academic Term:</span>
                  <span>{tokenData.academicYear}</span>
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Choose a New Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters..."
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-stitch-primary pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 focus:outline-none"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">Must be at least 8 characters.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-type password..."
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-stitch-primary"
                />
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-stitch-primary hover:bg-stitch-primary-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-stitch-gold" />
                <span>{isSubmitting ? 'Configuring Account...' : 'Activate Account & Save Password'}</span>
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function AccountActivationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-stitch-surface" />}>
      <AccountActivationContent />
    </Suspense>
  );
}
