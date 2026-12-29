/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  ChevronRight,
  MapPin,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Users,
  Trophy,
  Star,
  ArrowRight,
  Quote
} from 'lucide-react';
import {
  Court,
  Promo,
  Article,
  GalleryItem,
  Sponsor,
  AppSettings,
  Facility,
  Testimonial,
  ScheduleSlot
} from '../types';
import { API } from '../api';
import heroArenaImage from '../assets/images/hero_futsal_arena_1798556556921.jpg';

interface HomeProps {
  onNavigate: (view: string, targetId?: string) => void;
  onBookingTrigger: (court: Court, date?: string, slot?: string) => void;
  courts: Court[];
  promos: Promo[];
  articles: Article[];
  gallery: GalleryItem[];
  sponsors: Sponsor[];
  settings: AppSettings;
  facilities: Facility[];
  testimonials: Testimonial[];
}

const renderFacilityIcon = (iconName: string) => {
  switch (iconName) {
    case 'CheckCircle':
      return <CheckCircle2 className="w-5 h-5" />;
    case 'Clock':
      return <Clock className="w-5 h-5" />;
    case 'Star':
      return <Star className="w-5 h-5" />;
    case 'Users':
      return <Users className="w-5 h-5" />;
    case 'Trophy':
      return <Trophy className="w-5 h-5" />;
    case 'MapPin':
      return <MapPin className="w-5 h-5" />;
    default:
      return <ShieldCheck className="w-5 h-5" />;
  }
};

const getTodayIso = () => new Date().toISOString().split('T')[0];

export default function Home({
  onNavigate,
  onBookingTrigger,
  courts,
  settings,
  facilities,
  testimonials
}: HomeProps) {
  const today = useMemo(() => getTodayIso(), []);
  const [scheduleCourtId, setScheduleCourtId] = useState<string>('');
  const [scheduleDate, setScheduleDate] = useState<string>(today);
  const [scheduleSlots, setScheduleSlots] = useState<ScheduleSlot[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState<boolean>(false);
  const [todayAvailability, setTodayAvailability] = useState<Record<string, number>>({});

  // Default selected court for the homepage live schedule section
  useEffect(() => {
    if (!scheduleCourtId && courts.length > 0) {
      setScheduleCourtId(courts[0].id);
    }
  }, [courts, scheduleCourtId]);

  // Fetch today's available slot counts for every court card
  useEffect(() => {
    if (courts.length === 0) return;
    let active = true;
    Promise.all(
      courts.map(async (court) => {
        try {
          const slots = await API.getSchedules(court.id, today);
          const openCount = Array.isArray(slots)
            ? slots.filter((s) => s.status === 'tersedia').length
            : 0;
          return [court.id, openCount] as const;
        } catch {
          return [court.id, -1] as const;
        }
      })
    ).then((entries) => {
      if (!active) return;
      const map: Record<string, number> = {};
      entries.forEach(([id, count]) => {
        map[id] = count;
      });
      setTodayAvailability(map);
    });
    return () => {
      active = false;
    };
  }, [courts, today]);

  // Fetch live schedule for chosen court + date
  useEffect(() => {
    if (!scheduleCourtId) return;
    let active = true;
    setLoadingSchedule(true);
    API.getSchedules(scheduleCourtId, scheduleDate)
      .then((res) => {
        if (!active) return;
        setScheduleSlots(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (!active) return;
        setScheduleSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSchedule(false);
      });
    return () => {
      active = false;
    };
  }, [scheduleCourtId, scheduleDate]);

  const activeScheduleCourt = courts.find((c) => c.id === scheduleCourtId) || courts[0];
  const openSlotCount = scheduleSlots.filter((s) => s.status === 'tersedia').length;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const defaultAdvantages = [
    {
      id: 'adv-1',
      icon: 'CheckCircle',
      name: 'Lantai Standar Internasional',
      description:
        'Material Vinyl premium, Interlock kokoh, dan rumput sintetis terawat yang nyaman untuk pijakan dan meminimalkan risiko cedera.'
    },
    {
      id: 'adv-2',
      icon: 'Clock',
      name: 'Booking Real-Time Tanpa Antre',
      description:
        'Pantau slot kosong secara langsung per jam, pilih jadwal sesuai kebutuhan tim, dan konfirmasi pemesanan dalam hitungan menit.'
    },
    {
      id: 'adv-3',
      icon: 'Trophy',
      name: 'Pencahayaan LED & Sirkulasi Nyaman',
      description:
        'Arena indoor dilengkapi lampu sorot LED merata tanpa silau untuk pertandingan malam yang tajam dan nyaman.'
    },
    {
      id: 'adv-4',
      icon: 'Users',
      name: 'Fasilitas Penunjang Lengkap',
      description:
        'Tersedia ruang ganti bersih, loker barang, musholla, toilet higienis, area kantin, tribun penonton, dan parkir luas di Mataram.'
    }
  ];

  const advantageItems =
    facilities && facilities.length >= 3 ? facilities.slice(0, 4) : defaultAdvantages;

  const formattedDate = useMemo(() => {
    try {
      return new Date(`${scheduleDate}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch {
      return scheduleDate;
    }
  }, [scheduleDate]);

  return (
    <div className="font-sans text-[#1E293B] bg-[#F8FAFC]">
      {/* 1. Hero Section */}
      <section
        id="hero-section"
        className="relative min-h-[580px] lg:min-h-[650px] flex items-center overflow-hidden bg-[#064E3B] text-white"
      >
        <div className="absolute inset-0 z-0">
          <img
            src={settings?.heroImage || settings?.heroBgImage || heroArenaImage}
            alt="Lapangan Futsal Modern UTM Sport Center Mataram"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#064E3B]/95 via-[#064E3B]/80 to-[#064E3B]/45" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#064E3B]/90 via-transparent to-[#064E3B]/40" />
        </div>

        <div className="responsive-container relative z-10 py-16 lg:py-24">
          <div className="max-w-2xl flex flex-col gap-5">
            <p className="text-xs sm:text-sm font-semibold tracking-[0.14em] uppercase text-[#A3E635]">
              {settings?.brandName || 'UTM Sport Center'} · Mataram, NTB
            </p>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight leading-[1.1] text-white text-balance">
              Rasakan Sensasi Bermain di Lapangan Premium
            </h1>

            <p className="text-base sm:text-lg text-white/85 leading-relaxed max-w-xl">
              Platform booking lapangan futsal online untuk komunitas, tim kantor, dan turnamen di Mataram. Cek jadwal kosong secara real-time dan kunci slot bermain Anda sekarang.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5 pt-3">
              <button
                type="button"
                onClick={() => {
                  if (courts.length > 0) {
                    onBookingTrigger(courts[0]);
                  } else {
                    onNavigate('booking');
                  }
                }}
                className="px-7 py-3.5 bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] font-bold text-sm sm:text-base rounded-full shadow-lg transition-all duration-200 hover:-translate-y-0.5 cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Calendar className="w-4 h-4" />
                Booking Sekarang
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('jadwal-section')}
                className="px-7 py-3.5 bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold text-sm sm:text-base rounded-full backdrop-blur-sm transition-all duration-200 cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                Lihat Jadwal Lapangan
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-8 mt-4 border-t border-white/15 text-sm">
              <div>
                <p className="font-semibold text-white tabular-nums">07.00 – 23.00 WITA</p>
                <p className="text-xs text-white/70 mt-0.5">Buka setiap hari</p>
              </div>
              <div>
                <p className="font-semibold text-white tabular-nums">{courts.length || 3} Lapangan Aktif</p>
                <p className="text-xs text-white/70 mt-0.5">Vinyl, Rumput &amp; Interlock</p>
              </div>
              <div>
                <p className="font-semibold text-white">Konfirmasi Real-Time</p>
                <p className="text-xs text-white/70 mt-0.5">Harga transparan per jam</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Keunggulan Lapangan */}
      <section className="py-20 responsive-container">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="max-w-xl">
            <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
              Keunggulan Arena
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1E293B] tracking-tight mt-2 text-balance">
              Dirancang untuk Kenyamanan dan Performa Terbaik
            </h2>
          </div>
          <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
            Setiap sudut arena dirawat secara berkala demi kualitas pertandingan yang aman dan profesional.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {advantageItems.map((fac, idx) => (
            <div
              key={fac.id}
              className="bg-white rounded-[16px] p-6 border border-[#E2E8F0] hover:border-[#0F766E]/40 hover:shadow-md transition-all duration-200 flex flex-col justify-between gap-5"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-[#064E3B] text-[#A3E635] flex items-center justify-center shrink-0">
                  {renderFacilityIcon(fac.icon)}
                </div>
                <span className="text-xs font-mono font-medium text-[#64748B] tabular-nums">
                  0{idx + 1}
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-base text-[#1E293B] mb-2 leading-snug">
                  {fac.name}
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">{fac.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Daftar Lapangan */}
      <section id="lapangan-section" className="py-20 bg-white border-y border-[#E2E8F0]">
        <div className="responsive-container">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 mb-12">
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
                Pilihan Arena
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1E293B] tracking-tight mt-2 text-balance">
                Daftar Lapangan Futsal
              </h2>
              <p className="text-sm text-[#475569] mt-1.5">
                Pilih jenis lantai favorit tim Anda lengkap dengan harga, fasilitas, dan status ketersediaan hari ini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('lapangan')}
              className="px-5 py-2.5 rounded-full text-sm font-semibold text-[#064E3B] border border-[#064E3B]/25 hover:bg-[#064E3B] hover:text-white transition-colors duration-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              Lihat Semua Detail
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch">
            {courts.map((court) => {
              const openToday = todayAvailability[court.id];
              const isAvailable = court.status === 'aktif' && (openToday === undefined || openToday > 0);
              const availabilityText =
                court.status !== 'aktif'
                  ? 'Sedang perawatan'
                  : openToday === undefined
                    ? 'Memeriksa jadwal...'
                    : openToday > 0
                      ? `Tersedia · ${openToday} slot hari ini`
                      : 'Penuh hari ini';

              return (
                <article
                  key={court.id}
                  className="bg-[#F8FAFC] rounded-[16px] overflow-hidden border border-[#E2E8F0] hover:border-[#0F766E]/40 hover:shadow-lg transition-all duration-200 flex flex-col h-full group"
                >
                  <div className="relative h-56 shrink-0 overflow-hidden bg-[#064E3B]/10">
                    <img
                      src={court.image}
                      alt={court.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1E293B]/65 via-transparent to-transparent" />
                    <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between text-xs text-white font-medium">
                      <span>{court.courtType} · {court.size}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Star className="w-3.5 h-3.5 text-[#A3E635] fill-[#A3E635]" />
                        {court.rating}
                      </span>
                    </div>
                  </div>

                  <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center gap-2 text-xs font-medium">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            isAvailable ? 'text-[#0F766E]' : 'text-amber-600'
                          }`}
                        />
                        <span className={isAvailable ? 'text-[#0F766E]' : 'text-amber-700'}>
                          {availabilityText}
                        </span>
                      </div>

                      <h3 className="font-bold text-lg text-[#1E293B] leading-snug">
                        {court.name}
                      </h3>

                      <p className="text-sm text-[#475569] line-clamp-2 leading-relaxed">
                        {court.description}
                      </p>

                      {/* Clean unboxed facility metadata */}
                      <p className="text-xs text-[#64748B] leading-relaxed pt-1">
                        {court.facilities.slice(0, 5).join(' · ')}
                        {court.facilities.length > 5 ? ` · +${court.facilities.length - 5} lainnya` : ''}
                      </p>
                    </div>

                    <div className="border-t border-[#E2E8F0] pt-4 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs text-[#64748B] block">Harga sewa</span>
                        <span className="text-lg font-extrabold text-[#064E3B] font-mono tabular-nums">
                          Rp {court.price.toLocaleString('id-ID')}
                          <span className="text-xs font-sans font-normal text-[#64748B]">/jam</span>
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={court.status !== 'aktif'}
                        onClick={() => onBookingTrigger(court)}
                        className="px-5 py-2.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] disabled:bg-[#E2E8F0] disabled:text-[#64748B] text-[#064E3B] text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Booking
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Bagian Jadwal Booking Lapangan */}
      <section id="jadwal-section" className="py-20 responsive-container scroll-mt-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
              Cek Ketersediaan
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1E293B] tracking-tight mt-2 text-balance">
              Jadwal Booking Lapangan
            </h2>
            <p className="text-sm text-[#475569] mt-1.5">
              Pilih lapangan dan tanggal, lalu klik jam yang tersedia untuk langsung melanjutkan booking.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <label className="sr-only" htmlFor="home-schedule-date">
              Pilih tanggal jadwal
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#0F766E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="home-schedule-date"
                type="date"
                value={scheduleDate}
                min={today}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="w-full sm:w-auto pl-10 pr-4 py-2.5 bg-white border border-[#E2E8F0] rounded-full text-sm font-medium text-[#1E293B] focus:outline-none focus:border-[#0F766E] font-mono"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-[16px] border border-[#E2E8F0] p-6 sm:p-8 shadow-sm">
          {/* Court Selector Tabs */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
            <div className="flex flex-wrap gap-2">
              {courts.map((c) => {
                const active = c.id === scheduleCourtId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setScheduleCourtId(c.id)}
                    className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#064E3B] text-white shadow-sm'
                        : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:border-[#0F766E]/40 hover:text-[#064E3B]'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>

            <div className="text-xs sm:text-sm text-[#475569] shrink-0">
              <span>{formattedDate}</span>
              <span aria-hidden="true" className="mx-2 text-[#CBD5E1]">·</span>
              <span className="font-semibold text-[#0F766E] tabular-nums">
                {loadingSchedule ? 'Memuat...' : `${openSlotCount} slot tersedia`}
              </span>
            </div>
          </div>

          {/* Slots Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mt-6">
            {loadingSchedule ? (
              Array.from({ length: 16 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl skeleton" />
              ))
            ) : scheduleSlots.length === 0 ? (
              <div className="col-span-full py-10 text-center text-sm text-[#64748B]">
                Belum ada data jadwal untuk tanggal ini.
              </div>
            ) : (
              scheduleSlots.map((slot) => {
                const isOpen = slot.status === 'tersedia';
                const isBooked = slot.status === 'dipesan';
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!isOpen}
                    onClick={() => {
                      if (isOpen && activeScheduleCourt) {
                        onBookingTrigger(activeScheduleCourt, scheduleDate, slot.timeSlot);
                      }
                    }}
                    className={`rounded-xl px-3 py-3 border text-center transition-all duration-200 flex flex-col items-center justify-center gap-1 ${
                      isOpen
                        ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1E293B] hover:bg-[#064E3B] hover:border-[#064E3B] hover:text-white cursor-pointer group'
                        : isBooked
                          ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                          : 'bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                      {slot.timeSlot.split(' - ')[0]}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        isOpen
                          ? 'text-[#0F766E] group-hover:text-[#A3E635]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {isOpen ? 'Tersedia' : isBooked ? 'Dipesan' : 'Terkunci'}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Legend & Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-7 pt-5 border-t border-[#E2E8F0]">
            <div className="flex flex-wrap items-center gap-5 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#F8FAFC] border border-[#0F766E]" />
                Tersedia (klik untuk booking)
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#E2E8F0]" />
                Sudah Dipesan / Terkunci
              </span>
            </div>

            {activeScheduleCourt && (
              <button
                type="button"
                onClick={() => onBookingTrigger(activeScheduleCourt, scheduleDate)}
                className="px-6 py-2.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] text-sm font-bold transition-colors duration-200 cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap self-start sm:self-auto"
              >
                <Sparkles className="w-4 h-4" />
                Lanjut ke Halaman Booking
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 5. Testimoni Pelanggan (Compact) */}
      {testimonials && testimonials.length > 0 && (
        <section className="py-20 bg-white border-t border-[#E2E8F0]">
          <div className="responsive-container">
            <div className="text-center max-w-xl mx-auto mb-12">
              <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
                Testimoni Tim
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1E293B] tracking-tight mt-2 text-balance">
                Dipercaya Komunitas Futsal di Mataram
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 3).map((test) => (
                <div
                  key={test.id}
                  className="bg-[#F8FAFC] rounded-[16px] p-6 border border-[#E2E8F0] flex flex-col justify-between gap-5"
                >
                  <div className="flex flex-col gap-3">
                    <Quote className="w-6 h-6 text-[#0F766E]/40" />
                    <p className="text-sm text-[#334155] leading-relaxed">
                      &ldquo;{test.message || test.content}&rdquo;
                    </p>
                  </div>
                  <div className="flex items-center gap-3 pt-4 border-t border-[#E2E8F0]">
                    {test.avatar || test.photoUrl ? (
                      <img
                        src={test.avatar || test.photoUrl}
                        alt={test.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#064E3B] text-[#A3E635] flex items-center justify-center font-bold text-sm">
                        {test.name ? test.name.charAt(0).toUpperCase() : 'P'}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-semibold text-[#1E293B]">{test.name}</p>
                      <p className="text-xs text-[#64748B]">{test.role || test.profession}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. Closing CTA Band */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 bg-[#F8FAFC]">
        <div className="responsive-container bg-[#064E3B] rounded-[16px] p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 text-white">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Siap Bertanding Malam Ini?
            </h2>
            <p className="text-sm sm:text-base text-white/80 mt-2 leading-relaxed">
              Pilih lapangan, tentukan durasi bermain, dan amankan slot tim Anda sebelum penuh.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (courts.length > 0) {
                onBookingTrigger(courts[0]);
              } else {
                onNavigate('booking');
              }
            }}
            className="px-8 py-3.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] font-bold text-sm sm:text-base transition-all duration-200 hover:-translate-y-0.5 cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Calendar className="w-4 h-4" />
            Booking Sekarang
          </button>
        </div>
      </section>
    </div>
  );
}
