/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, X, PhoneCall } from 'lucide-react';
import { UserProfile, ChatMessage, AppSettings } from '../types';
import { API } from '../api';

interface FloatingWidgetsProps {
  user: UserProfile | null;
  settings: AppSettings;
}

export default function FloatingWidgets({ user, settings }: FloatingWidgetsProps) {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [chatError, setChatError] = useState('');
  const [sending, setSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Real DB-persisted chat sync with 3s polling
  useEffect(() => {
    if (!isChatOpen || !user) return;
    let active = true;

    const loadChats = () => {
      API.getChats()
        .then(chats => {
          if (!active) return;
          const filtered = chats
            .filter(
              c =>
                (c.senderId === user.id && c.receiverId === 'admin') ||
                (c.senderId === 'admin' && c.receiverId === user.id)
            )
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          setMessages(filtered);
        })
        .catch(() => {
          if (!active) return;
        });
    };

    loadChats();
    const timer = window.setInterval(loadChats, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isChatOpen, user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !inputMessage.trim() || sending) return;
    setChatError('');
    setSending(true);
    const text = inputMessage.trim();
    setInputMessage('');

    try {
      const saved = await API.sendChatMessage({
        id: `chat-${Date.now()}`,
        senderId: user.id,
        senderName: user.name,
        receiverId: 'admin',
        message: text,
        createdAt: new Date().toISOString(),
        isRead: false
      });
      setMessages(prev => [...prev, saved]);
    } catch (err: any) {
      setInputMessage(text);
      setChatError(err.message || 'Gagal mengirim pesan.');
    } finally {
      setSending(false);
    }
  };

  const openWhatsApp = () => {
    const text = encodeURIComponent(
      `Halo Admin UTM Sport Center, saya tertarik untuk booking lapangan olahraga. Bisa dibantu ketersediaan hari ini?`
    );
    window.open(`https://wa.me/${settings.whatsappContact.replace(/\D/g, '')}?text=${text}`, '_blank', 'noreferrer');
  };

  return (
    <div id="floating-widgets-container" className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3.5 font-sans">
      
      {/* Live Chat Floating Trigger / Widget */}
      {isChatOpen ? (
        <div className="w-80 md:w-96 h-[450px] bg-white dark:bg-sport-slate rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-300">
          
          {/* Chat Header */}
          <div className="bg-sport-navy text-white px-4 py-3.5 flex justify-between items-center">
            <div className="flex items-center gap-2.5">
              <div className="w-3 h-3 bg-green-400 rounded-full animate-ping"></div>
              <div>
                <h4 className="font-bold text-sm">Live Chat UTM Sport</h4>
                <p className="text-[10px] text-gray-300">Respon dalam beberapa detik</p>
              </div>
            </div>
            <button 
              onClick={() => setIsChatOpen(false)}
              className="p-1 hover:bg-white/10 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-gray-50 dark:bg-sport-dark/60">
            {!user ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 gap-2">
                <MessageSquare className="w-8 h-8 text-gray-300" />
                <p className="text-xs font-bold text-gray-700">Masuk untuk Chat dengan Admin</p>
                <p className="text-[11px] text-gray-500">
                  Seluruh percakapan tersimpan permanen di akun Anda agar Admin dapat membalas langsung.
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 gap-2">
                <p className="text-xs text-gray-500">Belum ada pesan. Kirim pesan pertama Anda ke Admin UTM Sport Center!</p>
              </div>
            ) : (
              messages.map((msg) => (
                <div 
                  key={msg.id} 
                  className={`flex flex-col ${msg.senderId === user.id ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 mb-0.5 font-medium px-1">
                    {msg.senderName}
                  </span>
                  <div 
                    className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                      msg.senderId === user.id
                        ? 'bg-sport-navy text-white rounded-tr-none shadow-sm'
                        : 'bg-white dark:bg-sport-slate text-gray-800 dark:text-gray-200 rounded-tl-none border border-gray-100 dark:border-gray-800 shadow-sm'
                    }`}
                  >
                    {msg.message}
                  </div>
                  <span className="text-[9px] text-gray-400 dark:text-gray-500 mt-1 font-mono px-1">
                    {new Date(msg.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div className="px-3 py-1.5 bg-red-50 text-red-600 text-[10px] font-semibold border-t border-red-100">
              {chatError}
            </div>
          )}

          {/* Chat Footer Input */}
          <form onSubmit={handleSendMessage} className="p-3 bg-white dark:bg-sport-slate border-t border-gray-100 dark:border-gray-800 flex gap-2">
            <input 
              type="text" 
              disabled={!user || sending}
              placeholder={user ? 'Ketik pesan untuk Admin...' : 'Login terlebih dahulu...'}
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              className="flex-1 bg-gray-50 dark:bg-sport-dark border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-sport-navy dark:focus:border-sport-green text-gray-800 dark:text-white disabled:opacity-50"
            />
            <button 
              type="submit"
              disabled={!user || sending || !inputMessage.trim()}
              className="p-2 bg-sport-navy dark:bg-sport-navy-light text-white rounded-xl hover:bg-sport-navy-light cursor-pointer shadow-md transition-all flex items-center justify-center disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

        </div>
      ) : (
        <button
          onClick={() => setIsChatOpen(true)}
          className="w-13 h-13 bg-sport-navy text-white rounded-full flex items-center justify-center shadow-2xl hover:bg-sport-navy-light hover:scale-110 active:scale-95 transition-all duration-300 cursor-pointer group"
          title="Tanya Admin UTM Sport Center"
        >
          <MessageSquare className="w-6 h-6" />
          <span className="absolute right-15 bg-sport-navy text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none whitespace-nowrap">
            Live Chat Admin
          </span>
        </button>
      )}

    </div>
  );
}
