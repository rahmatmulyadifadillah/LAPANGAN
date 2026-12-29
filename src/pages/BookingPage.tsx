/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Receipt,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  User,
  Phone,
  CreditCard,
  Tag
} from 'lucide-react';
import {
  Court,
  ScheduleSlot,
  UserProfile,
  Booking,
  Voucher,
  CustomerVoucher,
  MembershipPackage,
  RewardSettings
} from '../types';
import { API } from '../api';

interface BookingPageProps {
  courts: Court[];
  user: UserProfile | null;
  selectedCourtFromParent: Court | null;
  initialDate?: string | null;
  initialSlot?: string | null;
  onNavigate: (view: string, extraId?: string) => void;
  onBookingSuccess: () => void;
}

const getTodayIso = () => new Date().toISOString().split('T')[0];

export default function BookingPage({
  courts,
  user,
  selectedCourtFromParent,
  initialDate,
  initialSlot,
  onNavigate,
  onBookingSuccess
}: BookingPageProps) {
  const today = useMemo(() => getTodayIso(), []);
  const [selectedCourt, setSelectedCourt] = useState<Court | null>(
    selectedCourtFromParent || (courts.length > 0 ? courts[0] : null)
  );
  const [bookingDate, setBookingDate] = useState<string>(initialDate || today);
  const [scheduleSlots, setScheduleSlots] = useState<ScheduleSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedSlots, setSelectedSlots] = useState<string[]>(initialSlot ? [initialSlot] : []);
  const [desiredDuration, setDesiredDuration] = useState<number>(initialSlot ? 1 : 1);

  // Customer contact fields requested by user
  const [customerName, setCustomerName] = useState<string>(user?.name || '');
  const [customerWhatsapp, setCustomerWhatsapp] = useState<string>(user?.phone || '');
  const [notes, setNotes] = useState<string>('');

  // Voucher / Payment
  const [voucherCode, setVoucherCode] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<(Voucher & { discountAmount?: number; source?: string }) | null>(null);
  const [myVouchers, setMyVouchers] = useState<CustomerVoucher[]>([]);
  const [rewardSettings, setRewardSettings] = useState<RewardSettings | null>(null);
  const [voucherMessage, setVoucherMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('BCA');
  const [membershipPackages, setMembershipPackages] = useState<MembershipPackage[]>([]);

  // Form feedback
  const [formError, setFormError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Sync selected court if courts load later
  useEffect(() => {
    if (!selectedCourt && courts.length > 0) {
      setSelectedCourt(selectedCourtFromParent || courts[0]);
    }
  }, [courts, selectedCourt, selectedCourtFromParent]);

  // Sync contact fields when user logs in
  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name);
      setCustomerWhatsapp((prev) => prev || user.phone);
    }
  }, [user]);

  // Load membership packages, reward settings & user's redeemed vouchers
  useEffect(() => {
    API.getMembershipPackages()
      .then(setMembershipPackages)
      .catch(console.error);
    API.getRewardSettings()
      .then(setRewardSettings)
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (!user) {
      setMyVouchers([]);
      return;
    }
    API.getCustomerVouchers()
      .then((list) => setMyVouchers((list || []).filter((cv) => cv.status === 'aktif')))
      .catch(() => setMyVouchers([]));
  }, [user]);

  // Load schedule slots when court or date changes
  useEffect(() => {
    if (!selectedCourt) return;
    let active = true;
    setLoadingSlots(true);
    API.getSchedules(selectedCourt.id, bookingDate)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : [];
        setScheduleSlots(list);
        // Keep only slots that are still available
        setSelectedSlots((prev) =>
          prev.filter((s) => list.some((item) => item.timeSlot === s && item.status === 'tersedia'))
        );
      })
      .catch(() => {
        if (!active) return;
        setScheduleSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCourt, bookingDate]);

  // Membership discount & booking window (ONLY when membership is active and not expired)
  const isMembershipActive = Boolean(
    user &&
      user.membership &&
      user.membership !== 'regular' &&
      user.membershipExpiresAt &&
      new Date(user.membershipExpiresAt).getTime() > Date.now()
  );

  let membershipDiscountPercent = 0;
  let priorityDays = rewardSettings?.regularPriorityDays || 2;
  if (isMembershipActive && user) {
    const pkg = membershipPackages.find(
      (p) => p.id === user.membership || p.name.toLowerCase() === user.membership.toLowerCase()
    );
    if (pkg) {
      membershipDiscountPercent = pkg.discountPercent;
      priorityDays = pkg.priorityDays;
    } else if (user.membership === 'bronze') {
      membershipDiscountPercent = 5;
      priorityDays = 3;
    } else if (user.membership === 'silver') {
      membershipDiscountPercent = 10;
      priorityDays = 5;
    } else if (user.membership === 'gold') {
      membershipDiscountPercent = 15;
      priorityDays = 7;
    }
  }

  const maxDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + priorityDays);
    return d.toISOString().split('T')[0];
  }, [priorityDays]);

  // Pricing calculation (automatic real-time; server re-computes authoritatively)
  const hourlyRate = selectedCourt ? selectedCourt.price : 0;
  const activeHours = selectedSlots.length > 0 ? selectedSlots.length : 0;
  const subtotal = hourlyRate * activeHours;
  const membershipDiscount = Math.round(subtotal * (membershipDiscountPercent / 100));
  const afterMembership = Math.max(0, subtotal - membershipDiscount);

  let voucherDiscount = 0;
  if (appliedVoucher && afterMembership >= appliedVoucher.minPurchase) {
    if (typeof appliedVoucher.discountAmount === 'number' && appliedVoucher.discountAmount >= 0) {
      voucherDiscount = Math.min(appliedVoucher.discountAmount, afterMembership);
    } else if (appliedVoucher.discountType === 'percent') {
      voucherDiscount = Math.round(afterMembership * (appliedVoucher.value / 100));
    } else {
      voucherDiscount = appliedVoucher.value;
    }
    if (appliedVoucher.maxDiscount && appliedVoucher.maxDiscount > 0) {
      voucherDiscount = Math.min(voucherDiscount, appliedVoucher.maxDiscount);
    }
    voucherDiscount = Math.min(voucherDiscount, afterMembership);
  }

  const finalAmount = Math.max(0, afterMembership - voucherDiscount);

  // Select consecutive available slots for a chosen duration
  const applyDurationSelection = (hours: number) => {
    setDesiredDuration(hours);
    setFormError('');

    const availableIndices = scheduleSlots
      .map((s, idx) => (s.status === 'tersedia' ? idx : -1))
      .filter((idx) => idx !== -1);

    if (availableIndices.length === 0) return;

    // Anchor at first currently selected slot if possible
    let startIdx = -1;
    if (selectedSlots.length > 0) {
      const sorted = [...selectedSlots].sort();
      startIdx = scheduleSlots.findIndex((s) => s.timeSlot === sorted[0]);
    }

    const tryFrom = (idx: number): string[] | null => {
      if (idx < 0 || idx + hours > scheduleSlots.length) return null;
      const chunk = scheduleSlots.slice(idx, idx + hours);
      if (chunk.every((s) => s.status === 'tersedia')) {
        return chunk.map((s) => s.timeSlot);
      }
      return null;
    };

    let chosen = startIdx !== -1 ? tryFrom(startIdx) : null;
    if (!chosen) {
      for (const idx of availableIndices) {
        const candidate = tryFrom(idx);
        if (candidate) {
          chosen = candidate;
          break;
        }
      }
    }

    if (chosen) {
      setSelectedSlots(chosen);
    } else {
      setFormError(`Tidak ditemukan ${hours} jam berurutan yang tersedia pada tanggal ini.`);
    }
  };

  const toggleSlotSelection = (timeSlot: string, status: string) => {
    if (status !== 'tersedia') return;
    setFormError('');
    setSelectedSlots((prev) => {
      const next = prev.includes(timeSlot)
        ? prev.filter((s) => s !== timeSlot)
        : [...prev, timeSlot].sort();
      if (next.length > 0) {
        setDesiredDuration(next.length);
      }
      return next;
    });
  };

  const handleApplyVoucher = async (overrideCode?: string) => {
    const targetCode = (overrideCode ?? voucherCode).trim();
    if (!targetCode) return;
    setVoucherMessage(null);
    try {
      const voucher = await API.verifyVoucher(targetCode, afterMembership);
      setAppliedVoucher(voucher);
      setVoucherCode(voucher.code);
      setVoucherMessage({
        type: 'success',
        text: `Kupon ${voucher.code} berhasil diterapkan (-Rp ${(voucher.discountAmount ?? 0).toLocaleString('id-ID')}).`
      });
    } catch (err: any) {
      setAppliedVoucher(null);
      setVoucherMessage({
        type: 'error',
        text: err.message || 'Kupon tidak ditemukan atau sudah tidak berlaku.'
      });
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedCourt) {
      setFormError('Silakan pilih lapangan terlebih dahulu.');
      return;
    }

    if (selectedSlots.length === 0) {
      setFormError('Silakan pilih minimal 1 jam bermain.');
      return;
    }

    if (!customerName.trim()) {
      setFormError('Nama lengkap wajib diisi.');
      return;
    }

    const cleanedPhone = customerWhatsapp.replace(/\D/g, '');
    if (cleanedPhone.length < 9) {
      setFormError('Masukkan nomor WhatsApp yang valid (minimal 9 digit).');
      return;
    }

    if (!user) {
      setFormError('Silakan masuk ke akun Anda terlebih dahulu untuk menyimpan dan mengonfirmasi booking.');
      return;
    }

    const bookingDetails = [...selectedSlots].sort().map((slot) => ({
      id: `det-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      bookingId: '',
      courtId: selectedCourt.id,
      courtName: selectedCourt.name,
      date: bookingDate,
      timeSlot: slot,
      price: hourlyRate
    }));

    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const combinedNotes = [
      customerName.trim() !== user.name ? `Atas nama: ${customerName.trim()}` : '',
      notes.trim()
    ]
      .filter(Boolean)
      .join(' | ');

    const bookingPayload: Booking = {
      id: `book-${Date.now()}`,
      userId: user.id,
      userName: customerName.trim(),
      userEmail: user.email,
      userPhone: customerWhatsapp.trim(),
      invoiceNumber,
      courtCategory: selectedCourt.category,
      totalAmount: subtotal,
      discountAmount: membershipDiscount + voucherDiscount,
      finalAmount,
      paymentMethod: selectedPaymentMethod,
      bookingType: 'harian',
      status: 'menunggu_pembayaran',
      notes: combinedNotes,
      createdAt: new Date().toISOString(),
      details: bookingDetails,
      promoCode: appliedVoucher?.code,
      qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${invoiceNumber}`
    };

    setSubmitting(true);
    try {
      const response = await API.createBooking(bookingPayload);
      onBookingSuccess();
      onNavigate('pembayaran', response.id);
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan pemesanan. Silakan coba lagi.');
      // Reload slots so user immediately sees accurate availability after a conflict
      if (selectedCourt) {
        API.getSchedules(selectedCourt.id, bookingDate)
          .then((list) => {
            setScheduleSlots(Array.isArray(list) ? list : []);
            setSelectedSlots((prev) =>
              prev.filter((s) => list.some((item) => item.timeSlot === s && item.status === 'tersedia'))
            );
          })
          .catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="font-sans py-10 sm:py-14 bg-[#F8FAFC] text-[#1E293B] min-h-screen">
      <div className="responsive-container max-w-6xl">
        {/* Back link */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F766E] hover:text-[#064E3B] mb-6 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>

        {/* Page Heading */}
        <div className="mb-8">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
            Reservasi Online
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1E293B] tracking-tight mt-1">
            Booking Lapangan Futsal
          </h1>
          <p className="text-sm text-[#475569] mt-1.5">
            Pilih lapangan, tanggal, jam bermain, serta durasi sewa. Total harga dihitung otomatis.
          </p>
        </div>

        <form onSubmit={handleConfirmBooking} className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Left Column: Booking Form */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* Step 1: Court, Date & Duration */}
            <section className="bg-white rounded-[16px] border border-[#E2E8F0] p-6 flex flex-col gap-5">
              <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
                <span className="w-6 h-6 rounded-full bg-[#064E3B] text-[#A3E635] text-xs font-bold flex items-center justify-center">
                  1
                </span>
                Pilih Lapangan, Tanggal &amp; Durasi
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {courts.map((c) => {
                  const active = selectedCourt?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCourt(c);
                        setSelectedSlots([]);
                      }}
                      className={`text-left rounded-xl p-3 border transition-all duration-200 cursor-pointer flex flex-col gap-2 ${
                        active
                          ? 'border-[#064E3B] bg-[#064E3B]/[0.04] ring-1 ring-[#064E3B]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0F766E]/50'
                      }`}
                    >
                      <img
                        src={c.image}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-24 object-cover rounded-lg"
                      />
                      <div>
                        <p className="text-xs font-bold text-[#1E293B] leading-snug line-clamp-1">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-[#64748B] mt-0.5">{c.courtType}</p>
                        <p className="text-xs font-bold text-[#064E3B] font-mono tabular-nums mt-1">
                          Rp {c.price.toLocaleString('id-ID')}/jam
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label htmlFor="booking-date" className="text-xs font-semibold text-[#475569] block mb-1.5">
                    Tanggal Bermain
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-[#0F766E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="booking-date"
                      type="date"
                      value={bookingDate}
                      min={today}
                      max={maxDate}
                      onChange={(e) => {
                        setBookingDate(e.target.value);
                        setSelectedSlots([]);
                      }}
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-sm font-mono text-[#1E293B] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Batas prioritas booking Anda: <span className="font-semibold text-[#064E3B]">H-{priorityDays}</span>
                    {!isMembershipActive ? ' (upgrade membership untuk booking lebih awal)' : ` (${user?.membership.toUpperCase()} aktif)`}
                  </p>
                </div>

                <div>
                  <span className="text-xs font-semibold text-[#475569] block mb-1.5">
                    Durasi Sewa
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4].map((hr) => {
                      const active = (selectedSlots.length || desiredDuration) === hr && selectedSlots.length > 0;
                      return (
                        <button
                          key={hr}
                          type="button"
                          onClick={() => applyDurationSelection(hr)}
                          className={`py-2.5 rounded-xl text-xs font-bold border transition-all duration-200 cursor-pointer tabular-nums ${
                            active
                              ? 'bg-[#064E3B] text-white border-[#064E3B]'
                              : 'bg-[#F8FAFC] text-[#1E293B] border-[#E2E8F0] hover:border-[#0F766E]'
                          }`}
                        >
                          {hr} Jam
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Step 2: Time Slots */}
            <section className="bg-white rounded-[16px] border border-[#E2E8F0] p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#064E3B] text-[#A3E635] text-xs font-bold flex items-center justify-center">
                    2
                  </span>
                  Pilih Jam Bermain
                </h2>
                <span className="text-xs font-mono text-[#64748B] tabular-nums">{bookingDate}</span>
              </div>

              <p className="text-xs text-[#475569]">
                Klik slot jam yang tersedia. Anda bisa memilih beberapa jam sekaligus.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {loadingSlots ? (
                  Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-xl skeleton" />
                  ))
                ) : (
                  scheduleSlots.map((slot) => {
                    const isSelected = selectedSlots.includes(slot.timeSlot);
                    const isOpen = slot.status === 'tersedia';
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={!isOpen}
                        onClick={() => toggleSlotSelection(slot.timeSlot, slot.status)}
                        className={`py-3 px-2 rounded-xl border text-center transition-all duration-150 flex flex-col items-center justify-center gap-0.5 ${
                          isSelected
                            ? 'bg-[#064E3B] text-white border-[#064E3B] shadow-sm cursor-pointer'
                            : isOpen
                              ? 'bg-[#F8FAFC] text-[#1E293B] border-[#E2E8F0] hover:border-[#0F766E] cursor-pointer'
                              : 'bg-[#F1F5F9] text-[#94A3B8] border-[#E2E8F0] cursor-not-allowed'
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {slot.timeSlot}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            isSelected
                              ? 'text-[#A3E635]'
                              : isOpen
                                ? 'text-[#0F766E]'
                                : 'text-[#64748B]'
                          }`}
                        >
                          {isSelected ? 'Dipilih' : isOpen ? 'Tersedia' : slot.status === 'dipesan' ? 'Dipesan' : 'Terkunci'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Step 3: Contact Info */}
            <section className="bg-white rounded-[16px] border border-[#E2E8F0] p-6 flex flex-col gap-4">
              <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
                <span className="w-6 h-6 rounded-full bg-[#064E3B] text-[#A3E635] text-xs font-bold flex items-center justify-center">
                  3
                </span>
                Data Pemesan
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="customer-name" className="text-xs font-semibold text-[#475569] block mb-1.5">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#0F766E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="customer-name"
                      type="text"
                      required
                      placeholder="Contoh: Rahmat Mulyadi"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-sm text-[#1E293B] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="customer-wa" className="text-xs font-semibold text-[#475569] block mb-1.5">
                    Nomor WhatsApp
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#0F766E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="customer-wa"
                      type="tel"
                      required
                      placeholder="Contoh: 081339638842"
                      value={customerWhatsapp}
                      onChange={(e) => setCustomerWhatsapp(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-sm font-mono text-[#1E293B] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="booking-notes" className="text-xs font-semibold text-[#475569] block mb-1.5">
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  id="booking-notes"
                  rows={2}
                  placeholder="Permintaan khusus seperti rompi latihan atau bola cadangan..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-sm text-[#1E293B] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                />
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Summary */}
          <aside className="bg-white rounded-[16px] border border-[#E2E8F0] p-6 shadow-sm flex flex-col gap-5 lg:sticky lg:top-24">
            <h2 className="text-base font-bold text-[#1E293B] flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
              <Receipt className="w-4 h-4 text-[#0F766E]" />
              Ringkasan Booking
            </h2>

            {selectedCourt && (
              <div className="flex items-center gap-3 pb-4 border-b border-[#E2E8F0]">
                <img
                  src={selectedCourt.image}
                  alt={selectedCourt.name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-14 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1E293B] truncate">{selectedCourt.name}</p>
                  <p className="text-xs text-[#64748B]">{selectedCourt.courtType}</p>
                  <p className="text-xs font-mono font-bold text-[#064E3B] tabular-nums mt-0.5">
                    Rp {selectedCourt.price.toLocaleString('id-ID')}/jam
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Tanggal</span>
                <span className="font-mono font-medium text-[#1E293B] tabular-nums">{bookingDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Durasi sewa</span>
                <span className="font-semibold text-[#1E293B] tabular-nums">{activeHours} Jam</span>
              </div>
              {selectedSlots.length > 0 && (
                <div className="flex justify-between items-start gap-2">
                  <span className="text-[#64748B] shrink-0">Jam</span>
                  <span className="font-mono text-xs text-right text-[#1E293B] tabular-nums leading-relaxed">
                    {[...selectedSlots].sort().join(', ')}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
                <span className="text-[#64748B]">Subtotal</span>
                <span className="font-mono font-semibold text-[#1E293B] tabular-nums">
                  Rp {subtotal.toLocaleString('id-ID')}
                </span>
              </div>

              {user && membershipDiscount > 0 && (
                <div className="flex justify-between gap-2 text-[#0F766E]">
                  <span>Diskon Member ({membershipDiscountPercent}%)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -Rp {membershipDiscount.toLocaleString('id-ID')}
                  </span>
                </div>
              )}

              {appliedVoucher && (
                <div className="flex justify-between gap-2 text-[#0F766E]">
                  <span>Kupon ({appliedVoucher.code})</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -Rp {voucherDiscount.toLocaleString('id-ID')}
                  </span>
                </div>
              )}
            </div>

            {/* Optional Voucher */}
            <div className="border-y border-[#E2E8F0] py-4 flex flex-col gap-2">
              <label htmlFor="voucher-input" className="text-xs font-semibold text-[#475569] inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#0F766E]" />
                Kode Kupon (Opsional)
              </label>
              <div className="flex rounded-full overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC] focus-within:border-[#0F766E]">
                <input
                  id="voucher-input"
                  type="text"
                  placeholder="Contoh: UTM10"
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value)}
                  className="px-4 py-2 w-full text-xs font-mono uppercase text-[#1E293B] bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleApplyVoucher()}
                  className="px-4 bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#0F766E] transition-colors cursor-pointer shrink-0"
                >
                  Pakai
                </button>
              </div>
              {myVouchers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {myVouchers.map((cv) => (
                    <button
                      key={cv.id}
                      type="button"
                      onClick={() => handleApplyVoucher(cv.code)}
                      className="text-[10px] font-mono px-2 py-1 rounded-lg border border-[#0F766E]/30 bg-[#0F766E]/5 text-[#064E3B] hover:bg-[#0F766E]/15 cursor-pointer"
                    >
                      {cv.code}
                    </button>
                  ))}
                </div>
              )}
              {appliedVoucher && (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedVoucher(null);
                    setVoucherCode('');
                    setVoucherMessage(null);
                  }}
                  className="text-[10px] text-red-600 font-semibold self-start hover:underline cursor-pointer"
                >
                  Hapus kupon
                </button>
              )}
              {voucherMessage && (
                <p
                  className={`text-xs flex items-center gap-1 ${
                    voucherMessage.type === 'success' ? 'text-[#0F766E]' : 'text-red-600'
                  }`}
                >
                  {voucherMessage.type === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {voucherMessage.text}
                </p>
              )}
            </div>

            {/* Payment Method */}
            <div>
              <label htmlFor="payment-method" className="text-xs font-semibold text-[#475569] flex items-center gap-1.5 mb-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#0F766E]" />
                Metode Pembayaran
              </label>
              <select
                id="payment-method"
                value={selectedPaymentMethod}
                onChange={(e) => setSelectedPaymentMethod(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-sm text-[#1E293B] focus:outline-none focus:border-[#0F766E]"
              >
                <option value="BCA">Transfer Bank BCA</option>
                <option value="BRI">Transfer Bank BRI</option>
                <option value="Bank NTB Syariah">Bank NTB Syariah</option>
                <option value="DANA">DANA E-Wallet</option>
                <option value="OVO">OVO E-Wallet</option>
                <option value="GoPay">GoPay E-Wallet</option>
              </select>
            </div>

            {/* Total */}
            <div className="flex items-end justify-between pt-2">
              <span className="text-sm font-medium text-[#475569]">Total Harga</span>
              <span className="text-2xl font-extrabold text-[#064E3B] font-mono tabular-nums">
                Rp {finalAmount.toLocaleString('id-ID')}
              </span>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>{formError}</p>
                  {!user && (
                    <button
                      type="button"
                      onClick={() => onNavigate('login')}
                      className="font-bold underline mt-1 cursor-pointer"
                    >
                      Masuk sekarang
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] disabled:opacity-60 text-[#064E3B] font-bold text-sm sm:text-base shadow-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-5 h-5" />
              {submitting ? 'Memproses...' : 'Konfirmasi Booking'}
            </button>

            {!user && (
              <p className="text-xs text-center text-[#64748B]">
                Sudah punya akun?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                >
                  Masuk terlebih dahulu
                </button>
              </p>
            )}
          </aside>
        </form>
      </div>
    </div>
  );
}
