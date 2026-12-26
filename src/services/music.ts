// Procedural Web Audio API Music Synthesizer for ArcadeVerse
// Custom thematic background music engine for each game with zero external asset dependencies

export type MusicTheme = 'lobby' | 'fighter' | 'fighter3d' | 'tictactoe' | 'floorislava' | 'chutesandladders' | 'education' | 'gamemaker';

class MusicSynthesizer {
  private ctx: AudioContext | null = null;
  private currentTheme: MusicTheme | null = null;
  private isPlaying: boolean = false;
  private loopInterval: any = null;
  public enabled: boolean = true;
  public volume: number = 0.35;
  private masterGain: GainNode | null = null;
  private step: number = 0;

  constructor() {
    // AudioContext will be initialized on user interaction
  }

  private initContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public toggleMusic(): boolean {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.stop();
    } else if (this.currentTheme) {
      this.play(this.currentTheme);
    }
    return this.enabled;
  }

  public play(theme: MusicTheme) {
    if (!this.enabled) {
      this.currentTheme = theme;
      return;
    }

    if (this.currentTheme === theme && this.isPlaying) {
      return;
    }

    this.stop();
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    this.currentTheme = theme;
    this.isPlaying = true;
    this.step = 0;

    // Start appropriate musical loop based on theme
    switch (theme) {
      case 'fighter':
      case 'fighter3d':
        this.startFightingMusic();
        break;
      case 'tictactoe':
        this.startTicTacToeMusic();
        break;
      case 'floorislava':
        this.startFloorIsLavaMusic();
        break;
      case 'chutesandladders':
        this.startChutesAndLaddersMusic();
        break;
      case 'education':
        this.startEducationMusic();
        break;
      case 'gamemaker':
        this.startGameMakerMusic();
        break;
      case 'lobby':
      default:
        this.startLobbyMusic();
        break;
    }
  }

  public stop() {
    if (this.loopInterval) {
      clearInterval(this.loopInterval);
      this.loopInterval = null;
    }
    this.isPlaying = false;
  }

  public getCurrentTheme(): MusicTheme | null {
    return this.currentTheme;
  }

  // --- SOUND GENERATION HELPERS ---
  private playSynthNote(freq: number, type: OscillatorType, duration: number, gainLevel: number, decay = 0.05) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      noteGain.gain.setValueAtTime(gainLevel * this.volume, now);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(noteGain);
      noteGain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + duration);
    } catch (e) {
      // AudioContext error handling
    }
  }

  private playKick() {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(35, now + 0.12);

      gain.gain.setValueAtTime(0.4 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.12);
    } catch (e) {}
  }

  private playSnare() {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      // Tone + noise
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.08);

      gain.gain.setValueAtTime(0.25 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.08);
    } catch (e) {}
  }

  private playHiHat(open = false) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(7000 + Math.random() * 2000, now);

      const dur = open ? 0.08 : 0.03;
      gain.gain.setValueAtTime(0.08 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + dur);
    } catch (e) {}
  }

  // --- THEMATIC MUSIC LOOPS ---

  // 1. FIGHTING GAME THEME: High-energy cyberpunk arcade battle (135 BPM)
  // Sawtooth driving bass + energetic punchy beats + combat arpeggios
  private startFightingMusic() {
    const bassline = [110, 110, 130.81, 110, 146.83, 110, 164.81, 146.83]; // A minor driving bass
    const lead = [440, 523.25, 659.25, 587.33, 523.25, 440, 392, 440];

    const stepDuration = 120; // ~130 BPM 16th notes
    this.loopInterval = setInterval(() => {
      const beat = this.step % 16;

      // Heavy Drums
      if (beat === 0 || beat === 8 || beat === 14) {
        this.playKick();
      }
      if (beat === 4 || beat === 12) {
        this.playSnare();
      }
      this.playHiHat(beat % 4 === 2);

      // Aggressive Synth Bass
      const bassFreq = bassline[beat % bassline.length];
      this.playSynthNote(bassFreq, 'sawtooth', 0.14, 0.28);
      this.playSynthNote(bassFreq * 0.5, 'triangle', 0.14, 0.35); // Sub-bass

      // High Combat Arp
      if (beat % 2 === 0) {
        const leadFreq = lead[(beat / 2) % lead.length];
        this.playSynthNote(leadFreq, 'square', 0.1, 0.18);
      }

      this.step++;
    }, stepDuration);
  }

  // 2. TIC-TAC-TOE NEON THEME: Chill retro 80s synthwave & neon bell melody (115 BPM)
  private startTicTacToeMusic() {
    const chords = [
      [261.63, 329.63, 392.00], // C
      [220.00, 261.63, 329.63], // Am
      [174.61, 220.00, 261.63], // F
      [196.00, 246.94, 293.66], // G
    ];
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440.00, 493.88];

    const stepDuration = 150;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 16;
      const chordIdx = Math.floor(beat / 4);
      const chord = chords[chordIdx];

      // Smooth beat
      if (beat === 0 || beat === 8) this.playKick();
      if (beat === 4 || beat === 12) this.playSnare();
      if (beat % 2 === 1) this.playHiHat();

      // Warm Synth Pad
      if (beat % 4 === 0) {
        chord.forEach(f => this.playSynthNote(f, 'sine', 0.6, 0.12));
      }

      // Neon Bell Arp
      const note = melody[beat % melody.length];
      this.playSynthNote(note, 'triangle', 0.18, 0.16);

      this.step++;
    }, stepDuration);
  }

  // 3. THE FLOOR IS LAVA: Bouncy cartoon kid-friendly tempo (110 BPM)
  private startFloorIsLavaMusic() {
    const bouncyNotes = [261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 293.66, 349.23];

    const stepDuration = 135;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 8;

      // Playful bounce kick
      if (beat === 0 || beat === 4) this.playKick();
      if (beat === 2 || beat === 6) this.playSnare();
      this.playHiHat(false);

      // Bouncy Marimba / Toy bells
      const freq = bouncyNotes[beat % bouncyNotes.length];
      this.playSynthNote(freq, 'sine', 0.12, 0.22);
      this.playSynthNote(freq * 2, 'triangle', 0.08, 0.12);

      // Cute boing sub
      if (beat % 2 === 0) {
        this.playSynthNote(130.81, 'sine', 0.1, 0.25);
      }

      this.step++;
    }, stepDuration);
  }

  // 4. CHUTES AND LADDERS: Joyful carnival / board game carousel theme (100 BPM)
  private startChutesAndLaddersMusic() {
    const waltzMelody = [392.00, 440.00, 493.88, 523.25, 587.33, 523.25, 493.88, 440.00];

    const stepDuration = 160;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 8;

      // Gentle acoustic-like rhythm
      if (beat === 0) this.playKick();
      if (beat === 2 || beat === 4 || beat === 6) this.playHiHat(true);

      // Carnival Glockenspiel
      const note = waltzMelody[beat % waltzMelody.length];
      this.playSynthNote(note, 'sine', 0.25, 0.18);
      this.playSynthNote(note * 0.5, 'triangle', 0.2, 0.15);

      this.step++;
    }, stepDuration);
  }

  // 5. STEM BRAINQUEST EDUCATION: Smart electronic quiz theme (120 BPM)
  private startEducationMusic() {
    const techNotes = [440, 554.37, 659.25, 880, 659.25, 554.37];

    const stepDuration = 125;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 12;

      if (beat === 0 || beat === 6) this.playKick();
      if (beat === 3 || beat === 9) this.playSnare();
      this.playHiHat();

      // Futuristic digital blip
      const freq = techNotes[beat % techNotes.length];
      this.playSynthNote(freq, 'triangle', 0.1, 0.16);

      this.step++;
    }, stepDuration);
  }

  // 6. GAMEMAKER STUDIO: Chiptune 8-Bit Tracker theme (125 BPM)
  private startGameMakerMusic() {
    const chipNotes = [220, 277.18, 329.63, 440, 554.37, 440, 329.63, 277.18];

    const stepDuration = 120;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 8;

      if (beat === 0 || beat === 4) this.playKick();
      if (beat === 2 || beat === 6) this.playSnare();
      this.playHiHat();

      // Square wave chiptune
      const freq = chipNotes[beat % chipNotes.length];
      this.playSynthNote(freq, 'square', 0.09, 0.14);

      this.step++;
    }, stepDuration);
  }

  // 7. LOBBY: Sleek Cyberpunk Arcade Ambiance (118 BPM)
  private startLobbyMusic() {
    const lobbyChords = [146.83, 174.61, 220.00, 261.63]; // Dm7

    const stepDuration = 140;
    this.loopInterval = setInterval(() => {
      const beat = this.step % 16;

      if (beat === 0 || beat === 8) this.playKick();
      if (beat === 4 || beat === 12) this.playSnare();
      if (beat % 2 === 1) this.playHiHat();

      // Ambient Cyber Synth
      const note = lobbyChords[Math.floor(beat / 4) % lobbyChords.length];
      this.playSynthNote(note * 2, 'sine', 0.25, 0.14);
      this.playSynthNote(note, 'triangle', 0.3, 0.2);

      this.step++;
    }, stepDuration);
  }
}

export const music = new MusicSynthesizer();
