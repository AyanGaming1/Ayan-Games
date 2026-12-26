import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  Download, Smartphone, ShieldCheck, Copy, Check, 
  ExternalLink, Play, Layers, X, Terminal, FileCode, QrCode, AlertCircle, RefreshCw
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { sound } from '../services/audio';

interface AndroidInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AndroidInstallModal: React.FC<AndroidInstallModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<'apk' | 'webapk' | 'playstore'>('apk');
  const [qrTarget, setQrTarget] = useState<'apk' | 'app'>('apk');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  // Compute public phone-friendly URL
  const getPublicBaseUrl = () => {
    if (typeof window === 'undefined') return 'https://arcadeverse.online';
    let origin = window.location.origin;
    // In AI Studio preview, convert dev URL to pre (shared preview) URL so phone cameras can access it
    if (origin.includes('ais-dev-')) {
      origin = origin.replace('ais-dev-', 'ais-pre-');
    }
    return origin;
  };

  const publicOrigin = getPublicBaseUrl();
  const directApkUrl = `${publicOrigin}/arcadeverse-v10.2.3.apk`;
  const appWebUrl = publicOrigin;
  const targetUrl = qrTarget === 'apk' ? directApkUrl : appWebUrl;

  // Generate 100% offline, local QR code using the 'qrcode' library
  useEffect(() => {
    if (!isOpen) return;

    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('Failed to generate local QR code:', err);
      });
  }, [isOpen, targetUrl]);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSnippet(id);
    sound.playButton();
    setTimeout(() => setCopiedSnippet(null), 2000);
  };

  const handleDirectInstall = async () => {
    sound.playButton();
    if (isInstallable) {
      await install();
    }
  };

  const twaManifestData = {
    packageId: "com.arcadeverse.online",
    host: typeof window !== 'undefined' ? window.location.host : "arcadeverse.online",
    name: "Ayan Games",
    launcherName: "Ayan Games",
    themeColor: "#090A10",
    navigationColor: "#090A10",
    backgroundColor: "#07080F",
    startUrl: "/",
    iconUrl: "/pwa-512x512.png",
    maskableIconUrl: "/pwa-maskable-512x512.png",
    appVersionName: "10.2.3",
    appVersionCode: 100203,
    generatorApp: "bubblewrap-cli",
    webManifestUrl: `${publicOrigin}/manifest.webmanifest`,
    fallbackType: "customtabs",
    enableNotifications: true
  };

  const downloadTwaManifest = () => {
    sound.playWin();
    const blob = new Blob([JSON.stringify(twaManifestData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'twa-manifest.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
      <div className="w-full max-w-2xl bg-slate-900 border border-emerald-500/50 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 p-[2px] shadow-lg shadow-emerald-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Smartphone className="w-5 h-5 text-emerald-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-arcade text-sm sm:text-base text-white">
                  DOWNLOAD ANDROID APP
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-pink-950 text-pink-300 border border-pink-500/40">
                  v.10.2.3
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Official APK File • Local QR Scanner • Play Store Ready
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

        {/* Tab Navigation */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
          <button
            onClick={() => { sound.playButton(); setActiveTab('apk'); }}
            className={`py-2 px-2 rounded-lg text-xs font-bold font-mono uppercase tracking-wider flex items-center justify-center gap-1.5 transition ${
              activeTab === 'apk'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download APK</span>
          </button>
          <button
            onClick={() => { sound.playButton(); setActiveTab('webapk'); }}
            className={`py-2 px-2 rounded-lg text-xs font-bold font-mono uppercase tracking-wider flex items-center justify-center gap-1.5 transition ${
              activeTab === 'webapk'
                ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>1-Tap Install</span>
          </button>
          <button
            onClick={() => { sound.playButton(); setActiveTab('playstore'); }}
            className={`py-2 px-2 rounded-lg text-xs font-bold font-mono uppercase tracking-wider flex items-center justify-center gap-1.5 transition ${
              activeTab === 'playstore'
                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Play Store</span>
          </button>
        </div>

        {/* TAB 1: Direct APK Download & QR Scanner */}
        {activeTab === 'apk' && (
          <div className="space-y-4">
            
            {/* Primary Download Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950 border-2 border-emerald-500/50 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 text-center sm:text-left">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-950 border border-emerald-500/50 flex items-center justify-center text-3xl select-none shrink-0 shadow-lg shadow-emerald-500/20">
                    🤖
                  </div>
                  <div>
                    <h4 className="font-arcade text-sm text-white flex items-center gap-2 justify-center sm:justify-start">
                      arcadeverse-v10.2.3.apk
                    </h4>
                    <p className="text-xs text-slate-300 font-mono mt-0.5">
                      Android Package File • Size: ~135 KB • v10.2.3
                    </p>
                    <span className="inline-block mt-1 text-[10px] text-emerald-400 font-mono bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/30">
                      ✓ Ready for Android 8.0 through Android 15+
                    </span>
                  </div>
                </div>

                {/* Direct APK Link Button */}
                <a
                  href="/arcadeverse-v10.2.3.apk"
                  download="arcadeverse-v10.2.3.apk"
                  onClick={() => sound.playWin()}
                  className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/30 transition active:scale-95 shrink-0"
                >
                  <Download className="w-4 h-4 fill-current" />
                  <span>Download APK Now</span>
                </a>
              </div>

              {/* Direct Link Share & Copy */}
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs font-mono">
                <span className="text-slate-400 truncate max-w-[280px] sm:max-w-md">
                  APK Link: <code className="text-emerald-300">{directApkUrl}</code>
                </span>
                <button
                  onClick={() => handleCopy(directApkUrl, 'url')}
                  className="text-cyan-400 hover:text-white flex items-center gap-1 transition shrink-0 ml-2"
                >
                  {copiedSnippet === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSnippet === 'url' ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
            </div>

            {/* Guaranteed Working Local QR Code Scanner Box */}
            <div className="p-5 rounded-2xl bg-slate-950 border border-cyan-500/30 shadow-lg space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-5">
                
                {/* QR Code Container with High-Contrast White Background */}
                <div className="relative p-2.5 bg-white rounded-2xl shadow-xl shrink-0 flex items-center justify-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Scan QR Code with Phone"
                      className="w-36 h-36 sm:w-40 sm:h-40 block"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ) : (
                    <div className="w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center text-slate-900 font-mono text-xs">
                      Generating QR...
                    </div>
                  )}
                </div>

                {/* QR Options & Explanation */}
                <div className="flex-1 space-y-2.5 text-center sm:text-left">
                  <div className="flex items-center gap-2 justify-center sm:justify-start">
                    <QrCode className="w-4 h-4 text-emerald-400" />
                    <h5 className="font-arcade text-xs text-white">SCAN WITH PHONE CAMERA</h5>
                  </div>
                  
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Open your phone's camera, point it at this QR code, and tap the notification link to download or open on your device!
                  </p>

                  {/* QR Toggle buttons */}
                  <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start pt-1">
                    <span className="text-[11px] font-mono text-slate-400">QR Target:</span>
                    <button
                      onClick={() => { sound.playButton(); setQrTarget('apk'); }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition ${
                        qrTarget === 'apk'
                          ? 'bg-emerald-500 text-slate-950 font-bold shadow-md'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      Direct APK Download (.apk)
                    </button>
                    <button
                      onClick={() => { sound.playButton(); setQrTarget('app'); }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition ${
                        qrTarget === 'app'
                          ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      Web App Page
                    </button>
                  </div>

                  <div className="text-[11px] font-mono text-slate-400 truncate max-w-sm">
                    Target: <span className="text-emerald-400">{targetUrl}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Installation Instructions */}
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
              <h5 className="font-bold text-xs text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                How to install the APK on your Android phone:
              </h5>
              <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside font-sans leading-relaxed">
                <li>Tap <strong>Download APK Now</strong> or scan the QR code with your phone.</li>
                <li>When the download completes, tap the notification or open your phone's <strong>Files / Downloads</strong> folder.</li>
                <li>Tap <strong className="text-white">arcadeverse-v10.2.3.apk</strong>.</li>
                <li>If prompted with <em>"For your security, your phone is not allowed to install unknown apps"</em>, tap <strong>Settings</strong> and switch on <strong>"Allow from this source"</strong>.</li>
                <li>Tap <strong>Install</strong> — Ayan Games will be added to your phone's home screen and app list!</li>
              </ol>
            </div>

          </div>
        )}

        {/* TAB 2: Native Android WebAPK (1-Tap Install without warning) */}
        {activeTab === 'webapk' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-cyan-950/20 border border-cyan-500/30 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 space-y-1">
                <p className="font-bold text-cyan-300">
                  Google Official WebAPK (No "Unknown Sources" Warning)
                </p>
                <p>
                  Android Chrome and Samsung Internet automatically build and sign a native Android application package on Google's servers without triggering "Unknown Sources" warnings.
                </p>
              </div>
            </div>

            {isInstalled ? (
              <div className="p-6 rounded-2xl bg-slate-950 border border-emerald-500/40 text-center space-y-2">
                <span className="text-4xl">✅</span>
                <h4 className="font-bold text-white text-base">App Already Installed</h4>
                <p className="text-xs text-slate-400">
                  You are running Ayan Games as an installed Android standalone app.
                </p>
              </div>
            ) : isInstallable ? (
              <button
                onClick={handleDirectInstall}
                className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl shadow-cyan-500/25 transition active:scale-95"
              >
                <Smartphone className="w-5 h-5" />
                Tap to Install WebAPK on Android
              </button>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <h4 className="font-bold text-white text-xs uppercase tracking-wider">
                  How to trigger 1-Tap Install on Mobile:
                </h4>
                <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed font-sans">
                  <li>Open this link in Chrome or Samsung Internet on your Android device.</li>
                  <li>Tap the <strong>three dots menu (⋮)</strong> at top right.</li>
                  <li>Tap <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.</li>
                  <li>Android will automatically register and install the native WebAPK launcher!</li>
                </ol>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Google Play Store TWA Packaging (Bubblewrap) */}
        {activeTab === 'playstore' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-300 space-y-2">
              <p>
                To upload to the <strong>Google Play Console</strong> as a signed Android App Bundle (.aab/.apk), Google uses <strong>Trusted Web Activities (TWA)</strong>.
              </p>
            </div>

            {/* Config Specs */}
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 font-mono text-xs space-y-1.5">
              <div className="flex justify-between text-slate-400">
                <span>Package ID:</span>
                <strong className="text-cyan-400">com.arcadeverse.online</strong>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Version Name:</span>
                <strong className="text-pink-400">10.2.3</strong>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Version Code:</span>
                <strong className="text-emerald-400">100203</strong>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Asset Links:</span>
                <strong className="text-amber-400">/.well-known/assetlinks.json</strong>
              </div>
            </div>

            {/* Command snippet */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  Google Play Build Command (Bubblewrap CLI)
                </span>
                <button
                  onClick={() => handleCopy(`npx @bubblewrap/cli init --manifest=${publicOrigin}/manifest.webmanifest\nnpx @bubblewrap/cli build`, 'cmd')}
                  className="text-cyan-400 hover:text-white flex items-center gap-1 transition"
                >
                  {copiedSnippet === 'cmd' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSnippet === 'cmd' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto">
{`# 1. Generate Play Store Project from Manifest
npx @bubblewrap/cli init --manifest=${publicOrigin}/manifest.webmanifest

# 2. Build Google Play Store Bundle (.aab / .apk)
npx @bubblewrap/cli build`}
              </pre>
            </div>

            {/* Download TWA Manifest button */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={downloadTwaManifest}
                className="flex-1 py-3 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 transition active:scale-95"
              >
                <FileCode className="w-4 h-4" />
                Download twa-manifest.json
              </button>
              <button
                onClick={onClose}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition"
              >
                Done
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
