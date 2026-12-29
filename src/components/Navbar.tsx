/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Menu, X, Bell, User, LogOut, Award, Shield } from 'lucide-react';
import { AppNotification, UserProfile, AppSettings, MenuItem } from '../types';
import { API } from '../api';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  user: UserProfile | null;
  onLogout: () => void;
  settings: AppSettings;
  menus: MenuItem[];
}

export default function Navbar({
  currentView,
  onNavigate,
  user,
  onLogout,
  settings
}: NavbarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeToast, setActiveToast] = useState<AppNotification | null>(null);

  useEffect(() => {
    if (activeToast) {
      const timer = setTimeout(() => setActiveToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [activeToast]);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    window.addEventListener('scroll', handleScroll);

    let intervalId: ReturnType<typeof setInterval> | undefined;

    if (user) {
      const shownNotifIds = new Set<string>();

      const fetchNotifications = (isInitial = false) => {
        API.getNotifications(user.id)
          .then((res) => {
            if (!res || !Array.isArray(res)) return;
            if (isInitial) {
              res.forEach((n) => shownNotifIds.add(n.id));
              setNotifications(res);
            } else {
              const newUnread = res.find((n) => !n.isRead && !shownNotifIds.has(n.id));
              if (newUnread) {
                setActiveToast(newUnread);
                shownNotifIds.add(newUnread.id);
              }
              res.forEach((n) => shownNotifIds.add(n.id));
              setNotifications(res);
            }
          })
          .catch((err) => {
            if (err?.status === 401) {
              if (intervalId) clearInterval(intervalId);
              return;
            }
            console.error(err);
          });
      };

      fetchNotifications(true);
      intervalId = setInterval(() => fetchNotifications(false), 4000);
    }

    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (intervalId) clearInterval(intervalId);
    };
  }, [user, currentView]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAllNotificationsAsRead = () => {
    if (user && unreadCount > 0) {
      API.markNotificationsRead(user.id)
        .then(() => {
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        })
        .catch(console.error);
    }
  };

  const handleNotificationClick = () => {
    if (user) {
      API.markNotificationsRead(user.id)
        .then(() => {
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        })
        .catch(console.error);
    }
    onNavigate('dashboard-user');
    setActiveToast(null);
    setShowNotifications(false);
  };

  // Requested primary navigation: Home, Lapangan, Jadwal, Tentang Kami (+ Masuk action)
  const navItems = [
    { label: 'Home', view: 'home' },
    { label: 'Lapangan', view: 'lapangan' },
    { label: 'Jadwal', view: 'jadwal' },
    { label: 'Tentang Kami', view: 'tentang-kami' }
  ];

  const handleNavClick = (view: string) => {
    onNavigate(view);
    setIsOpen(false);
    setShowUserMenu(false);
    setShowNotifications(false);
  };

  const brandTitle = settings?.brandName || settings?.siteName || 'UTM Sport Center';
  const isStaff =
    user &&
    (user.role === 'admin' ||
      user.role === 'superadmin' ||
      user.role === 'operator' ||
      user.role === 'kasir');

  return (
    <>
      <header
        id="main-navbar"
        className={`sticky top-0 z-50 transition-all duration-200 border-b ${
          scrolled
            ? 'bg-white/95 backdrop-blur-md border-[#E2E8F0] shadow-sm py-3'
            : 'bg-white border-[#E2E8F0] py-3.5'
        }`}
      >
        <div className="responsive-container flex items-center justify-between gap-8">
          {/* Zone 1: Brand Logo (clean single line) */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex items-center gap-2.5 cursor-pointer shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-lg"
          >
            {settings?.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={brandTitle}
                referrerPolicy="no-referrer"
                className="w-8 h-8 object-contain rounded-lg"
              />
            ) : (
              <span className="w-8 h-8 rounded-lg bg-[#064E3B] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                  <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" stroke="#A3E635" strokeWidth="1.8" />
                  <line x1="12" y1="4.5" x2="12" y2="19.5" stroke="#A3E635" strokeWidth="1.5" />
                  <circle cx="12" cy="12" r="2.75" stroke="#FFFFFF" strokeWidth="1.6" />
                </svg>
              </span>
            )}
            <span className="text-base sm:text-lg font-bold text-[#064E3B] tracking-tight whitespace-nowrap shrink-0">
              {brandTitle}
            </span>
          </button>

          {/* Zone 2: Primary Text Links (4 concise single-line links) */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Navigasi utama">
            {navItems.map((item) => {
              const isActive =
                currentView === item.view ||
                (item.view === 'tentang-kami' && currentView === 'tentang');
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => handleNavClick(item.view)}
                  className={`relative py-1 text-sm font-medium transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded ${
                    isActive
                      ? 'text-[#064E3B] font-semibold'
                      : 'text-[#475569] hover:text-[#064E3B]'
                  }`}
                >
                  {item.label}
                  <span
                    className={`absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[#A3E635] transition-transform duration-200 origin-left ${
                      isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action / Account */}
          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <div className="flex items-center gap-2 relative">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(!showNotifications);
                      setShowUserMenu(false);
                      if (!showNotifications) markAllNotificationsAsRead();
                    }}
                    aria-label="Notifikasi"
                    className="p-2 rounded-full text-[#475569] hover:bg-[#F1F5F9] hover:text-[#064E3B] transition-colors relative cursor-pointer"
                  >
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-red-600 text-[10px] font-bold text-white rounded-full flex items-center justify-center tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {showNotifications && (
                    <div className="absolute right-0 mt-3 w-80 bg-white rounded-2xl shadow-xl border border-[#E2E8F0] py-2 z-50 text-sm">
                      <div className="px-4 py-2.5 border-b border-[#E2E8F0] flex justify-between items-center">
                        <span className="font-semibold text-[#1E293B]">Notifikasi</span>
                        {unreadCount > 0 && (
                          <span className="text-xs font-medium text-[#0F766E] tabular-nums">
                            {unreadCount} baru
                          </span>
                        )}
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                            Tidak ada notifikasi baru
                          </div>
                        ) : (
                          notifications
                            .slice()
                            .reverse()
                            .map((notif) => (
                              <button
                                key={notif.id}
                                type="button"
                                onClick={handleNotificationClick}
                                className={`w-full px-4 py-3 border-b border-[#F1F5F9] hover:bg-[#F8FAFC] transition-colors cursor-pointer text-left ${
                                  !notif.isRead ? 'bg-[#064E3B]/[0.04]' : ''
                                }`}
                              >
                                <h4 className="font-semibold text-xs text-[#1E293B]">{notif.title}</h4>
                                <p className="text-xs text-[#475569] mt-1">{notif.message}</p>
                                <span className="text-[11px] text-[#64748B] block mt-1.5 font-mono tabular-nums">
                                  {new Date(notif.createdAt).toLocaleDateString('id-ID', {
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })}
                                </span>
                              </button>
                            ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(!showUserMenu);
                      setShowNotifications(false);
                    }}
                    className="flex items-center gap-2 py-1 pl-1 pr-3 rounded-full border border-[#E2E8F0] hover:border-[#0F766E]/40 bg-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {user.photoUrl ? (
                      <img
                        src={user.photoUrl}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-full bg-[#064E3B] text-white text-xs font-bold flex items-center justify-center">
                        {user.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="hidden sm:inline text-xs font-semibold text-[#1E293B] max-w-[110px] truncate">
                      {user.name}
                    </span>
                  </button>

                  {showUserMenu && (
                    <div className="absolute right-0 mt-3 w-56 bg-white rounded-2xl shadow-xl border border-[#E2E8F0] py-2 z-50">
                      <div className="px-4 py-2.5 border-b border-[#E2E8F0]">
                        <p className="text-xs font-semibold text-[#1E293B] truncate">{user.name}</p>
                        <div className="flex items-center gap-1.5 mt-1 text-xs text-[#475569]">
                          <Award className="w-3.5 h-3.5 text-[#0F766E]" />
                          <span className="capitalize">Member {user.membership}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums font-medium text-[#064E3B]">{user.points} pts</span>
                        </div>
                      </div>

                      {!isStaff && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('dashboard-user')}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-[#1E293B] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                        >
                          <User className="w-4 h-4 text-[#0F766E]" />
                          Dashboard Saya
                        </button>
                      )}

                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('dashboard-admin')}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-[#064E3B] hover:bg-[#F8FAFC] transition-colors cursor-pointer font-semibold"
                        >
                          <Shield className="w-4 h-4" />
                          Dashboard Admin
                        </button>
                      )}

                      <div className="border-t border-[#E2E8F0] my-1" />

                      <button
                        type="button"
                        onClick={() => {
                          onLogout();
                          setShowUserMenu(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        Keluar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleNavClick('login')}
                className="px-5 py-2 rounded-full text-sm font-semibold bg-[#064E3B] text-white hover:bg-[#0F766E] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#064E3B]"
              >
                Masuk
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              aria-label={isOpen ? 'Tutup menu' : 'Buka menu'}
              className="md:hidden p-2 rounded-lg text-[#1E293B] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            >
              {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {isOpen && (
          <div className="md:hidden bg-white border-t border-[#E2E8F0] py-3 px-4 shadow-lg flex flex-col gap-1 z-40">
            {navItems.map((item) => {
              const isActive =
                currentView === item.view ||
                (item.view === 'tentang-kami' && currentView === 'tentang');
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => handleNavClick(item.view)}
                  className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#064E3B] text-white font-semibold'
                      : 'text-[#1E293B] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {!user && (
              <button
                type="button"
                onClick={() => handleNavClick('register')}
                className="w-full text-left px-4 py-3 rounded-xl text-sm font-medium text-[#0F766E] hover:bg-[#F8FAFC] cursor-pointer mt-1 border-t border-[#E2E8F0]"
              >
                Daftar Akun Baru
              </button>
            )}
          </div>
        )}
      </header>

      {/* Real-time Notification Toast */}
      {activeToast && (
        <div
          onClick={handleNotificationClick}
          className="fixed top-20 right-4 z-[9999] max-w-sm w-full bg-white rounded-2xl shadow-xl border border-[#E2E8F0] p-4 flex gap-3 cursor-pointer hover:border-[#0F766E] transition-colors"
        >
          <div className="w-9 h-9 rounded-full bg-[#064E3B] text-[#A3E635] flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="flex-grow text-left">
            <h4 className="text-xs font-bold text-[#1E293B]">{activeToast.title}</h4>
            <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">{activeToast.message}</p>
            <span className="text-[11px] text-[#0F766E] font-semibold mt-1 block">Lihat detail</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveToast(null);
            }}
            aria-label="Tutup notifikasi"
            className="text-[#64748B] hover:text-[#1E293B] self-start cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
