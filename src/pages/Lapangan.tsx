/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Star, Eye, CheckCircle2, Heart, MessageSquare, Plus, X, Calendar } from 'lucide-react';
import { Court, Review, UserProfile } from '../types';
import { API } from '../api';

interface LapanganProps {
  courts: Court[];
  user: UserProfile | null;
  onBookingTrigger: (court: Court) => void;
  onNavigate: (view: string) => void;
}

export default function Lapangan({ courts, user, onBookingTrigger, onNavigate }: LapanganProps) {
  const [activeCourt, setActiveCourt] = useState<Court | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [todayAvailability, setTodayAvailability] = useState<Record<string, number>>({});
  const [newRating, setNewRating] = useState(5);
  const [newReviewText, setNewReviewText] = useState('');
  const [reviewNotice, setReviewNotice] = useState<string>('');

  const [favorites, setFavorites] = useState<string[]>(() => {
    const saved = localStorage.getItem('utm_fav_courts');
    return saved ? JSON.parse(saved) : [];
  });

  const today = useMemo(() => new Date().toISOString().split('T')[0], []);

  useEffect(() => {
    if (courts.length === 0) return;
    let active = true;
    Promise.all(
      courts.map(async (c) => {
        try {
          const slots = await API.getSchedules(c.id, today);
          return [c.id, Array.isArray(slots) ? slots.filter((s) => s.status === 'tersedia').length : 0] as const;
        } catch {
          return [c.id, -1] as const;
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

  useEffect(() => {
    if (activeCourt) {
      API.getReviews(activeCourt.id)
        .then(setReviews)
        .catch(console.error);
    }
  }, [activeCourt]);

  const toggleFavorite = (courtId: string) => {
    const updated = favorites.includes(courtId)
      ? favorites.filter((id) => id !== courtId)
      : [...favorites, courtId];
    setFavorites(updated);
    localStorage.setItem('utm_fav_courts', JSON.stringify(updated));
  };

  const handlePostReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeCourt) {
      onNavigate('login');
      return;
    }
    if (!newReviewText.trim()) return;

    const reviewObj: Review = {
      id: `rev-${Date.now()}`,
      courtId: activeCourt.id,
      userId: user.id,
      userName: user.name,
      userPhoto: user.photoUrl,
      rating: newRating,
      reviewText: newReviewText.trim(),
      createdAt: new Date().toISOString()
    };

    try {
      const saved = await API.createReview(reviewObj);
      setReviews((prev) => [saved, ...prev]);
      setNewReviewText('');
      setReviewNotice('Terima kasih, ulasan Anda telah ditambahkan.');
      setTimeout(() => setReviewNotice(''), 3000);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="font-sans py-12 sm:py-16 bg-[#F8FAFC] text-[#1E293B] min-h-screen">
      <div className="responsive-container">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0F766E]">
            Katalog Arena
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1E293B] tracking-tight mt-2 text-balance">
            Pilihan Lapangan Futsal
          </h1>
          <p className="text-sm sm:text-base text-[#475569] mt-2 leading-relaxed">
            Bandingkan jenis permukaan lantai, ukuran lapangan, fasilitas penunjang, dan ulasan pemain sebelum memesan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch">
          {courts.map((court) => {
            const isFav = favorites.includes(court.id);
            const openToday = todayAvailability[court.id];
            const isAvailable = court.status === 'aktif' && (openToday === undefined || openToday > 0);
            const statusLabel =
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
                className="bg-white rounded-[16px] overflow-hidden border border-[#E2E8F0] hover:border-[#0F766E]/40 hover:shadow-lg transition-all duration-200 flex flex-col h-full group"
              >
                <div className="relative h-56 shrink-0 overflow-hidden bg-[#064E3B]/10">
                  <img
                    src={court.image}
                    alt={court.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1E293B]/65 via-transparent to-transparent" />
                  <button
                    type="button"
                    aria-label={isFav ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                    onClick={() => toggleFavorite(court.id)}
                    className="absolute top-3.5 right-3.5 w-9 h-9 bg-white/95 hover:bg-white rounded-full shadow-sm flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                  >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-red-500 text-red-500' : 'text-[#475569]'}`} />
                  </button>
                  <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between text-xs text-white font-medium">
                    <span>{court.courtType} · {court.size}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Star className="w-3.5 h-3.5 text-[#A3E635] fill-[#A3E635]" />
                      {court.rating} ({court.reviewsCount})
                    </span>
                  </div>
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${isAvailable ? 'text-[#0F766E]' : 'text-amber-600'}`}
                      />
                      <span className={isAvailable ? 'text-[#0F766E]' : 'text-amber-700'}>{statusLabel}</span>
                    </div>

                    <h2 className="font-bold text-lg text-[#1E293B] leading-snug">{court.name}</h2>

                    <p className="text-sm text-[#475569] line-clamp-3 leading-relaxed">
                      {court.description}
                    </p>

                    <p className="text-xs text-[#64748B] leading-relaxed">
                      {court.facilities.slice(0, 6).join(' · ')}
                      {court.facilities.length > 6 ? ` · +${court.facilities.length - 6} lainnya` : ''}
                    </p>
                  </div>

                  <div className="border-t border-[#E2E8F0] pt-4 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs text-[#64748B] block">Harga sewa</span>
                      <span className="text-lg font-extrabold text-[#064E3B] font-mono tabular-nums">
                        Rp {court.price.toLocaleString('id-ID')}
                        <span className="text-xs font-sans font-normal text-[#64748B]">/jam</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveCourt(court)}
                        aria-label={`Detail ${court.name}`}
                        className="w-10 h-10 rounded-full border border-[#E2E8F0] hover:border-[#064E3B] text-[#1E293B] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onBookingTrigger(court)}
                        className="px-5 py-2.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Booking
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Court Details & Reviews Modal */}
        {activeCourt && (
          <div className="fixed inset-0 bg-[#1E293B]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-[16px] w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl border border-[#E2E8F0] flex flex-col">
              <div className="px-6 py-4 border-b border-[#E2E8F0] flex justify-between items-center">
                <div>
                  <p className="text-xs font-medium text-[#0F766E]">
                    {activeCourt.courtType} · {activeCourt.size}
                  </p>
                  <h3 className="font-bold text-xl text-[#1E293B] mt-0.5">{activeCourt.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCourt(null);
                    setReviews([]);
                  }}
                  aria-label="Tutup detail"
                  className="p-2 hover:bg-[#F1F5F9] rounded-full transition-colors cursor-pointer text-[#64748B]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto">
                <div className="h-64 md:h-full min-h-[260px] rounded-[12px] overflow-hidden bg-[#064E3B]/10">
                  <img
                    src={activeCourt.image}
                    alt={activeCourt.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex flex-col gap-5">
                  <div>
                    <h4 className="text-sm font-bold text-[#1E293B] mb-1.5">Deskripsi</h4>
                    <p className="text-sm leading-relaxed text-[#475569]">{activeCourt.description}</p>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-[#1E293B] mb-2">Fasilitas Tersedia</h4>
                    <div className="grid grid-cols-2 gap-2">
                      {activeCourt.facilities.map((fac, idx) => (
                        <div key={idx} className="flex gap-2 items-center text-xs sm:text-sm text-[#334155]">
                          <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                          <span>{fac}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[#E2E8F0] pt-4">
                    <h4 className="text-sm font-bold text-[#1E293B] flex items-center gap-1.5 mb-3">
                      <MessageSquare className="w-4 h-4 text-[#0F766E]" />
                      Ulasan Pemain ({reviews.length})
                    </h4>

                    {user ? (
                      <form onSubmit={handlePostReview} className="mb-4 p-4 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] flex flex-col gap-3">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-semibold text-[#1E293B]">Tulis ulasan</span>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setNewRating(star)}
                                className="p-0.5 cursor-pointer"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    star <= newRating ? 'text-amber-500 fill-amber-500' : 'text-[#CBD5E1]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          required
                          placeholder="Bagikan pengalaman bermain Anda..."
                          value={newReviewText}
                          onChange={(e) => setNewReviewText(e.target.value)}
                          className="w-full bg-white border border-[#E2E8F0] rounded-lg p-2.5 text-xs focus:outline-none focus:border-[#0F766E]"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-[#064E3B] text-white font-semibold text-xs rounded-full self-end hover:bg-[#0F766E] transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Kirim Ulasan
                        </button>
                        {reviewNotice && (
                          <span className="text-xs text-[#0F766E] font-medium">{reviewNotice}</span>
                        )}
                      </form>
                    ) : (
                      <p className="text-xs text-[#64748B] mb-4">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCourt(null);
                            onNavigate('login');
                          }}
                          className="text-[#0F766E] font-semibold hover:underline cursor-pointer"
                        >
                          Masuk
                        </button>{' '}
                        untuk menulis ulasan lapangan ini.
                      </p>
                    )}

                    <div className="space-y-3 max-h-44 overflow-y-auto pr-1">
                      {reviews.length === 0 ? (
                        <p className="text-xs text-[#64748B] text-center py-4">Belum ada ulasan.</p>
                      ) : (
                        reviews.map((r) => (
                          <div key={r.id} className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] flex gap-2.5 items-start">
                            {r.userPhoto ? (
                              <img
                                src={r.userPhoto}
                                alt={r.userName}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#064E3B] text-[#A3E635] text-xs font-bold flex items-center justify-center shrink-0">
                                {r.userName.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex justify-between items-center">
                                <span className="text-xs font-semibold text-[#1E293B] truncate">{r.userName}</span>
                                <span className="text-[11px] font-mono text-[#475569] inline-flex items-center gap-0.5 tabular-nums">
                                  <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                  {r.rating}
                                </span>
                              </div>
                              <p className="text-xs text-[#475569] mt-1 leading-relaxed">{r.reviewText}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex justify-between items-center">
                <div>
                  <span className="text-xs text-[#64748B] block">Harga sewa</span>
                  <span className="text-lg font-extrabold text-[#064E3B] font-mono tabular-nums">
                    Rp {activeCourt.price.toLocaleString('id-ID')}
                    <span className="text-xs font-sans font-normal text-[#64748B]">/jam</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const court = activeCourt;
                    setActiveCourt(null);
                    onBookingTrigger(court);
                  }}
                  className="px-6 py-3 rounded-full bg-[#A3E635] hover:bg-[#BEF264] text-[#064E3B] font-bold text-sm transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  <Calendar className="w-4 h-4" />
                  Booking Sekarang
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
