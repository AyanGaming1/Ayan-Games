import React, { useState, useRef, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  Wand2, Play, Sliders, Palette, Zap, Sparkles, 
  RotateCcw, Download, Copy, Check, Save, Target, Shield, Heart 
} from 'lucide-react';
import { sound } from '../../services/audio';

interface CustomGameConfig {
  title: string;
  genre: 'fighter' | 'collector' | 'survival';
  playerSpeed: number;
  jumpPower: number;
  playerColor: string;
  weapon: 'plasma' | 'laser' | 'fireball';
  gravity: number;
  arenaTheme: 'neon' | 'matrix' | 'synthwave';
  hasHazards: boolean;
}

const DEFAULT_CONFIG: CustomGameConfig = {
  title: 'My Neon Battle Quest',
  genre: 'fighter',
  playerSpeed: 6,
  jumpPower: 12,
  playerColor: '#06b6d4',
  weapon: 'plasma',
  gravity: 0.6,
  arenaTheme: 'neon',
  hasHazards: true,
};

export interface GameMakerStudioProps {
  userProfile?: any;
  onBack?: () => void;
}

export const GameMakerStudio: React.FC<GameMakerStudioProps> = ({ userProfile, onBack }) => {
  const [config, setConfig] = useState<CustomGameConfig>(DEFAULT_CONFIG);
  const [isPlaying, setIsPlaying] = useState(true);
  const [score, setScore] = useState(0);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Playable sandbox state
  const sandboxRef = useRef({
    px: 80,
    py: 260,
    vx: 0,
    vy: 0,
    hp: 100,
    isGrounded: true,
    projectiles: [] as Array<{ x: number; y: number; vx: number }>,
    enemies: [] as Array<{ x: number; y: number; hp: number; vx: number }>,
    coins: [] as Array<{ x: number; y: number; collected: boolean }>,
    keys: { left: false, right: false, up: false, attack: false },
    running: true,
  });

  // Start playable sandbox
  const handleStartPlay = () => {
    sound.playFightSound();
    setIsPlaying(true);
    setScore(0);

    const s = sandboxRef.current;
    s.px = 80;
    s.py = 260;
    s.vx = 0;
    s.vy = 0;
    s.hp = 100;
    s.projectiles = [];
    s.running = true;

    // Spawn enemies or coins based on genre
    s.enemies = [
      { x: 340, y: 260, hp: 40, vx: -1.5 },
      { x: 500, y: 260, hp: 40, vx: -2 },
      { x: 620, y: 260, hp: 50, vx: -1.2 },
    ];
    s.coins = [
      { x: 220, y: 220, collected: false },
      { x: 380, y: 180, collected: false },
      { x: 480, y: 220, collected: false },
    ];
  };

  // Launch on initial mount so canvas is immediately active and animated
  useEffect(() => {
    handleStartPlay();
  }, []);

  // Keyboard controls listener for sandbox
  useEffect(() => {
    if (!isPlaying) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      const s = sandboxRef.current;
      if (k === 'a' || k === 'arrowleft') s.keys.left = true;
      if (k === 'd' || k === 'arrowright') s.keys.right = true;
      if (k === 'w' || k === 'arrowup' || k === ' ') s.keys.up = true;
      if (k === 'f' || k === 'j') {
        s.keys.attack = true;
        // Fire weapon
        sound.playSpecial();
        s.projectiles.push({
          x: s.px + 28,
          y: s.py + 16,
          vx: 10,
        });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const s = sandboxRef.current;
      if (k === 'a' || k === 'arrowleft') s.keys.left = false;
      if (k === 'd' || k === 'arrowright') s.keys.right = false;
      if (k === 'w' || k === 'arrowup' || k === ' ') s.keys.up = false;
      if (k === 'f' || k === 'j') s.keys.attack = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isPlaying]);

  // 60 FPS Sandbox Loop
  useEffect(() => {
    if (!isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;

    const loop = () => {
      animId = requestAnimationFrame(loop);
      const s = sandboxRef.current;

      if (s.running) {
        // Update player physics
        if (s.keys.left) s.vx = -config.playerSpeed;
        else if (s.keys.right) s.vx = config.playerSpeed;
        else s.vx *= 0.75;

      if (s.keys.up && s.isGrounded) {
        s.vy = -config.jumpPower;
        s.isGrounded = false;
        sound.playKick();
      }

      s.vy += config.gravity;
      s.px += s.vx;
      s.py += s.vy;

      // Ground limit
      if (s.py >= 260) {
        s.py = 260;
        s.vy = 0;
        s.isGrounded = true;
      }
      if (s.px < 20) s.px = 20;
      if (s.px > 740) s.px = 740;

      // Update projectiles
      for (let i = s.projectiles.length - 1; i >= 0; i--) {
        const p = s.projectiles[i];
        p.x += p.vx;

        // Check enemy hit
        for (let j = s.enemies.length - 1; j >= 0; j--) {
          const en = s.enemies[j];
          if (p.x > en.x && p.x < en.x + 36 && p.y > en.y && p.y < en.y + 40) {
            en.hp -= 20;
            sound.playPunch();
            s.projectiles.splice(i, 1);

            if (en.hp <= 0) {
              s.enemies.splice(j, 1);
              setScore(sc => sc + 150);
              sound.playWin();
            }
            break;
          }
        }

        if (p.x > 800) s.projectiles.splice(i, 1);
      }

      // Update enemies
      s.enemies.forEach(en => {
        en.x += en.vx;
        if (en.x < 140 || en.x > 720) en.vx *= -1;

        // Check collision with player
        if (Math.abs(en.x - s.px) < 28 && Math.abs(en.y - s.py) < 30) {
          s.hp = Math.max(0, s.hp - 0.5);
          if (s.hp <= 0) {
            s.running = false;
            sound.playBlock();
          }
        }
      });

      // Update coins
      s.coins.forEach(c => {
        if (!c.collected && Math.abs(c.x - s.px) < 25 && Math.abs(c.y - s.py) < 30) {
          c.collected = true;
          setScore(sc => sc + 50);
          sound.playMove();
        }
      });

      // Check all enemies defeated
      if (s.enemies.length === 0 && s.running) {
        s.running = false;
        sound.playWin();
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      }
    }

      // Render Stage
      // Background Theme
      if (config.arenaTheme === 'matrix') {
        ctx.fillStyle = '#02120a';
      } else if (config.arenaTheme === 'synthwave') {
        ctx.fillStyle = '#1e052d';
      } else {
        ctx.fillStyle = '#060914';
      }
      ctx.fillRect(0, 0, 780, 360);

      // Floor
      ctx.fillStyle = config.arenaTheme === 'matrix' ? '#052e16' : '#0f172a';
      ctx.fillRect(0, 300, 780, 60);

      // Floor grid line
      ctx.strokeStyle = config.playerColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 300);
      ctx.lineTo(780, 300);
      ctx.stroke();

      // Draw Coins / Crystals
      s.coins.forEach(c => {
        if (!c.collected) {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Draw Projectiles
      ctx.fillStyle = config.playerColor;
      s.projectiles.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
      });

      // Draw Enemies
      s.enemies.forEach(en => {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(en.x, en.y, 32, 40);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(en.x + 6, en.y + 10, 6, 6);
        ctx.fillRect(en.x + 20, en.y + 10, 6, 6);
      });

      // Draw Player
      ctx.fillStyle = config.playerColor;
      ctx.fillRect(s.px, s.py, 30, 40);
      // Player visor
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(s.px + 14, s.py + 8, 12, 6);

      // Draw HUD inside canvas
      ctx.fillStyle = '#ffffff';
      ctx.font = '12px monospace';
      ctx.fillText(`HEALTH: ${Math.round(s.hp)}%`, 20, 30);
      ctx.fillText(`SCORE: ${score} PTS`, 660, 30);
      ctx.fillText(`ENEMIES LEFT: ${s.enemies.length}`, 20, 50);

      if (!s.running) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.fillRect(0, 0, 780, 360);
        ctx.fillStyle = '#facc15';
        ctx.font = '16px monospace';
        ctx.textAlign = 'center';
        if (s.enemies.length === 0) {
          ctx.fillText('MISSION COMPLETE! YOU WIN!', 390, 170);
        } else {
          ctx.fillText('GAME OVER - TRY AGAIN!', 390, 170);
        }
        ctx.textAlign = 'left';
      }
    };

    loop();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [isPlaying, config, score]);

  const handleExportConfig = () => {
    navigator.clipboard.writeText(JSON.stringify(config, null, 2));
    setCopied(true);
    sound.playMove();
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 animate-in fade-in pb-12">
      {/* Header */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 border border-purple-500/40 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-500/50 flex items-center justify-center text-purple-400 shrink-0">
            <Wand2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-arcade text-base sm:text-lg text-white">ARCADEMAKER STUDIO</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/40">
                CREATOR LAB
              </span>
            </div>
            <p className="text-xs text-slate-300 font-sans">
              Build, customize, and test your own playable mini-games with custom physics and weapons!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={() => { sound.playButton(); onBack(); }}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition active:scale-95"
            >
              ← Back to Lobby
            </button>
          )}
          <button
            onClick={handleExportConfig}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1.5 transition"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied Config!' : 'Export Config'}
          </button>
          <button
            onClick={handleStartPlay}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-400 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-purple-500/25 transition active:scale-95"
          >
            <Play className="w-4 h-4 fill-current" />
            Play My Game
          </button>
        </div>
      </div>

      {/* Main Studio Workstation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Game Configuration Panel */}
        <div className="lg:col-span-2 p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-5">
          <h3 className="font-arcade text-xs text-white uppercase tracking-wider flex items-center gap-2 border-b border-slate-800 pb-3">
            <Sliders className="w-4 h-4 text-purple-400" />
            Game Rules & Player Mechanics
          </h3>

          <div className="space-y-4 text-xs font-mono">
            {/* Title */}
            <div>
              <label className="block text-slate-400 mb-1">Game Title</label>
              <input
                type="text"
                value={config.title}
                onChange={(e) => setConfig({ ...config, title: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-purple-400 text-white outline-none"
              />
            </div>

            {/* Sliders: Speed & Jump */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Player Speed</span>
                  <span className="text-purple-400 font-bold">{config.playerSpeed}</span>
                </div>
                <input
                  type="range"
                  min="3"
                  max="10"
                  step="0.5"
                  value={config.playerSpeed}
                  onChange={(e) => setConfig({ ...config, playerSpeed: parseFloat(e.target.value) })}
                  className="w-full accent-purple-500"
                />
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Jump Power</span>
                  <span className="text-pink-400 font-bold">{config.jumpPower}</span>
                </div>
                <input
                  type="range"
                  min="8"
                  max="16"
                  step="0.5"
                  value={config.jumpPower}
                  onChange={(e) => setConfig({ ...config, jumpPower: parseFloat(e.target.value) })}
                  className="w-full accent-pink-500"
                />
              </div>
            </div>

            {/* Player Color & Weapon */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-400 mb-1.5">Player Armor Color</label>
                <div className="flex items-center gap-2">
                  {['#06b6d4', '#ec4899', '#f59e0b', '#10b981', '#a855f7'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setConfig({ ...config, playerColor: c })}
                      className={`w-9 h-9 rounded-xl border-2 transition-all ${
                        config.playerColor === c ? 'scale-110 border-white shadow-lg' : 'border-transparent opacity-80'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Weapon Type</label>
                <div className="flex items-center gap-2">
                  {[
                    { id: 'plasma', label: 'Plasma' },
                    { id: 'laser', label: 'Laser' },
                    { id: 'fireball', label: 'Fireball' },
                  ].map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setConfig({ ...config, weapon: w.id as any })}
                      className={`px-3 py-1.5 rounded-lg border text-xs capitalize transition ${
                        config.weapon === w.id
                          ? 'bg-purple-500/20 text-purple-300 border-purple-400 font-bold'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Arena Theme */}
            <div>
              <label className="block text-slate-400 mb-1.5">Arena Theme</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'neon', label: 'Cyber Tokyo' },
                  { id: 'synthwave', label: 'Synthwave Sunset' },
                  { id: 'matrix', label: 'Matrix Terminal' },
                ].map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setConfig({ ...config, arenaTheme: th.id as any })}
                    className={`py-2 px-3 rounded-xl border text-center transition ${
                      config.arenaTheme === th.id
                        ? 'bg-purple-950/60 border-purple-400 text-white font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Summary & Emulator Launch */}
        <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="font-arcade text-xs text-white uppercase tracking-wider mb-3">
              GAME SPECIFICATIONS
            </h3>
            <div className="space-y-2 text-xs font-mono text-slate-300">
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Name:</span>
                <span className="text-white font-bold truncate max-w-[140px]">{config.title}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Physics Speed:</span>
                <span className="text-purple-400">{config.playerSpeed}px/frame</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Jump Arc:</span>
                <span className="text-pink-400">{config.jumpPower}px</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Weapon:</span>
                <span className="text-amber-400 uppercase">{config.weapon}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Theme:</span>
                <span className="text-emerald-400 capitalize">{config.arenaTheme}</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleStartPlay}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-400 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-purple-500/30 transition active:scale-95"
          >
            <Play className="w-4 h-4 fill-current" />
            Launch Sandbox Playtest
          </button>
        </div>
      </div>

      {/* Playable In-Browser Emulator Stage */}
      {isPlaying && (
        <div className="p-6 rounded-3xl bg-slate-900 border-2 border-purple-500/50 shadow-2xl space-y-3 animate-in zoom-in-95">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-purple-300 font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-purple-400 animate-spin" />
              EMULATING: {config.title.toUpperCase()}
            </span>
            <span className="text-slate-400">Controls: A/D (Move) • W/Space (Jump) • F (Attack)</span>
          </div>

          <div className="relative w-full aspect-[780/360] max-w-[780px] mx-auto bg-black rounded-2xl overflow-hidden border border-slate-800 shadow-xl">
            <canvas
              ref={canvasRef}
              width={780}
              height={360}
              className="w-full h-full block object-contain select-none"
            />
          </div>

          {/* Mobile Touch Controller for Custom Game */}
          <div className="p-3 bg-slate-950/80 border border-purple-500/30 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-[11px] text-purple-300 font-bold">Touch Controls:</span>
            <div className="flex items-center gap-2">
              <button
                onMouseDown={() => { sandboxRef.current.keys.left = true; }}
                onMouseUp={() => { sandboxRef.current.keys.left = false; }}
                onTouchStart={() => { sandboxRef.current.keys.left = true; }}
                onTouchEnd={() => { sandboxRef.current.keys.left = false; }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 active:bg-purple-600 text-white font-bold text-xs transition"
              >
                ← Left
              </button>
              <button
                onMouseDown={() => { sandboxRef.current.keys.right = true; }}
                onMouseUp={() => { sandboxRef.current.keys.right = false; }}
                onTouchStart={() => { sandboxRef.current.keys.right = true; }}
                onTouchEnd={() => { sandboxRef.current.keys.right = false; }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 active:bg-purple-600 text-white font-bold text-xs transition"
              >
                Right →
              </button>
              <button
                onClick={() => {
                  sandboxRef.current.keys.up = true;
                  setTimeout(() => { sandboxRef.current.keys.up = false; }, 100);
                }}
                className="px-4 py-2 rounded-xl bg-purple-950 hover:bg-purple-900 active:bg-purple-600 border border-purple-500/40 text-purple-300 font-bold text-xs transition"
              >
                ↑ Jump
              </button>
              <button
                onClick={() => {
                  sound.playSpecial();
                  const s = sandboxRef.current;
                  s.projectiles.push({
                    x: s.px + 28,
                    y: s.py + 16,
                    vx: 10,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-pink-950 hover:bg-pink-900 active:bg-pink-600 border border-pink-500/40 text-pink-300 font-bold text-xs transition"
              >
                🔥 Attack
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center pt-1 text-xs">
            <button
              onClick={handleStartPlay}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono transition"
            >
              Restart Simulation ↻
            </button>
            <button
              onClick={() => setIsPlaying(false)}
              className="px-4 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900 text-rose-300 font-mono transition"
            >
              Close Emulator ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
