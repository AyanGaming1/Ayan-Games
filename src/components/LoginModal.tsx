import React, { useState, useEffect, useRef } from 'react';
import { 
  Mail, Lock, Eye, EyeOff, X, LogIn, LogOut, UserPlus, CheckCircle2, 
  ShieldCheck, AlertCircle, RefreshCw, Key, ShieldAlert, Globe, Wifi, ExternalLink, Clock
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { UserProfile } from '../types';
import { sound } from '../services/audio';
import { signInWithGooglePopup, signOutFirebase } from '../lib/firebase';
import {
  GAME_SERVER_REGIONS,
  PreferredRegionId,
  resolveConcreteRegion,
  getRegionMeta,
} from '../lib/servers';
import { fetchJsonWithRateLimitWait } from '../lib/http';

export const PENDING_GMAIL_VERIFY_KEY = 'ayan_pending_gmail_verify';

export interface PendingGmailVerifyState {
  email: string;
  purpose: 'login' | 'signup';
  expiresAt: number;
  emailDelivered: boolean;
}

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  preferredRegion?: PreferredRegionId;
  onChangeRegion?: (region: PreferredRegionId) => void;
  serverLatencyMs?: number | null;
  onPingServer?: () => void;
  initialVerifyMode?: boolean;
  onVerificationStarted?: (pending: PendingGmailVerifyState) => void;
  onMarkedAsKid?: (email: string) => void;
  onSignOut?: () => Promise<void> | void;
  onLoginSuccess: (
    email: string,
    username?: string,
    isVerified?: boolean,
    role?: 'creator' | 'player',
    rankTitle?: string,
    avatar?: string,
    provider?: 'google' | 'github' | 'discord' | 'gmail',
    avatarUrl?: string,
    isKid?: boolean
  ) => void;
}

const GoogleIcon = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

const GitHubIcon = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
  </svg>
);

const DiscordIcon = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor">
    <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);

function formatCountdown24h(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  preferredRegion = 'auto',
  onChangeRegion,
  serverLatencyMs = null,
  onPingServer,
  initialVerifyMode = false,
  onVerificationStarted,
  onMarkedAsKid,
  onSignOut,
  onLoginSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'verify' | 'kid_expired'>('signin');
  const [verifyPurpose, setVerifyPurpose] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(userProfile.email || '');
  const [username, setUsername] = useState(userProfile.name !== 'CyberAce' ? userProfile.name : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [emailDelivered, setEmailDelivered] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [codeTimer, setCodeTimer] = useState(86400); // 24 hours
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | 'discord' | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const savePendingState = (pending: PendingGmailVerifyState) => {
    try {
      localStorage.setItem(PENDING_GMAIL_VERIFY_KEY, JSON.stringify(pending));
    } catch {
      // ignore storage errors
    }
    onVerificationStarted?.(pending);
  };

  const clearPendingState = () => {
    try {
      localStorage.removeItem(PENDING_GMAIL_VERIFY_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const triggerExpiredKidState = (targetEmail: string) => {
    setMode('kid_expired');
    setError(null);
    setSuccessMsg(null);
    setCodeTimer(0);
    if (targetEmail) {
      fetch('/api/auth/mark-kid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      }).catch(() => {});
      onMarkedAsKid?.(targetEmail);
    }
  };

  const cleanupPopupPoll = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    popupRef.current = null;
  };

  // Restore pending 24-hour Gmail verification when opening modal
  useEffect(() => {
    if (!isOpen) return;
    try {
      const raw = localStorage.getItem(PENDING_GMAIL_VERIFY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PendingGmailVerifyState;
        if (parsed?.email && parsed?.expiresAt) {
          if (Date.now() >= parsed.expiresAt) {
            setEmail(parsed.email);
            setVerifyPurpose(parsed.purpose || 'login');
            setExpiresAt(parsed.expiresAt);
            triggerExpiredKidState(parsed.email);
          } else if (initialVerifyMode) {
            setEmail(parsed.email);
            setVerifyPurpose(parsed.purpose || 'login');
            setExpiresAt(parsed.expiresAt);
            setEmailDelivered(Boolean(parsed.emailDelivered));
            setCodeTimer(Math.max(0, Math.floor((parsed.expiresAt - Date.now()) / 1000)));
            setMode('verify');
          }
        }
      }
    } catch {
      // ignore invalid storage
    }
  }, [isOpen, initialVerifyMode]);

  // Live 24-hour countdown timer tied to exact expiresAt timestamp
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (mode === 'verify' && expiresAt) {
      const tick = () => {
        const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
        setCodeTimer(remaining);
        if (remaining <= 0) {
          triggerExpiredKidState(email.trim());
        }
      };
      tick();
      interval = setInterval(tick, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [mode, expiresAt, email]);

  const completeThirdPartySession = async (fallbackProvider?: 'github' | 'discord') => {
    try {
      const parsed = await fetchJsonWithRateLimitWait('/api/auth/oauth/status', { cache: 'no-store' });
      const data = parsed.ok ? parsed.data : null;
      if (!data?.connected || !data.user) {
        return false;
      }
      const u = data.user;
      const emailLower = String(u.email || '').toLowerCase();
      const isCreator =
        emailLower === 'symphony10.sw@gmail.com' ||
        emailLower === 'ayan.vlog.official@gmail.com';
      sound.playWin();
      confetti({
        particleCount: 140,
        spread: 85,
        origin: { y: 0.6 },
        colors: ['#38bdf8', '#a855f7', '#4ade80', '#f59e0b'],
      });
      onLoginSuccess(
        u.email || `${u.username}@${u.provider || fallbackProvider}.oauth`,
        isCreator ? 'Ayan Gamer' : u.username,
        Boolean(u.email),
        isCreator ? 'creator' : 'player',
        isCreator ? 'CREATOR RANK #1' : `${(u.provider || fallbackProvider || 'OAuth').toUpperCase()} Challenger`,
        isCreator ? '👑' : (u.avatarEmoji || '🎮'),
        (u.provider || fallbackProvider || 'github') as 'github' | 'discord',
        u.avatarUrl
      );
      onClose();
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      if (!event.data || typeof event.data !== 'object') return;

      if (event.data.type === 'OAUTH_AUTH_SUCCESS') {
        cleanupPopupPoll();
        setOauthLoading(null);
        await completeThirdPartySession(event.data.provider);
      } else if (event.data.type === 'OAUTH_AUTH_ERROR') {
        cleanupPopupPoll();
        setOauthLoading(null);
        setError(event.data.error || 'OAuth sign-in failed.');
        sound.playBlock();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      cleanupPopupPoll();
    };
  }, []);

  // Re-check verification status automatically when user returns from Gmail tab
  useEffect(() => {
    if (!isOpen || mode !== 'verify' || !email.trim()) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleCheckVerificationStatus(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isOpen, mode, email]);

  if (!isOpen) return null;

  // Real-time client syntax inspection
  const getEmailValidationFeedback = (inputEmail: string) => {
    if (!inputEmail.trim()) return null;
    const clean = inputEmail.trim().toLowerCase();
    
    if (!clean.includes('@')) {
      return { valid: false, message: 'Missing @ symbol. Expected format: user@gmail.com' };
    }

    const [userPart, domainPart] = clean.split('@');
    if (!domainPart) {
      return { valid: false, message: 'Please enter domain (@gmail.com)' };
    }

    if (domainPart !== 'gmail.com' && domainPart !== 'googlemail.com') {
      return { 
        valid: false, 
        message: 'Non-Google domain rejected. Only authentic @gmail.com or @googlemail.com accounts are permitted.' 
      };
    }

    if (userPart.length < 6) {
      return { valid: false, message: `Username too short (${userPart.length}/6 chars min for Google Accounts).` };
    }
    if (userPart.length > 30) {
      return { valid: false, message: 'Google account usernames cannot exceed 30 characters.' };
    }

    if (!/^[a-z0-9.]+$/.test(userPart)) {
      return { valid: false, message: 'Only letters, numbers, and periods are permitted in Gmail addresses.' };
    }

    if (userPart.startsWith('.') || userPart.endsWith('.')) {
      return { valid: false, message: 'A Google username cannot begin or end with a period.' };
    }

    if (userPart.includes('..')) {
      return { valid: false, message: 'Consecutive periods (..) are not allowed in Gmail addresses.' };
    }

    return { valid: true, message: 'Valid Google / Gmail syntax verified ✓' };
  };

  const validationFeedback = getEmailValidationFeedback(email);

  // Real Google OAuth Sign-In via Firebase Auth Popup
  const handleGoogleOAuth = async () => {
    setIsLoading(true);
    setOauthLoading('google');
    setError(null);
    setSuccessMsg(null);
    try {
      const fbUser = await signInWithGooglePopup();
      const userEmail = fbUser.email || '';
      const emailLower = userEmail.toLowerCase();
      const isCreator =
        emailLower === 'symphony10.sw@gmail.com' ||
        emailLower === 'ayan.vlog.official@gmail.com';
      const displayName = isCreator
        ? 'Ayan Gamer'
        : fbUser.displayName || userEmail.split('@')[0] || 'Google Player';

      sound.playWin();
      confetti({
        particleCount: 160,
        spread: 90,
        origin: { y: 0.6 },
        colors: ['#4285F4', '#34A853', '#FBBC05', '#EA4335', '#f59e0b', '#ec4899'],
      });

      onLoginSuccess(
        userEmail,
        displayName,
        Boolean(fbUser.emailVerified),
        isCreator ? 'creator' : 'player',
        isCreator ? 'CREATOR RANK #1' : 'Google Verified',
        isCreator ? '👑' : '🎮',
        'google',
        fbUser.photoURL || undefined
      );
      onClose();
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setError(err?.message || 'Google OAuth failed. Please try again.');
      }
      sound.playBlock();
    } finally {
      setIsLoading(false);
      setOauthLoading(null);
    }
  };

  // Real GitHub / Discord OAuth 2.0 Popup Flow
  const handleThirdPartyOAuth = async (provider: 'github' | 'discord') => {
    setError(null);
    setSuccessMsg(null);
    setOauthLoading(provider);
    try {
      const parsed = await fetchJsonWithRateLimitWait(
        `/api/auth/oauth/${provider}/url`,
        { cache: 'no-store' },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before retrying...');
          },
        }
      );
      const data = parsed.data;
      if (!parsed.ok || !data?.url) {
        setOauthLoading(null);
        setError(parsed.error || `${provider} OAuth is not configured yet.`);
        sound.playBlock();
        return;
      }
      setError(null);

      const popup = window.open(
        data.url,
        `ayan_oauth_${provider}`,
        'width=600,height=720,menubar=no,toolbar=no'
      );
      if (!popup) {
        setOauthLoading(null);
        setError('Popup was blocked. Please allow popups for this site and try again.');
        sound.playBlock();
        return;
      }

      popupRef.current = popup;
      cleanupPopupPoll();
      popupRef.current = popup;
      pollTimerRef.current = window.setInterval(async () => {
        if (!popupRef.current || popupRef.current.closed) {
          cleanupPopupPoll();
          const connected = await completeThirdPartySession(provider);
          setOauthLoading(null);
          if (!connected) {
            setSuccessMsg(null);
          }
        }
      }, 500);
    } catch (err: any) {
      cleanupPopupPoll();
      setOauthLoading(null);
      setError(err?.message || `Failed to start ${provider} sign-in.`);
      sound.playBlock();
    }
  };

  // Check live server verification status (for users who clicked link in Gmail)
  const handleCheckVerificationStatus = async (silent = false) => {
    if (!email.trim()) return;
    if (!silent) {
      setIsCheckingStatus(true);
      setError(null);
    }
    try {
      const parsed = await fetchJsonWithRateLimitWait(
        `/api/auth/verification-status?email=${encodeURIComponent(email.trim())}`,
        { cache: 'no-store' },
        {
          onRateLimitWait: () => {
            if (!silent) setError('Rate exceeded — waiting 5 seconds before checking again...');
          },
        }
      );
      if (!parsed.ok || !parsed.data) {
        if (!silent) setError(parsed.error || 'Could not check verification status right now.');
        return;
      }
      const data = parsed.data;
      if (!silent) setError(null);
      if (data.status === 'expired' || data.isKid) {
        triggerExpiredKidState(email.trim());
        return;
      }
      if (data.status === 'verified') {
        clearPendingState();
        if (!silent) {
          setSuccessMsg('Gmail verified! Enter your code or click "Verify & Sign In" to finish.');
        }
      } else if (!silent) {
        setSuccessMsg('Still waiting for Gmail verification. Check your inbox or enter the 6-digit code below.');
      }
    } catch {
      if (!silent) setError('Could not check verification status right now.');
    } finally {
      if (!silent) setIsCheckingStatus(false);
    }
  };

  // Resend fresh 24-hour Gmail verification email / code
  const handleResendVerification = async () => {
    setIsLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const parsed = await fetchJsonWithRateLimitWait(
        '/api/auth/send-verification-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), purpose: verifyPurpose }),
        },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before resending...');
          },
        }
      );
      const data = parsed.data;
      if (!parsed.ok || !data?.success) {
        throw new Error(parsed.error || data?.error || 'Failed to resend verification');
      }
      setError(null);
      const nextExpiresAt = Number(data.expiresAt) || Date.now() + 24 * 60 * 60 * 1000;
      setExpiresAt(nextExpiresAt);
      setCodeTimer(Math.max(0, Math.floor((nextExpiresAt - Date.now()) / 1000)));
      setEmailDelivered(Boolean(data.emailDelivered));
      setVerificationCode('');
      setMode('verify');
      savePendingState({
        email: data.cleanEmail || email.trim().toLowerCase(),
        purpose: verifyPurpose,
        expiresAt: nextExpiresAt,
        emailDelivered: Boolean(data.emailDelivered),
      });
      sound.playSpecial();
      setSuccessMsg(data.message || 'New 24-hour Gmail verification dispatched!');
    } catch (err: any) {
      setError(err.message || 'Failed to resend Gmail verification.');
      sound.playBlock();
    } finally {
      setIsLoading(false);
    }
  };

  // Continue as Kid when 24-hour verification window expired
  const handleContinueAsKid = () => {
    const cleanEmail = email.trim().toLowerCase();
    clearPendingState();
    onMarkedAsKid?.(cleanEmail);
    sound.playButton();
    onLoginSuccess(
      cleanEmail,
      username.trim() || userProfile.name || 'Kid Player',
      false,
      'player',
      "You're a Kid!",
      '🧒',
      'gmail',
      undefined,
      true
    );
    onClose();
  };

  // Sign In handler — Sends 24-hour Gmail verification BEFORE completing sign-in
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const feedback = getEmailValidationFeedback(email);
    if (!feedback || !feedback.valid) {
      setError(feedback?.message || 'Please enter a valid Gmail address.');
      sound.playBlock();
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      sound.playBlock();
      return;
    }

    setIsLoading(true);
    try {
      const parsed = await fetchJsonWithRateLimitWait(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before retrying sign in...');
          },
        }
      );

      const data = parsed.data;
      if (!parsed.ok || !data?.success) {
        throw new Error(parsed.error || data?.error || 'Authentication error');
      }
      setError(null);

      if (data.expired && data.isKid) {
        triggerExpiredKidState(data.cleanEmail || email.trim().toLowerCase());
        sound.playBlock();
        return;
      }

      if (data.requiresVerification) {
        const nextExpiresAt = Number(data.expiresAt) || Date.now() + 24 * 60 * 60 * 1000;
        const cleanEmail = data.cleanEmail || email.trim().toLowerCase();
        setVerifyPurpose('login');
        setExpiresAt(nextExpiresAt);
        setCodeTimer(Math.max(0, Math.floor((nextExpiresAt - Date.now()) / 1000)));
        setEmailDelivered(Boolean(data.emailDelivered));
        setVerificationCode('');
        setMode('verify');
        savePendingState({
          email: cleanEmail,
          purpose: 'login',
          expiresAt: nextExpiresAt,
          emailDelivered: Boolean(data.emailDelivered),
        });
        sound.playSpecial();
        setSuccessMsg(data.message || `Gmail verification required for ${cleanEmail} before signing in.`);
        return;
      }

      // Fallback if server returned direct user
      sound.playWin();
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#38bdf8', '#4ade80', '#f43f5e'],
      });
      const isCreator = data.user.email.toLowerCase() === 'symphony10.sw@gmail.com' || data.user.email.toLowerCase() === 'ayan.vlog.official@gmail.com' || data.user.username.toLowerCase().includes('ayan');
      clearPendingState();
      onLoginSuccess(
        data.user.email,
        isCreator ? 'Ayan Gamer' : data.user.username,
        !data.user.isKid,
        data.user.role || (isCreator ? 'creator' : 'player'),
        data.user.rankTitle || (isCreator ? 'CREATOR RANK #1' : 'Ranked Challenger'),
        isCreator ? '👑' : (data.user.avatar || '🎮'),
        'gmail',
        undefined,
        Boolean(data.user.isKid)
      );
      onClose();
    } catch (err: any) {
      setError(err.message || 'Login failed.');
      sound.playBlock();
    } finally {
      setIsLoading(false);
    }
  };

  // Sign Up Request: Dispatches 24-hour Gmail verification email / code
  const handleStartSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const feedback = getEmailValidationFeedback(email);
    if (!feedback || !feedback.valid) {
      setError(feedback?.message || 'Please enter an authentic Gmail address (@gmail.com).');
      sound.playBlock();
      return;
    }

    if (password.length < 6) {
      setError('Password must contain at least 6 characters.');
      sound.playBlock();
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      sound.playBlock();
      return;
    }

    setIsLoading(true);
    try {
      const parsed = await fetchJsonWithRateLimitWait(
        '/api/auth/send-verification-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), purpose: 'signup' }),
        },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before retrying...');
          },
        }
      );

      const data = parsed.data;
      if (!parsed.ok || !data?.success) {
        throw new Error(parsed.error || data?.error || 'Failed to dispatch verification code');
      }
      setError(null);

      const nextExpiresAt = Number(data.expiresAt) || Date.now() + 24 * 60 * 60 * 1000;
      const cleanEmail = data.cleanEmail || email.trim().toLowerCase();
      setVerifyPurpose('signup');
      setExpiresAt(nextExpiresAt);
      setCodeTimer(Math.max(0, Math.floor((nextExpiresAt - Date.now()) / 1000)));
      setEmailDelivered(Boolean(data.emailDelivered));
      setVerificationCode('');
      setMode('verify');
      savePendingState({
        email: cleanEmail,
        purpose: 'signup',
        expiresAt: nextExpiresAt,
        emailDelivered: Boolean(data.emailDelivered),
      });
      sound.playSpecial();
      setSuccessMsg(data.message || `Gmail verification dispatched to ${cleanEmail}`);
    } catch (err: any) {
      setError(err.message || 'Failed to request verification code.');
      sound.playBlock();
    } finally {
      setIsLoading(false);
    }
  };

  // Verify Code & Finalize Sign-In or Account Registration
  const handleVerifyAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!verificationCode || verificationCode.trim().length !== 6) {
      setError('Please enter the 6-digit Gmail verification code.');
      sound.playBlock();
      return;
    }

    setIsLoading(true);
    try {
      // 1. Verify code against 24-hour window
      const parsedVerify = await fetchJsonWithRateLimitWait(
        '/api/auth/verify-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), code: verificationCode.trim() }),
        },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before retrying verification...');
          },
        }
      );

      const verifyData = parsedVerify.data;
      if (!parsedVerify.ok || !verifyData?.success) {
        if (verifyData?.expired || verifyData?.isKid) {
          triggerExpiredKidState(email.trim().toLowerCase());
          sound.playBlock();
          return;
        }
        throw new Error(parsedVerify.error || verifyData?.error || 'Invalid verification code');
      }
      setError(null);

      // 2a. Complete Sign-In flow
      if (verifyPurpose === 'login' && verifyData.user) {
        clearPendingState();
        sound.playWin();
        confetti({
          particleCount: 150,
          spread: 90,
          origin: { y: 0.6 },
          colors: ['#4285F4', '#34A853', '#FBBC05', '#EA4335'],
        });
        const u = verifyData.user;
        const isCreator =
          u.email.toLowerCase() === 'symphony10.sw@gmail.com' ||
          u.email.toLowerCase() === 'ayan.vlog.official@gmail.com' ||
          (u.username && u.username.toLowerCase().includes('ayan'));
        onLoginSuccess(
          u.email,
          isCreator ? 'Ayan Gamer' : u.username,
          true,
          u.role || (isCreator ? 'creator' : 'player'),
          u.rankTitle || (isCreator ? 'CREATOR RANK #1' : 'Ranked Challenger'),
          isCreator ? '👑' : (u.avatar || '🎮'),
          'gmail',
          undefined,
          false
        );
        onClose();
        return;
      }

      // 2b. Complete Sign-Up flow
      const parsedReg = await fetchJsonWithRateLimitWait(
        '/api/auth/register',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            username: username.trim() || undefined,
            avatar: userProfile.avatar || '🎮',
          }),
        },
        {
          onRateLimitWait: () => {
            setError('Rate exceeded — waiting 5 seconds before completing signup...');
          },
        }
      );

      const regData = parsedReg.data;
      if (!parsedReg.ok || !regData?.success) {
        if (regData?.expired || regData?.isKid) {
          triggerExpiredKidState(email.trim().toLowerCase());
          sound.playBlock();
          return;
        }
        throw new Error(parsedReg.error || regData?.error || 'Failed to register account');
      }
      setError(null);

      clearPendingState();
      sound.playWin();
      confetti({
        particleCount: 150,
        spread: 90,
        origin: { y: 0.6 },
        colors: ['#4285F4', '#34A853', '#FBBC05', '#EA4335'],
      });

      const isCreator = regData.user.email.toLowerCase() === 'symphony10.sw@gmail.com' || regData.user.email.toLowerCase() === 'ayan.vlog.official@gmail.com' || (regData.user.username && regData.user.username.toLowerCase().includes('ayan'));

      onLoginSuccess(
        regData.user.email,
        isCreator ? 'Ayan Gamer' : regData.user.username,
        true,
        isCreator ? 'creator' : 'player',
        isCreator ? 'CREATOR RANK #1' : 'Ranked Challenger',
        isCreator ? '👑' : (regData.user.avatar || '🎮'),
        'gmail',
        undefined,
        false
      );
      onClose();
    } catch (err: any) {
      setError(err.message || 'Verification failed.');
      sound.playBlock();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in select-none overflow-y-auto">
      <div className="w-full max-w-md bg-slate-900 border-2 border-cyan-500/60 rounded-3xl p-5 sm:p-6 shadow-2xl shadow-cyan-500/20 space-y-4 my-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-fuchsia-600 p-[2px] shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                {mode === 'verify' ? (
                  <Key className="w-5 h-5 text-amber-400" />
                ) : mode === 'signup' ? (
                  <UserPlus className="w-5 h-5 text-pink-400" />
                ) : (
                  <LogIn className="w-5 h-5 text-cyan-400" />
                )}
              </div>
            </div>
            <div>
              <h3 className="font-arcade text-sm sm:text-base text-white flex items-center gap-2">
                {mode === 'kid_expired'
                  ? 'VERIFICATION EXPIRED'
                  : mode === 'verify'
                  ? 'GMAIL VERIFICATION'
                  : mode === 'signup'
                  ? 'CREATE ACCOUNT'
                  : 'SIGN IN & SERVERS'}
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                {mode === 'kid_expired'
                  ? '24-hour sign-in link expired'
                  : mode === 'verify'
                  ? 'Click Sign In in Gmail within 24 hours'
                  : 'OAuth Providers • Worldwide Matchmaking'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Game Server & Region Selector */}
        <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-cyan-300 font-bold">
              <Globe className="w-3.5 h-3.5" />
              Game Server Region
            </span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                <Wifi className="w-3 h-3" />
                {serverLatencyMs !== null ? `${serverLatencyMs} ms` : 'Online'}
              </span>
              {onPingServer && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playButton();
                    onPingServer();
                  }}
                  title="Test live latency"
                  className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => {
                sound.playButton();
                onChangeRegion?.('auto');
              }}
              className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold border transition ${
                preferredRegion === 'auto'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              🌐 Auto
            </button>
            {GAME_SERVER_REGIONS.map(srv => (
              <button
                key={srv.id}
                type="button"
                onClick={() => {
                  sound.playButton();
                  onChangeRegion?.(srv.id);
                }}
                title={`${srv.label} (${srv.city})`}
                className={`px-1.5 py-1.5 rounded-lg text-[10px] font-mono font-bold border transition truncate ${
                  preferredRegion === srv.id
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {srv.flag} {srv.label.split(' ')[0]}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-slate-500 font-mono">
            Active host tag: <span className="text-slate-300">{getRegionMeta(resolveConcreteRegion(preferredRegion)).flag} {getRegionMeta(resolveConcreteRegion(preferredRegion)).label} ({getRegionMeta(resolveConcreteRegion(preferredRegion)).city})</span> • Rooms sync globally via Cloud Discovery.
          </p>
        </div>

        {/* Currently Signed-In Account + Sign Out Button */}
        {userProfile.isLoggedIn && (
          <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
            userProfile.isKid
              ? 'bg-pink-950/40 border-pink-500/50'
              : 'bg-emerald-950/35 border-emerald-500/40'
          }`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl shrink-0">{userProfile.avatar || '🎮'}</span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {userProfile.name}
                  {userProfile.isKid ? ' • Kid Account' : userProfile.isCreator ? ' • Creator #1' : ''}
                </div>
                <div className={`text-[10px] font-mono truncate ${userProfile.isKid ? 'text-pink-300' : 'text-emerald-300'}`}>
                  {userProfile.email || 'Signed in'}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={isSigningOut}
              onClick={async () => {
                setIsSigningOut(true);
                setError(null);
                setSuccessMsg(null);
                sound.playButton();
                try {
                  clearPendingState();
                  if (onSignOut) {
                    await onSignOut();
                  } else {
                    await Promise.allSettled([
                      signOutFirebase(),
                      fetch('/api/auth/oauth/logout', { method: 'POST' }),
                    ]);
                  }
                  setPassword('');
                  setConfirmPassword('');
                  setVerificationCode('');
                  setExpiresAt(null);
                  setMode('signin');
                  onClose();
                } finally {
                  setIsSigningOut(false);
                }
              }}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-bold text-[11px] uppercase tracking-wider shadow-md shadow-rose-900/40 transition active:scale-95"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          </div>
        )}

        {/* Real Account Notice */}
        <div className="p-2.5 rounded-2xl bg-cyan-950/40 border border-cyan-500/30 flex items-start gap-2 text-[11px] text-cyan-200">
          <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <p className="leading-snug">
            Sign in with <strong>Google</strong>, <strong>GitHub</strong>, <strong>Discord</strong>, or verified <strong>@gmail.com</strong> to publish rooms worldwide and unlock bonus games.
          </p>
        </div>

        {/* OAuth Providers Section */}
        {mode !== 'verify' && mode !== 'kid_expired' && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={isLoading || oauthLoading !== null}
              onClick={handleGoogleOAuth}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 font-bold text-xs flex items-center justify-center gap-2.5 shadow-md hover:shadow-lg transition-all active:scale-95"
            >
              <GoogleIcon />
              <span>{oauthLoading === 'google' ? 'Connecting to Google...' : 'Continue with Google OAuth'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isLoading || oauthLoading !== null}
                onClick={() => handleThirdPartyOAuth('github')}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-white font-semibold text-xs flex items-center justify-center gap-2 transition active:scale-95"
              >
                <GitHubIcon />
                <span>{oauthLoading === 'github' ? 'Opening...' : 'GitHub'}</span>
              </button>

              <button
                type="button"
                disabled={isLoading || oauthLoading !== null}
                onClick={() => handleThirdPartyOAuth('discord')}
                className="py-2.5 px-3 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 transition active:scale-95"
              >
                <DiscordIcon />
                <span>{oauthLoading === 'discord' ? 'Opening...' : 'Discord'}</span>
              </button>
            </div>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-800"></div>
              <span className="flex-shrink mx-3 text-[10px] font-mono uppercase text-slate-500">or sign in with Gmail password</span>
              <div className="flex-grow border-t border-slate-800"></div>
            </div>
          </div>
        )}

        {/* Error / Alert Notice */}
        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/60 text-rose-300 text-xs font-mono flex items-start gap-2 animate-in fade-in">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Success Notice */}
        {successMsg && !error && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/60 text-emerald-300 text-xs font-mono flex items-start gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* STEP 1: SIGN IN MODE */}
        {mode === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-3.5">
            {/* Email Field */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Authentic Gmail Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  placeholder="yourname@gmail.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
                />
              </div>

              {/* Dynamic validation feedback */}
              {validationFeedback && (
                <div className={`text-[11px] font-mono px-1 flex items-center gap-1.5 ${validationFeedback.valid ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {validationFeedback.valid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                  <span>{validationFeedback.message}</span>
                </div>
              )}
            </div>

            {/* Password Field */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/30 transition active:scale-95"
              >
                {isLoading ? (
                  <span>Authenticating...</span>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Sign In with Real Gmail</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: SIGN UP MODE (Requires verification code) */}
        {mode === 'signup' && (
          <form onSubmit={handleStartSignUp} className="space-y-3.5">
            {/* Email Field */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Personal Gmail Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  placeholder="yourname@gmail.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
                />
              </div>

              {/* Dynamic validation feedback */}
              {validationFeedback && (
                <div className={`text-[11px] font-mono px-1 flex items-center gap-1.5 ${validationFeedback.valid ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {validationFeedback.valid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                  <span>{validationFeedback.message}</span>
                </div>
              )}
            </div>

            {/* Gamer Tag */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Gamer Tag / Username (Optional)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. CyberAce, NeoNinja"
                maxLength={16}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
              />
            </div>

            {/* Password */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Create Password (Min 6 chars)
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div className="space-y-1">
              <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white font-medium outline-none transition"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-pink-500/30 transition active:scale-95"
              >
                {isLoading ? (
                  <span>Checking Google servers...</span>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Send Google Verification Code →</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: 24-HOUR GMAIL VERIFICATION BEFORE SIGN-IN */}
        {mode === 'verify' && (
          <form onSubmit={handleVerifyAndRegister} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/40 text-amber-200 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-arcade text-amber-300 text-xs">
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>VERIFY GMAIL FIRST</span>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-amber-500/50 text-amber-300 font-mono text-[10px] font-bold">
                  <Clock className="w-3 h-3" />
                  {formatCountdown24h(codeTimer)}
                </span>
              </div>

              <p className="text-slate-200 leading-relaxed">
                We sent a <strong>6-digit verification code</strong> and a <strong>Sign In</strong> button to <strong className="text-white">{email}</strong> on Gmail. Check your inbox (and spam folder) within <strong>24 hours</strong>, or it will say <strong>Verification Expired</strong>.
              </p>

              <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-[11px] font-mono">
                {emailDelivered
                  ? 'Email sent straight to your Gmail inbox. No codes are shown on this website.'
                  : 'Open your Gmail inbox to get your verification code or click the Sign In button.'}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  href="https://mail.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 font-bold text-[11px] transition"
                >
                  <Mail className="w-3.5 h-3.5 text-rose-500" />
                  <span>Open Gmail</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  disabled={isCheckingStatus}
                  onClick={() => handleCheckVerificationStatus(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono text-[11px] transition"
                >
                  <RefreshCw className={`w-3 h-3 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                  <span>Check Status</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleResendVerification}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-300 font-mono text-[11px] transition"
                >
                  <span>Resend</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-mono uppercase text-slate-300 font-semibold">
                  Enter 6-Digit Gmail Code
                </label>
                <span className="text-[10px] font-mono text-slate-400">
                  24h left: <strong className="text-amber-400">{formatCountdown24h(codeTimer)}</strong>
                </span>
              </div>

              <input
                type="text"
                required
                maxLength={6}
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full text-center tracking-[0.5em] text-2xl font-mono py-3 rounded-xl bg-slate-950 border-2 border-amber-500/60 focus:border-amber-400 text-amber-300 font-bold outline-none transition"
              />
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="submit"
                disabled={isLoading || verificationCode.length !== 6}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-400 hover:from-amber-300 text-slate-950 disabled:opacity-50 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/30 transition active:scale-95"
              >
                {isLoading ? (
                  <span>Verifying Gmail...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{verifyPurpose === 'login' ? 'Sign In' : 'Verify & Unlock Games'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playButton();
                  setMode(verifyPurpose === 'login' ? 'signin' : 'signup');
                }}
                className="text-xs text-slate-400 hover:text-white font-mono text-center py-1 transition"
              >
                ← Back to edit email address
              </button>
            </div>
          </form>
        )}

        {/* STEP 4: VERIFICATION EXPIRED AFTER 24 HOURS */}
        {mode === 'kid_expired' && (
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-rose-950/70 via-slate-950 to-amber-950/40 border-2 border-rose-500/60 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 mx-auto flex items-center justify-center">
                <Clock className="w-6 h-6 text-rose-400" />
              </div>
              <h4 className="font-arcade text-lg text-rose-300">VERIFICATION EXPIRED</h4>
              <p className="text-xs text-slate-200 leading-relaxed">
                Your Gmail sign-in verification for <strong className="text-white">{email}</strong> was not completed within <strong>24 hours</strong>, so the link has expired.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={handleResendVerification}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs uppercase tracking-wider transition active:scale-95"
              >
                {isLoading ? 'Sending...' : 'Send New Sign In Verification'}
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.playButton();
                  setMode('signin');
                }}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono text-xs font-bold transition"
              >
                Back to Sign In
              </button>
            </div>
          </div>
        )}

        {/* Footer Toggle */}
        {mode !== 'verify' && mode !== 'kid_expired' && (
          <div className="pt-2 border-t border-slate-800 text-center">
            <button
              type="button"
              onClick={() => {
                sound.playButton();
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError(null);
                setSuccessMsg(null);
              }}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-mono transition"
            >
              {mode === 'signin' 
                ? "Don't have an account yet? Register Real Gmail" 
                : 'Already registered? Sign In here'}
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
