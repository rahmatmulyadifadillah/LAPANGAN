/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { MapPin, Phone, Mail, Clock, Instagram, Facebook, Youtube, Send } from 'lucide-react';
import { AppSettings } from '../types';

interface FooterProps {
  onNavigate: (view: string) => void;
  settings: AppSettings;
}

export default function Footer({ onNavigate, settings }: FooterProps) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) {
      setSubscribed(true);
      setEmail('');
      setTimeout(() => setSubscribed(false), 3500);
    }
  };

  const brandTitle = settings?.brandName || settings?.siteName || 'UTM Sport Center';
  const brandAddress =
    settings?.address ||
    'Jl. Pemuda No. 12, Dasan Agung Baru, Kec. Selaparang, Kota Mataram, NTB 83125';
  const brandPhone = settings?.whatsappContact || '081339638842';
  const brandEmail = settings?.emailContact || 'info@utmsportcenter.com';
  const brandAbout =
    settings?.footerText ||
    'Arena futsal modern di Mataram, NTB dengan lantai Vinyl premium, rumput sintetis terawat, dan sistem booking jadwal real-time.';
  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#064E3B] text-white/85 pt-16 pb-8 font-sans">
      <div className="responsive-container grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        {/* Brand */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5">
            {settings?.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={brandTitle}
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain rounded-lg bg-white/10 p-1"
              />
            ) : (
              <span className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                  <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" stroke="#A3E635" strokeWidth="1.8" />
                  <line x1="12" y1="4.5" x2="12" y2="19.5" stroke="#A3E635" strokeWidth="1.5" />
                  <circle cx="12" cy="12" r="2.75" stroke="#FFFFFF" strokeWidth="1.6" />
                </svg>
              </span>
            )}
            <h2 className="text-lg font-bold text-white tracking-tight">{brandTitle}</h2>
          </div>
          <p className="text-sm text-white/75 leading-relaxed">{brandAbout}</p>
          <div className="flex items-center gap-2.5 mt-1">
            {settings?.instagramContact && (
              <a
                href={`https://instagram.com/${settings.instagramContact.replace('@', '')}`}
                target="_blank"
                rel="noreferrer"
                referrerPolicy="no-referrer"
                aria-label="Instagram"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-[#A3E635] hover:text-[#064E3B] flex items-center justify-center transition-colors duration-200"
              >
                <Instagram className="w-4 h-4" />
              </a>
            )}
            {settings?.facebookContact && (
              <a
                href={
                  settings.facebookContact.startsWith('http')
                    ? settings.facebookContact
                    : `https://facebook.com/${settings.facebookContact}`
                }
                target="_blank"
                rel="noreferrer"
                referrerPolicy="no-referrer"
                aria-label="Facebook"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-[#A3E635] hover:text-[#064E3B] flex items-center justify-center transition-colors duration-200"
              >
                <Facebook className="w-4 h-4" />
              </a>
            )}
            {settings?.youtubeContact && (
              <a
                href={
                  settings.youtubeContact.startsWith('http')
                    ? settings.youtubeContact
                    : `https://youtube.com/${settings.youtubeContact}`
                }
                target="_blank"
                rel="noreferrer"
                referrerPolicy="no-referrer"
                aria-label="YouTube"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-[#A3E635] hover:text-[#064E3B] flex items-center justify-center transition-colors duration-200"
              >
                <Youtube className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        {/* Navigasi */}
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Navigasi
            <span className="block w-8 h-0.5 bg-[#A3E635] rounded-full mt-2" />
          </h3>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm text-white/80">
            {[
              { label: 'Home', view: 'home' },
              { label: 'Lapangan', view: 'lapangan' },
              { label: 'Jadwal', view: 'jadwal' },
              { label: 'Tentang Kami', view: 'tentang-kami' },
              { label: 'Turnamen', view: 'turnamen' },
              { label: 'Galeri', view: 'galeri' },
              { label: 'FAQ', view: 'faq' },
              { label: 'Kontak', view: 'kontak' }
            ].map((link) => (
              <li key={link.view}>
                <button
                  type="button"
                  onClick={() => onNavigate(link.view)}
                  className="hover:text-[#A3E635] transition-colors cursor-pointer text-left"
                >
                  {link.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Kontak & Lokasi */}
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Kontak &amp; Lokasi
            <span className="block w-8 h-0.5 bg-[#A3E635] rounded-full mt-2" />
          </h3>
          <div className="flex flex-col gap-3 text-sm text-white/80">
            <div className="flex gap-2.5 items-start">
              <MapPin className="w-4 h-4 text-[#A3E635] shrink-0 mt-1" />
              <span className="leading-relaxed text-xs sm:text-sm">{brandAddress}</span>
            </div>
            <div className="flex gap-2.5 items-center">
              <Phone className="w-4 h-4 text-[#A3E635] shrink-0" />
              <span className="font-mono text-xs sm:text-sm tabular-nums">{brandPhone}</span>
            </div>
            <div className="flex gap-2.5 items-center">
              <Mail className="w-4 h-4 text-[#A3E635] shrink-0" />
              <span className="text-xs sm:text-sm break-all">{brandEmail}</span>
            </div>
            <div className="flex gap-2.5 items-center">
              <Clock className="w-4 h-4 text-[#A3E635] shrink-0" />
              <span className="text-xs sm:text-sm">Senin – Minggu, 07:00 – 23:00 WITA</span>
            </div>
          </div>
        </div>

        {/* Info Promo */}
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Info &amp; Promo
            <span className="block w-8 h-0.5 bg-[#A3E635] rounded-full mt-2" />
          </h3>
          <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
            Dapatkan kabar promo sewa lapangan, jadwal turnamen, dan event komunitas terbaru di Mataram.
          </p>
          <form onSubmit={handleSubscribe} className="flex flex-col gap-2">
            <div className="flex rounded-full overflow-hidden border border-white/20 bg-white/10 focus-within:border-[#A3E635] transition-colors">
              <input
                type="email"
                required
                placeholder="Alamat email Anda"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="px-4 py-2.5 w-full text-xs sm:text-sm text-white placeholder-white/55 bg-transparent focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Kirim email langganan"
                className="px-4 bg-[#A3E635] text-[#064E3B] hover:bg-[#BEF264] transition-colors cursor-pointer flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            {subscribed && (
              <span className="text-xs text-[#A3E635] font-medium">
                Terima kasih, email Anda sudah terdaftar.
              </span>
            )}
          </form>
        </div>
      </div>

      <div className="responsive-container border-t border-white/15 mt-12 pt-6 text-center text-xs text-white/65">
        <p>© {year} {brandTitle} · Mataram, Nusa Tenggara Barat. Hak cipta dilindungi.</p>
      </div>
    </footer>
  );
}
