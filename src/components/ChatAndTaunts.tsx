import React, { useState, useEffect, useRef } from 'react';
import { Send, Smile, MessageSquare, ChevronUp, ChevronDown } from 'lucide-react';
import { ChatMessage } from '../types';
import { sound } from '../services/audio';

interface ChatAndTauntsProps {
  messages: ChatMessage[];
  onSendMessage: (text: string, type?: 'text' | 'taunt') => void;
  collapsedDefault?: boolean;
}

const QUICK_TAUNTS = [
  { emoji: '🔥', text: 'On Fire!' },
  { emoji: '💀', text: 'Rest in Peace' },
  { emoji: '⚡', text: 'Too Slow!' },
  { emoji: '👑', text: 'Bow Down' },
  { emoji: '🤯', text: 'Mind Blown' },
  { emoji: '🤝', text: 'Good Game!' },
  { emoji: '😂', text: 'Hahaha' },
  { emoji: '🛡️', text: 'Nice Try!' },
];

export const ChatAndTaunts: React.FC<ChatAndTauntsProps> = ({
  messages,
  onSendMessage,
  collapsedDefault = false,
}) => {
  const [inputText, setInputText] = useState('');
  const [isExpanded, setIsExpanded] = useState(!collapsedDefault);
  const [showTauntPicker, setShowTauntPicker] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    sound.playMove();
    onSendMessage(inputText.trim(), 'text');
    setInputText('');
  };

  const handleSendTaunt = (tauntText: string) => {
    sound.playPunch();
    onSendMessage(tauntText, 'taunt');
    setShowTauntPicker(false);
  };

  return (
    <div className="w-full bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-xl backdrop-blur-md">
      {/* Header bar */}
      <div 
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center justify-between px-3.5 py-2.5 bg-slate-950/60 border-b border-slate-800/80 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-semibold text-slate-300">Room Chat & Taunts</span>
          {messages.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-cyan-950 text-cyan-300 border border-cyan-800/50">
              {messages.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-slate-400">
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </div>
      </div>

      {isExpanded && (
        <div className="p-3 flex flex-col gap-2.5">
          {/* Quick Taunt Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[10px] font-mono uppercase text-slate-500 whitespace-nowrap mr-1">
              Taunts:
            </span>
            {QUICK_TAUNTS.slice(0, 5).map((t, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSendTaunt(`${t.emoji} ${t.text}`)}
                className="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 text-xs text-slate-200 flex items-center gap-1 transition shrink-0 active:scale-95"
              >
                <span>{t.emoji}</span>
                <span className="text-[11px] font-medium hidden sm:inline">{t.text}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowTauntPicker(!showTauntPicker)}
              className="px-2 py-1 rounded-lg bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-500/30 text-cyan-300 text-xs shrink-0 transition"
            >
              + More
            </button>
          </div>

          {showTauntPicker && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 bg-slate-950 rounded-lg border border-slate-800">
              {QUICK_TAUNTS.map((t, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendTaunt(`${t.emoji} ${t.text}`)}
                  className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-left flex items-center gap-1.5 transition text-slate-300"
                >
                  <span className="text-sm">{t.emoji}</span>
                  <span className="text-[11px] truncate">{t.text}</span>
                </button>
              ))}
            </div>
          )}

          {/* Messages list */}
          <div 
            ref={scrollRef}
            className="h-28 overflow-y-auto space-y-1.5 pr-1 font-sans text-xs"
          >
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-500 text-[11px] italic">
                No taunts or messages yet. Say hi or drop a taunt!
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div 
                  key={idx} 
                  className={`flex items-start gap-1.5 p-1.5 rounded-lg ${
                    msg.type === 'taunt' 
                      ? 'bg-fuchsia-950/20 border border-fuchsia-500/20 text-fuchsia-200' 
                      : 'bg-slate-950/50 text-slate-300'
                  }`}
                >
                  <span className="text-sm select-none">{msg.senderAvatar}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[11px] text-cyan-400 truncate">
                        {msg.senderName}
                      </span>
                      <span className="text-[9px] text-slate-500">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </div>
                    <p className={`break-words text-xs ${msg.type === 'taunt' ? 'font-bold text-fuchsia-300' : 'text-slate-200'}`}>
                      {msg.text}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Input field */}
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Send message or GG..."
              maxLength={80}
              className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 focus:border-cyan-400 text-xs text-white outline-none transition"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white font-medium text-xs flex items-center gap-1 transition"
            >
              <Send className="w-3 h-3" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
