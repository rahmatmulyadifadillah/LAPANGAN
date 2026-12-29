/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Mail, Key, ShieldCheck, ArrowRight, UserPlus } from 'lucide-react';
import { API, ApiError } from '../api';
import { UserProfile } from '../types';

interface LoginProps {
  onLoginSuccess: (user: UserProfile) => void;
  onNavigate: (view: string) => void;
}

export default function Login({ onLoginSuccess, onNavigate }: LoginProps) {
  const [mode, setMode] = useState<'login' | 'setup-admin' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [requiresAdminSetup, setRequiresAdminSetup] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    API.getAuthStatus()
      .then((status) => {
        setRequiresAdminSetup(status.requiresAdminSetup);
      })
      .catch(() => {
        // ignore transient status errors
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);

    try {
      const user = await API.login(email, password);
      onLoginSuccess(user);
    } catch (err: any) {
      if (err instanceof ApiError && err.requiresAdminSetup) {
        setRequiresAdminSetup(true);
        setMode('setup-admin');
        setErrorMsg('Password admin belum diatur. Silakan buat password admin Anda di form berikut.');
      } else {
        setErrorMsg(err.message || 'Email atau password salah. Silakan coba lagi.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (adminPassword.length < 6) {
      setErrorMsg('Password admin minimal 6 karakter.');
      return;
    }

    if (adminPassword !== adminConfirmPassword) {
      setErrorMsg('Password admin dan konfirmasi password tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      const adminUser = await API.setupAdmin(adminPassword);
      setRequiresAdminSetup(false);
      onLoginSuccess(adminUser);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengatur password admin.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);
    try {
      const res = await API.forgotPassword(email.trim());
      setInfoMsg(res.message);
      setMode('reset');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengirim permintaan reset password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (newPassword.length < 6) {
      setErrorMsg('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Password baru dan konfirmasi tidak cocok.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await API.resetPassword(email.trim(), resetCode.trim(), newPassword);
      setInfoMsg(res.message);
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassword('');
      setMode('login');
    } catch (err: any) {
      setErrorMsg(err.message || 'Kode reset tidak valid atau sudah kedaluwarsa.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="font-sans py-16 bg-[#F8FAFC] text-[#1E293B] min-h-screen flex items-center justify-center">
      <div className="w-full max-w-md p-4">
        
        {/* Card */}
        <div className="bg-white rounded-[16px] border border-[#E2E8F0] shadow-lg p-6 sm:p-8 flex flex-col gap-6 relative overflow-hidden">
          
          {/* Accent decoration */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-sport-navy"></div>

          {/* Title */}
          <div className="text-center">
            <span className="text-xs font-black text-sport-green tracking-widest uppercase">UTM Sport Center</span>
            <h2 className="text-2xl font-black text-gray-900 dark:text-white mt-1">
              {mode === 'setup-admin'
                ? 'Atur Password Admin'
                : mode === 'forgot'
                ? 'Lupa Password'
                : mode === 'reset'
                ? 'Reset Password'
                : 'Sesi Masuk'}
            </h2>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
              {mode === 'setup-admin'
                ? 'Langkah pertama: buat password untuk akun admin@utmsport.com'
                : mode === 'forgot'
                ? 'Masukkan email akun Anda untuk mengajukan permintaan reset password'
                : mode === 'reset'
                ? 'Masukkan kode reset sekali pakai dari Admin dan password baru Anda'
                : 'Gunakan akun pelanggan atau admin Anda untuk masuk ke sistem'}
            </p>
          </div>

          {/* Optional toggle when first-run admin setup is available */}
          {requiresAdminSetup && (
            <div className="grid grid-cols-2 gap-1.5 bg-gray-100 dark:bg-sport-dark p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`py-2 rounded-lg transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-sport-slate text-sport-navy dark:text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('setup-admin');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  mode === 'setup-admin'
                    ? 'bg-sport-navy text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Setup Admin
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold rounded-xl text-center border border-red-500/20">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="p-3 bg-sport-navy/10 text-sport-navy dark:text-sport-green text-xs font-semibold rounded-xl text-center border border-sport-navy/20">
              {infoMsg}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Alamat Email:</label>
                <div className="relative">
                  <input 
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@domain.com"
                    className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                  />
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Password:</label>
                  <button 
                    type="button" 
                    onClick={() => {
                      setErrorMsg('');
                      setInfoMsg('');
                      setMode('forgot');
                    }}
                    className="text-[10px] text-sport-navy dark:text-sport-green font-bold hover:underline cursor-pointer"
                  >
                    Lupa Password?
                  </button>
                </div>
                <div className="relative">
                  <input 
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                  />
                  <Key className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-sport-navy dark:bg-sport-navy-light text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg hover:bg-sport-navy-light transition-all cursor-pointer flex items-center justify-center gap-1 mt-2.5 hover:scale-[1.02] active:scale-95 disabled:opacity-40"
              >
                {isSubmitting ? 'Memproses...' : 'Masuk Akun'} <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Alamat Email Akun:</label>
                <div className="relative">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@domain.com"
                    className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                  />
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-sport-navy text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg hover:bg-sport-navy-light transition-all cursor-pointer disabled:opacity-40"
              >
                {isSubmitting ? 'Mengirim Permintaan...' : 'Ajukan Reset Password'}
              </button>
              <div className="flex justify-between text-[11px]">
                <button type="button" onClick={() => { setErrorMsg(''); setInfoMsg(''); setMode('login'); }} className="text-gray-500 hover:underline cursor-pointer">
                  Kembali ke Login
                </button>
                <button type="button" onClick={() => { setErrorMsg(''); setInfoMsg(''); setMode('reset'); }} className="text-sport-green font-bold hover:underline cursor-pointer">
                  Sudah punya kode reset?
                </button>
              </div>
            </form>
          ) : mode === 'reset' ? (
            <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Alamat Email:</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="name@domain.com"
                  className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Kode Reset (dari Admin):</label>
                <input
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                  required
                  placeholder="Contoh: A1B2C3D4"
                  className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-xs font-mono uppercase focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Password Baru:</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter"
                  className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Konfirmasi Password Baru:</label>
                <input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder="Ulangi password baru"
                  className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] font-bold text-xs sm:text-sm rounded-full shadow-md transition-all cursor-pointer disabled:opacity-40"
              >
                {isSubmitting ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
              <button type="button" onClick={() => { setErrorMsg(''); setInfoMsg(''); setMode('login'); }} className="text-[11px] text-gray-500 hover:underline cursor-pointer text-center">
                Kembali ke Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleSetupAdmin} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Email Admin:</label>
                <div className="relative">
                  <input 
                    type="email"
                    value="admin@utmsport.com"
                    readOnly
                    className="w-full bg-gray-100 dark:bg-sport-dark/60 border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs text-gray-600 dark:text-gray-300 font-mono"
                  />
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Password Admin Baru:</label>
                <div className="relative">
                  <input 
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                  />
                  <Key className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-400 block font-mono uppercase tracking-wider">Konfirmasi Password:</label>
                <div className="relative">
                  <input 
                    type="password"
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Ulangi password admin"
                    className="w-full bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-sport-navy text-gray-800 dark:text-white"
                  />
                  <Key className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] font-bold text-xs sm:text-sm rounded-full shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 mt-2 disabled:opacity-40"
              >
                <ShieldCheck className="w-4 h-4" />
                {isSubmitting ? 'Menyimpan...' : 'Simpan & Masuk Dashboard Admin'}
              </button>
            </form>
          )}

          {/* Footer Card */}
          <p className="text-xs text-center text-gray-500 dark:text-gray-400">
            Belum memiliki akun?{' '}
            <button
              onClick={() => onNavigate('register')}
              className="text-sport-navy dark:text-sport-green font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" /> Registrasi Sekarang
            </button>
          </p>

        </div>

      </div>
    </div>
  );
}
