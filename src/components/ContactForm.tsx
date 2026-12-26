import React, { useState } from 'react';
import { Mail, Send, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { sound } from '../services/audio';
import { fetchJsonWithRateLimitWait, parseResponseSafe } from '../lib/http';

interface ContactFormProps {
  onShowToast?: (message: string) => void;
}

const FORMSUBMIT_AJAX_URL = 'https://formsubmit.co/ajax/symphony10.sw@gmail.com';

export const ContactForm: React.FC<ContactFormProps> = ({ onShowToast }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'activation' | 'error';
    text: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSending) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanDescription = description.trim();

    if (!cleanName || !cleanEmail || !cleanDescription) {
      setStatus({
        type: 'error',
        text: 'Please fill in all fields including your description before sending.',
      });
      sound.playBlock();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setStatus({
        type: 'error',
        text: 'Please enter a valid email address.',
      });
      sound.playBlock();
      return;
    }

    setIsSending(true);
    setStatus(null);
    sound.playButton();

    try {
      // 1. Fast path: pooled Gmail SMTP directly from our server (~0.5s)
      const directRes = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          message: cleanDescription,
        }),
      }).catch(() => null);

      if (directRes) {
        const directParsed = await parseResponseSafe<{ sent?: boolean; fallback?: boolean; error?: string }>(directRes);
        if (directParsed.ok && directParsed.data?.sent) {
          setName('');
          setEmail('');
          setDescription('');
          setStatus({
            type: 'success',
            text: 'Message sent to Ayan! Check symphony10.sw@gmail.com.',
          });
          sound.playWin();
          onShowToast?.('Message sent!');
          return;
        }
        if (directRes.status === 400 && directParsed.error) {
          setStatus({ type: 'error', text: directParsed.error });
          sound.playBlock();
          return;
        }
      }

      // 2. Fallback: FormSubmit AJAX with captcha disabled and no retry wait
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 12000);
      const parsed = await fetchJsonWithRateLimitWait<{
        success?: boolean | string;
        message?: string;
      }>(
        FORMSUBMIT_AJAX_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            name: cleanName,
            email: cleanEmail,
            description: cleanDescription,
            _subject: 'New message from Ayan Games!',
            _captcha: 'false',
            _template: 'table',
          }),
          signal: controller.signal,
        },
        { retries: 0 }
      ).finally(() => window.clearTimeout(timeoutId));

      const data = parsed.data;
      const isSuccess =
        parsed.ok && (data?.success === true || data?.success === 'true');
      const serverMessage = (data?.message || '').trim();

      if (isSuccess) {
        setName('');
        setEmail('');
        setDescription('');
        setStatus({
          type: 'success',
          text: 'Message sent to Ayan! It should arrive in Gmail shortly.',
        });
        sound.playWin();
        onShowToast?.('Message sent!');
        return;
      }

      if (/activat/i.test(serverMessage)) {
        setStatus({
          type: 'activation',
          text:
            'FormSubmit sent a one-time activation email to symphony10.sw@gmail.com. Open that email and click "Activate Form" once, then send again!',
        });
        sound.playSpecial();
        return;
      }

      setStatus({
        type: 'error',
        text:
          serverMessage ||
          parsed.error ||
          'Could not send the message right now. Please try again in a moment.',
      });
      sound.playBlock();
    } catch {
      setStatus({
        type: 'error',
        text: 'Sending timed out or could not reach the server. Please try again.',
      });
      sound.playBlock();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      id="contact-form"
      aria-label="Send a Message"
      className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 pb-10"
    >
      <div className="rounded-3xl bg-slate-900/80 border border-cyan-500/30 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-cyan-950/90 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-arcade text-sm sm:text-base text-white">
              CONTACT AYAN
            </h2>
            <p className="text-xs text-slate-400 font-mono">
              Send a quick message directly to Gmail
            </p>
          </div>
        </div>

        <form
          action="https://formsubmit.co/symphony10.sw@gmail.com"
          method="POST"
          onSubmit={handleSubmit}
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your Name"
              required
              disabled={isSending}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white placeholder-slate-500 outline-none transition disabled:opacity-60"
            />
            <input
              type="email"
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your Email"
              required
              disabled={isSending}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white placeholder-slate-500 outline-none transition disabled:opacity-60"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <textarea
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write your description or message..."
              rows={3}
              required
              disabled={isSending}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white placeholder-slate-500 outline-none transition resize-y min-h-[84px] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isSending}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 text-slate-950 font-bold text-sm transition active:scale-95 shadow-lg shadow-cyan-500/20 whitespace-nowrap"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </>
              )}
            </button>
          </div>

          {status && (
            <div
              role="status"
              className={`p-3 rounded-xl text-xs font-mono flex items-start gap-2 border ${
                status.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                  : status.type === 'activation'
                  ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                  : 'bg-rose-950/60 border-rose-500/50 text-rose-300'
              }`}
            >
              {status.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{status.text}</span>
            </div>
          )}
        </form>
      </div>
    </section>
  );
};
