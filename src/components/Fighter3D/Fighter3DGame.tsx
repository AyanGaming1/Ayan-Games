import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import confetti from 'canvas-confetti';
import { 
  Box, Swords, RotateCcw, Volume2, Shield, Flame, Zap, 
  Bot, Trophy, ArrowLeft, Sparkles, Check, Users, Sliders, Play
} from 'lucide-react';
import { CharacterInfo, UserProfile } from '../../types';
import { FIGHTER_CHARACTERS, FIGHTER_ARENAS } from '../../data/characters';
import { sound } from '../../services/audio';

export interface Fighter3DGameProps {
  userProfile?: UserProfile;
  onUpdateStats?: (type: 'fighter', won: boolean) => void;
  onExit?: () => void;
}

interface Projectile3D {
  mesh: THREE.Mesh | THREE.Group;
  vx: number;
  owner: 'p1' | 'p2';
  damage: number;
  life: number;
  isSuper?: boolean;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export const Fighter3DGame: React.FC<Fighter3DGameProps> = ({ 
  userProfile, 
  onUpdateStats, 
  onExit 
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Match Configuration & Selection
  const [p1Char, setP1Char] = useState<CharacterInfo>(FIGHTER_CHARACTERS[0]); // Ryuu
  const [p2Char, setP2Char] = useState<CharacterInfo>(FIGHTER_CHARACTERS[1]); // Blaze
  const [gameMode, setGameMode] = useState<'ai' | 'local'>('ai');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [selectedArena, setSelectedArena] = useState(FIGHTER_ARENAS[0]);
  const [isCharSelectOpen, setIsCharSelectOpen] = useState(false);

  // HUD & Game Flow State
  const [p1Hp, setP1Hp] = useState(100);
  const [p2Hp, setP2Hp] = useState(100);
  const [p1Meter, setP1Meter] = useState(0);
  const [p2Meter, setP2Meter] = useState(0);
  const [p1RoundsWon, setP1RoundsWon] = useState(0);
  const [p2RoundsWon, setP2RoundsWon] = useState(0);
  const [roundNumber, setRoundNumber] = useState(1);
  const [roundTime, setRoundTime] = useState(60);
  const [announcement, setAnnouncement] = useState('ROUND 1');
  const [comboText, setComboText] = useState<{ text: string; side: 'left' | 'right' } | null>(null);
  const [isMatchOver, setIsMatchOver] = useState(false);
  const [matchWinner, setMatchWinner] = useState<CharacterInfo | null>(null);
  const [isSuperCinematic, setIsSuperCinematic] = useState(false);

  // Engine state refs (mutable at 60fps)
  const engineRef = useRef({
    p1: {
      x: -4.5,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      hp: 100,
      meter: 0,
      isGrounded: true,
      isBlocking: false,
      isAttacking: false,
      attackType: null as 'jab' | 'kick' | 'special' | 'super' | null,
      attackTimer: 0,
      hitStun: 0,
      facing: 1, // 1: facing right, -1: facing left
      group: null as THREE.Group | null,
      leftArm: null as THREE.Mesh | null,
      rightArm: null as THREE.Mesh | null,
      leftLeg: null as THREE.Mesh | null,
      rightLeg: null as THREE.Mesh | null,
      shield: null as THREE.Mesh | null,
      head: null as THREE.Mesh | null,
      combo: 0,
    },
    p2: {
      x: 4.5,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      hp: 100,
      meter: 0,
      isGrounded: true,
      isBlocking: false,
      isAttacking: false,
      attackType: null as 'jab' | 'kick' | 'special' | 'super' | null,
      attackTimer: 0,
      hitStun: 0,
      facing: -1,
      group: null as THREE.Group | null,
      leftArm: null as THREE.Mesh | null,
      rightArm: null as THREE.Mesh | null,
      leftLeg: null as THREE.Mesh | null,
      rightLeg: null as THREE.Mesh | null,
      shield: null as THREE.Mesh | null,
      head: null as THREE.Mesh | null,
      combo: 0,
    },
    projectiles: [] as Projectile3D[],
    particles: [] as Particle3D[],
    keys: {
      // P1
      a: false,
      d: false,
      w: false,
      s: false,
      f: false, // Light Jab
      g: false, // Heavy Kick
      h: false, // Special
      v: false, // Super EX
      b: false, // Guard Block
      // P2 Local
      arrowleft: false,
      arrowright: false,
      arrowup: false,
      arrowdown: false,
      key1: false, // Jab
      key2: false, // Kick
      key3: false, // Special
      key4: false, // Super
      key5: false, // Block
    },
    cameraShake: 0,
    superFreeze: 0,
    aiTimer: 0,
    roundActive: false,
    p1RoundsWon: 0,
    p2RoundsWon: 0,
    currentRound: 1,
    scene: null as THREE.Scene | null,
  });

  // Construct 3D Stylized Mesh for each Cyber Brawl champion
  const build3DCharacter = (char: CharacterInfo) => {
    const group = new THREE.Group();
    const primaryColor = new THREE.Color(char.color);
    const accentColor = new THREE.Color(char.accentColor);

    // Torso Material & Mesh
    const torsoMat = new THREE.MeshStandardMaterial({
      color: primaryColor,
      metalness: 0.7,
      roughness: 0.35,
    });
    const torsoGeo = char.id === 'titan' 
      ? new THREE.BoxGeometry(1.2, 1.4, 0.7) 
      : new THREE.BoxGeometry(0.85, 1.25, 0.55);
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.y = 1.35;
    torso.castShadow = true;
    group.add(torso);

    // Glowing Chest Reactor
    const coreGeo = new THREE.SphereGeometry(char.id === 'titan' ? 0.24 : 0.18, 16, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 1.45, char.id === 'titan' ? 0.38 : 0.3);
    group.add(core);

    // Head Mesh
    const headMat = new THREE.MeshStandardMaterial({
      color: primaryColor,
      metalness: 0.8,
      roughness: 0.3,
    });
    const headGeo = new THREE.BoxGeometry(0.52, 0.52, 0.52);
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = char.id === 'titan' ? 2.35 : 2.22;
    head.castShadow = true;
    group.add(head);

    // Glowing Visor
    const visorGeo = new THREE.BoxGeometry(0.44, 0.14, 0.1);
    const visorMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, char.id === 'titan' ? 2.38 : 2.25, 0.28);
    group.add(visor);

    // Character-Specific Unique Accessories
    if (char.id === 'ryuu') {
      // Shinobi Arm Blades
      const bladeGeo = new THREE.ConeGeometry(0.08, 0.6, 4);
      const bladeMat = new THREE.MeshBasicMaterial({ color: accentColor });
      const leftBlade = new THREE.Mesh(bladeGeo, bladeMat);
      leftBlade.rotation.x = Math.PI / 2;
      leftBlade.position.set(-0.65, 1.3, 0.25);
      group.add(leftBlade);

      const rightBlade = new THREE.Mesh(bladeGeo, bladeMat);
      rightBlade.rotation.x = Math.PI / 2;
      rightBlade.position.set(0.65, 1.3, 0.25);
      group.add(rightBlade);
    } else if (char.id === 'blaze') {
      // Brawler Spiked Shoulder Pauldrons
      const spikeGeo = new THREE.ConeGeometry(0.12, 0.35, 4);
      const spikeMat = new THREE.MeshStandardMaterial({ color: accentColor });
      const leftSpike = new THREE.Mesh(spikeGeo, spikeMat);
      leftSpike.position.set(-0.65, 2.0, 0);
      group.add(leftSpike);

      const rightSpike = new THREE.Mesh(spikeGeo, spikeMat);
      rightSpike.position.set(0.65, 2.0, 0);
      group.add(rightSpike);
    } else if (char.id === 'nova') {
      // Valkyrie Wing Thrusters
      const wingGeo = new THREE.BoxGeometry(0.12, 0.9, 0.35);
      const wingMat = new THREE.MeshBasicMaterial({ color: accentColor });
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.position.set(-0.55, 1.8, -0.3);
      leftWing.rotation.z = 0.3;
      group.add(leftWing);

      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.position.set(0.55, 1.8, -0.3);
      rightWing.rotation.z = -0.3;
      group.add(rightWing);
    } else if (char.id === 'titan') {
      // Heavy Heavy Shoulder Armor
      const pldGeo = new THREE.BoxGeometry(0.55, 0.55, 0.7);
      const pldMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.9 });
      const leftPld = new THREE.Mesh(pldGeo, pldMat);
      leftPld.position.set(-0.85, 1.85, 0);
      group.add(leftPld);

      const rightPld = new THREE.Mesh(pldGeo, pldMat);
      rightPld.position.set(0.85, 1.85, 0);
      group.add(rightPld);
    }

    // Arms
    const armWidth = char.id === 'titan' ? 0.36 : 0.26;
    const armGeo = new THREE.BoxGeometry(armWidth, 0.95, armWidth);
    const leftArm = new THREE.Mesh(armGeo, torsoMat);
    leftArm.position.set(char.id === 'titan' ? -0.8 : -0.62, 1.25, 0);
    leftArm.castShadow = true;
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, torsoMat);
    rightArm.position.set(char.id === 'titan' ? 0.8 : 0.62, 1.25, 0);
    rightArm.castShadow = true;
    group.add(rightArm);

    // Legs
    const legWidth = char.id === 'titan' ? 0.4 : 0.3;
    const legGeo = new THREE.BoxGeometry(legWidth, 1.15, legWidth);
    const leftLeg = new THREE.Mesh(legGeo, torsoMat);
    leftLeg.position.set(char.id === 'titan' ? -0.35 : -0.28, 0.58, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, torsoMat);
    rightLeg.position.set(char.id === 'titan' ? 0.35 : 0.28, 0.58, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    // Translucent Guard Shield Barrier
    const shieldGeo = new THREE.SphereGeometry(1.25, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0,
      wireframe: true,
    });
    const shield = new THREE.Mesh(shieldGeo, shieldMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 1.3, 0.6);
    group.add(shield);

    return { group, torso, head, leftArm, rightArm, leftLeg, rightLeg, shield };
  };

  // Launch New Round Countdown (1 of 3, 2 of 3, 3 of 3)
  const startRoundCountdown = useCallback((round: number) => {
    const eng = engineRef.current;
    eng.roundActive = false;
    eng.currentRound = round;
    eng.p1.x = -4.5;
    eng.p1.y = 0;
    eng.p1.hp = 100;
    eng.p2.x = 4.5;
    eng.p2.y = 0;
    eng.p2.hp = 100;
    eng.p1.isAttacking = false;
    eng.p2.isAttacking = false;
    eng.p1.isBlocking = false;
    eng.p2.isBlocking = false;
    eng.p1.combo = 0;
    eng.p2.combo = 0;
    eng.projectiles.forEach(p => {
      if (eng.scene) eng.scene.remove(p.mesh);
    });
    eng.projectiles = [];
    eng.particles.forEach(pt => {
      if (eng.scene) eng.scene.remove(pt.mesh);
    });
    eng.particles = [];

    setP1Hp(100);
    setP2Hp(100);
    setRoundNumber(round);
    setRoundTime(60);

    const roundTitle = round === 3 ? 'ROUND 3 (FINAL ROUND)' : `ROUND ${round} OF 3`;
    setAnnouncement(roundTitle);
    sound.playCountdown(false);

    setTimeout(() => {
      setAnnouncement('READY...');
      sound.playCountdown(false);
    }, 800);

    setTimeout(() => {
      setAnnouncement('FIGHT!');
      sound.playFightSound();
      eng.roundActive = true;
      setTimeout(() => setAnnouncement(''), 700);
    }, 1600);
  }, []);

  // Handle Round End & 3-Round Winner Determination
  const executeRoundEnd = useCallback((reason: 'ko' | 'timeout') => {
    const eng = engineRef.current;
    if (!eng.roundActive) return;
    eng.roundActive = false;

    sound.playSuper();

    // Determine round victor
    let roundWinner: CharacterInfo | 'draw';
    if (eng.p1.hp > eng.p2.hp) {
      eng.p1RoundsWon++;
      setP1RoundsWon(eng.p1RoundsWon);
      roundWinner = p1Char;
    } else if (eng.p2.hp > eng.p1.hp) {
      eng.p2RoundsWon++;
      setP2RoundsWon(eng.p2RoundsWon);
      roundWinner = p2Char;
    } else {
      eng.p1RoundsWon++;
      eng.p2RoundsWon++;
      setP1RoundsWon(eng.p1RoundsWon);
      setP2RoundsWon(eng.p2RoundsWon);
      roundWinner = 'draw';
    }

    const currentR = eng.currentRound;
    const victorName = roundWinner === 'draw' ? 'DRAW ROUND' : `${roundWinner.name} WON ROUND ${currentR}`;
    setAnnouncement(reason === 'timeout' ? `TIME UP! ${victorName}` : `K.O.! ${victorName}`);

    setTimeout(() => {
      // 3 rounds match: Check if all 3 rounds are finished!
      if (currentR >= 3) {
        // Find who won the most rounds out of the 3 rounds
        let champ: CharacterInfo;
        if (eng.p1RoundsWon > eng.p2RoundsWon) {
          champ = p1Char;
        } else if (eng.p2RoundsWon > eng.p1RoundsWon) {
          champ = p2Char;
        } else {
          // Tiebreaker on remaining health
          champ = eng.p1.hp >= eng.p2.hp ? p1Char : p2Char;
        }

        setMatchWinner(champ);
        setIsMatchOver(true);
        // Requirement: in the screen will say (____ won!)
        setAnnouncement(`(${champ.name} won!)`);
        sound.playWin();
        confetti({ particleCount: 160, spread: 90, origin: { y: 0.6 } });

        if (onUpdateStats) {
          onUpdateStats('fighter', champ.id === p1Char.id);
        }
      } else {
        // Advance to next round (Round 2 or Round 3)
        startRoundCountdown(currentR + 1);
      }
    }, 1800);
  }, [p1Char, p2Char, startRoundCountdown, onUpdateStats]);

  // Main Three.js Scene Setup & Loop
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    engineRef.current.scene = scene;

    // Arena background coloring based on selected arena
    scene.background = new THREE.Color(
      selectedArena.id === 'underground' ? 0x120c06 : 
      selectedArena.id === 'synthwave' ? 0x170624 : 0x050714
    );
    scene.fog = new THREE.FogExp2(scene.background.getHex(), 0.032);

    const initialWidth = mount.clientWidth > 0 ? mount.clientWidth : 800;
    const initialHeight = mount.clientHeight > 0 ? mount.clientHeight : 450;

    const camera = new THREE.PerspectiveCamera(
      48,
      initialWidth / initialHeight,
      0.1,
      120
    );
    camera.position.set(0, 4.2, 12.5);
    camera.lookAt(0, 1.8, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(initialWidth, initialHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    // 2. Lighting & Cyber Spotlights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.2);
    sunLight.position.set(6, 14, 8);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    scene.add(sunLight);

    const p1Light = new THREE.PointLight(new THREE.Color(p1Char.color), 2.5, 14);
    p1Light.position.set(-4.5, 3, 2);
    scene.add(p1Light);

    const p2Light = new THREE.PointLight(new THREE.Color(p2Char.color), 2.5, 14);
    p2Light.position.set(4.5, 3, 2);
    scene.add(p2Light);

    // 3. Cyber Brawl 3D Combat Ring
    const floorGeo = new THREE.CylinderGeometry(8.5, 9, 0.6, 36);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090d1a,
      roughness: 0.25,
      metalness: 0.85,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    scene.add(floor);

    // Glowing Arena Perimeter Ring
    const ringGeo = new THREE.TorusGeometry(8.5, 0.09, 16, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p1Char.accentColor) });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);

    // Grid Floor Overlay
    const grid = new THREE.GridHelper(17, 24, new THREE.Color(p1Char.color).getHex(), 0x1e293b);
    grid.position.y = 0.01;
    scene.add(grid);

    // Background Holographic Stadium Pillars
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const px = Math.cos(angle) * 13;
      const pz = Math.sin(angle) * 13;
      const pilGeo = new THREE.BoxGeometry(0.6, 10, 0.6);
      const pilMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8 });
      const pil = new THREE.Mesh(pilGeo, pilMat);
      pil.position.set(px, 4, pz);
      scene.add(pil);

      const beaconGeo = new THREE.SphereGeometry(0.3, 12, 12);
      const beaconMat = new THREE.MeshBasicMaterial({ 
        color: i % 2 === 0 ? new THREE.Color(p1Char.color) : new THREE.Color(p2Char.color) 
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(px, 9.2, pz);
      scene.add(beacon);
    }

    // 4. Build Player 1 & Player 2 3D Models
    const p1Model = build3DCharacter(p1Char);
    p1Model.group.position.set(engineRef.current.p1.x, 0, 0);
    scene.add(p1Model.group);
    engineRef.current.p1.group = p1Model.group;
    engineRef.current.p1.leftArm = p1Model.leftArm;
    engineRef.current.p1.rightArm = p1Model.rightArm;
    engineRef.current.p1.leftLeg = p1Model.leftLeg;
    engineRef.current.p1.rightLeg = p1Model.rightLeg;
    engineRef.current.p1.shield = p1Model.shield;
    engineRef.current.p1.head = p1Model.head;

    const p2Model = build3DCharacter(p2Char);
    p2Model.group.position.set(engineRef.current.p2.x, 0, 0);
    scene.add(p2Model.group);
    engineRef.current.p2.group = p2Model.group;
    engineRef.current.p2.leftArm = p2Model.leftArm;
    engineRef.current.p2.rightArm = p2Model.rightArm;
    engineRef.current.p2.leftLeg = p2Model.leftLeg;
    engineRef.current.p2.rightLeg = p2Model.rightLeg;
    engineRef.current.p2.shield = p2Model.shield;
    engineRef.current.p2.head = p2Model.head;

    // Start Round 1
    startRoundCountdown(1);

    // 5. Keyboard Listener Setup
    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const keys = engineRef.current.keys;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }

      // P1 Controls
      if (k === 'a') keys.a = true;
      if (k === 'd') keys.d = true;
      if (k === 'w' || k === ' ') keys.w = true;
      if (k === 's') keys.s = true;
      if (k === 'f') keys.f = true;
      if (k === 'g') keys.g = true;
      if (k === 'h') keys.h = true;
      if (k === 'v') keys.v = true;
      if (k === 'b') keys.b = true;

      // P2 Controls (Local 2P)
      if (k === 'arrowleft') keys.arrowleft = true;
      if (k === 'arrowright') keys.arrowright = true;
      if (k === 'arrowup') keys.arrowup = true;
      if (k === 'arrowdown') keys.arrowdown = true;
      if (k === '1' || k === 'u') keys.key1 = true;
      if (k === '2' || k === 'i') keys.key2 = true;
      if (k === '3' || k === 'o') keys.key3 = true;
      if (k === '4' || k === 'p') keys.key4 = true;
      if (k === '5' || k === 'l') keys.key5 = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const keys = engineRef.current.keys;
      if (k === 'a') keys.a = false;
      if (k === 'd') keys.d = false;
      if (k === 'w' || k === ' ') keys.w = false;
      if (k === 's') keys.s = false;
      if (k === 'f') keys.f = false;
      if (k === 'g') keys.g = false;
      if (k === 'h') keys.h = false;
      if (k === 'v') keys.v = false;
      if (k === 'b') keys.b = false;

      if (k === 'arrowleft') keys.arrowleft = false;
      if (k === 'arrowright') keys.arrowright = false;
      if (k === 'arrowup') keys.arrowup = false;
      if (k === 'arrowdown') keys.arrowdown = false;
      if (k === '1' || k === 'u') keys.key1 = false;
      if (k === '2' || k === 'i') keys.key2 = false;
      if (k === '3' || k === 'o') keys.key3 = false;
      if (k === '4' || k === 'p') keys.key4 = false;
      if (k === '5' || k === 'l') keys.key5 = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Resize Handler
    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth > 0 ? mount.clientWidth : 800;
      const h = mount.clientHeight > 0 ? mount.clientHeight : 450;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 6. Spawn 3D Particles on hit
    const spawnHitParticles = (x: number, y: number, z: number, color: string, count = 8) => {
      const pColor = new THREE.Color(color);
      for (let i = 0; i < count; i++) {
        const pGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
        const pMat = new THREE.MeshBasicMaterial({ color: pColor });
        const pMesh = new THREE.Mesh(pGeo, pMat);
        pMesh.position.set(x, y + 1.2, z);
        scene.add(pMesh);

        engineRef.current.particles.push({
          mesh: pMesh,
          vx: (Math.random() - 0.5) * 0.35,
          vy: Math.random() * 0.3 + 0.1,
          vz: (Math.random() - 0.5) * 0.35,
          life: 25,
        });
      }
    };

    // 7. Fire 3D Projectile
    const fireProjectile = (owner: 'p1' | 'p2', char: CharacterInfo, isSuper = false) => {
      const p = owner === 'p1' ? engineRef.current.p1 : engineRef.current.p2;
      const projDir = p.facing;
      const spawnX = p.x + projDir * 1.0;
      const projColor = new THREE.Color(char.accentColor);

      let mesh: THREE.Mesh | THREE.Group;
      if (char.id === 'ryuu') {
        // Shuriken
        const geo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 4);
        const mat = new THREE.MeshBasicMaterial({ color: projColor });
        mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = Math.PI / 2;
      } else if (char.id === 'blaze') {
        // Fireball
        const geo = new THREE.SphereGeometry(isSuper ? 0.6 : 0.35, 16, 16);
        const mat = new THREE.MeshStandardMaterial({ color: projColor, emissive: projColor });
        mesh = new THREE.Mesh(geo, mat);
      } else if (char.id === 'nova') {
        // Photon Capsule
        const geo = new THREE.CylinderGeometry(0.18, 0.18, isSuper ? 1.4 : 0.7, 12);
        const mat = new THREE.MeshBasicMaterial({ color: projColor });
        mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.z = Math.PI / 2;
      } else {
        // Titan Rock/Wave
        const geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
        const mat = new THREE.MeshStandardMaterial({ color: 0x9333ea, roughness: 0.9 });
        mesh = new THREE.Mesh(geo, mat);
      }

      mesh.position.set(spawnX, 1.4, 0);
      scene.add(mesh);

      engineRef.current.projectiles.push({
        mesh,
        vx: projDir * (isSuper ? 0.32 : 0.22),
        owner,
        damage: isSuper ? 35 : 15,
        life: 80,
        isSuper,
      });

      if (isSuper) {
        sound.playSuper();
        engineRef.current.cameraShake = 18;
      } else {
        sound.playSpecial();
      }
    };

    // 8. 60 FPS Engine Simulation Loop
    let animId: number;

    const gameLoop = () => {
      animId = requestAnimationFrame(gameLoop);

      const eng = engineRef.current;
      const { p1, p2, keys } = eng;

      // Handle Super Freeze Cinematic
      if (eng.superFreeze > 0) {
        eng.superFreeze--;
        renderer.render(scene, camera);
        return;
      }

      if (eng.roundActive) {
        // ------------------------------
        // PLAYER 1 LOGIC
        // ------------------------------
        // Blocking
        p1.isBlocking = keys.b;
        if (p1.shield) {
          (p1.shield.material as THREE.MeshBasicMaterial).opacity = p1.isBlocking ? 0.65 : 0;
        }

        // Horizontal Movement
        if (!p1.isBlocking && p1.hitStun <= 0 && !p1.isAttacking) {
          if (keys.a) {
            p1.vx = -0.12 * (p1Char.speed / 4.5);
            p1.facing = -1;
          } else if (keys.d) {
            p1.vx = 0.12 * (p1Char.speed / 4.5);
            p1.facing = 1;
          } else {
            p1.vx *= 0.7;
          }

          // Jump
          if (keys.w && p1.isGrounded) {
            p1.vy = 0.26;
            p1.isGrounded = false;
            sound.playKick();
          }
        } else {
          p1.vx *= 0.75;
        }

        // Attacks
        if (p1.isGrounded && !p1.isBlocking && p1.hitStun <= 0 && !p1.isAttacking) {
          if (keys.f) {
            // Light Jab
            p1.isAttacking = true;
            p1.attackType = 'jab';
            p1.attackTimer = 14;
            sound.playPunch();
          } else if (keys.g) {
            // Heavy Kick
            p1.isAttacking = true;
            p1.attackType = 'kick';
            p1.attackTimer = 20;
            sound.playKick();
          } else if (keys.h) {
            // Character Special
            p1.isAttacking = true;
            p1.attackType = 'special';
            p1.attackTimer = 26;
            fireProjectile('p1', p1Char, false);
          } else if (keys.v && p1.meter >= 100) {
            // 100% EX Super Finisher
            p1.meter = 0;
            setP1Meter(0);
            p1.isAttacking = true;
            p1.attackType = 'super';
            p1.attackTimer = 40;
            eng.superFreeze = 12;
            setIsSuperCinematic(true);
            setTimeout(() => setIsSuperCinematic(false), 900);
            fireProjectile('p1', p1Char, true);
          }
        }

        // ------------------------------
        // PLAYER 2 / CPU LOGIC
        // ------------------------------
        if (gameMode === 'local') {
          // Local 2P Controls
          p2.isBlocking = keys.key5;
          if (p2.shield) {
            (p2.shield.material as THREE.MeshBasicMaterial).opacity = p2.isBlocking ? 0.65 : 0;
          }

          if (!p2.isBlocking && p2.hitStun <= 0 && !p2.isAttacking) {
            if (keys.arrowleft) {
              p2.vx = -0.12 * (p2Char.speed / 4.5);
              p2.facing = -1;
            } else if (keys.arrowright) {
              p2.vx = 0.12 * (p2Char.speed / 4.5);
              p2.facing = 1;
            } else {
              p2.vx *= 0.7;
            }

            if (keys.arrowup && p2.isGrounded) {
              p2.vy = 0.26;
              p2.isGrounded = false;
              sound.playKick();
            }
          } else {
            p2.vx *= 0.75;
          }

          if (p2.isGrounded && !p2.isBlocking && p2.hitStun <= 0 && !p2.isAttacking) {
            if (keys.key1) {
              p2.isAttacking = true;
              p2.attackType = 'jab';
              p2.attackTimer = 14;
              sound.playPunch();
            } else if (keys.key2) {
              p2.isAttacking = true;
              p2.attackType = 'kick';
              p2.attackTimer = 20;
              sound.playKick();
            } else if (keys.key3) {
              p2.isAttacking = true;
              p2.attackType = 'special';
              p2.attackTimer = 26;
              fireProjectile('p2', p2Char, false);
            } else if (keys.key4 && p2.meter >= 100) {
              p2.meter = 0;
              setP2Meter(0);
              p2.isAttacking = true;
              p2.attackType = 'super';
              p2.attackTimer = 40;
              eng.superFreeze = 12;
              fireProjectile('p2', p2Char, true);
            }
          }
        } else {
          // AI BOT LOGIC
          eng.aiTimer++;
          const dist = Math.abs(p1.x - p2.x);
          const aiFreq = aiDifficulty === 'hard' ? 18 : aiDifficulty === 'medium' ? 28 : 42;

          p2.facing = p1.x < p2.x ? -1 : 1;

          if (eng.aiTimer % aiFreq === 0 && p2.hitStun <= 0 && !p2.isAttacking) {
            p2.isBlocking = false;
            if (p2.shield) (p2.shield.material as THREE.MeshBasicMaterial).opacity = 0;

            if (dist < 2.0) {
              // Close range: Jab, Kick, or Guard
              const rnd = Math.random();
              if (rnd < 0.45) {
                p2.isAttacking = true;
                p2.attackType = 'jab';
                p2.attackTimer = 14;
                sound.playPunch();
              } else if (rnd < 0.75) {
                p2.isAttacking = true;
                p2.attackType = 'kick';
                p2.attackTimer = 20;
                sound.playKick();
              } else {
                p2.isBlocking = true;
                if (p2.shield) (p2.shield.material as THREE.MeshBasicMaterial).opacity = 0.65;
              }
            } else if (dist < 4.5) {
              // Medium range: Jump Kick or Approach
              const rnd = Math.random();
              if (rnd < 0.4) {
                p2.vy = 0.24;
                p2.isGrounded = false;
                p2.vx = p2.facing * 0.14;
              } else if (p2.meter >= 100) {
                // AI Super EX!
                p2.meter = 0;
                setP2Meter(0);
                p2.isAttacking = true;
                p2.attackType = 'super';
                p2.attackTimer = 40;
                eng.superFreeze = 12;
                fireProjectile('p2', p2Char, true);
              } else {
                p2.vx = p2.facing * 0.12;
              }
            } else {
              // Long range: Fire Special projectile or Dash
              const rnd = Math.random();
              if (rnd < 0.6) {
                p2.isAttacking = true;
                p2.attackType = 'special';
                p2.attackTimer = 26;
                fireProjectile('p2', p2Char, false);
              } else {
                p2.vx = p2.facing * 0.13;
              }
            }
          }
        }

        // ------------------------------
        // PHYSICS & COLLISION DETECTION
        // ------------------------------
        [p1, p2].forEach(p => {
          // Gravity
          p.vy -= 0.015;
          p.y += p.vy;
          if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
            p.isGrounded = true;
          }

          p.x += p.vx;
          // Arena Bounds (-7.2 to 7.2)
          if (p.x < -7.2) p.x = -7.2;
          if (p.x > 7.2) p.x = 7.2;

          // Attack timer count down
          if (p.isAttacking) {
            p.attackTimer--;
            if (p.attackTimer <= 0) {
              p.isAttacking = false;
              p.attackType = null;
            }
          }

          // Hit stun count down
          if (p.hitStun > 0) p.hitStun--;
        });

        // Close Combat Physical Hit Checks
        const fighterDist = Math.abs(p1.x - p2.x);
        const yDist = Math.abs(p1.y - p2.y);

        if (fighterDist < 1.7 && yDist < 1.2) {
          // P1 hits P2
          if (p1.isAttacking && p1.attackTimer === 10) {
            const rawDmg = p1.attackType === 'kick' ? 18 : 10;
            const dmg = p2.isBlocking ? rawDmg * 0.2 : rawDmg;
            p2.hp = Math.max(0, p2.hp - dmg);
            setP2Hp(Math.round(p2.hp));

            p1.meter = Math.min(100, p1.meter + 8);
            setP1Meter(Math.round(p1.meter));

            p1.combo++;
            setComboText({ text: `${p1.combo}x COMBO!`, side: 'left' });
            setTimeout(() => setComboText(null), 1200);

            eng.cameraShake = 7;
            spawnHitParticles(p2.x, p2.y, p2.z, p2.isBlocking ? '#38bdf8' : p1Char.accentColor);
            p2.vx = p1.facing * 0.18;
            p2.hitStun = 12;

            if (p2.isBlocking) sound.playBlock();
            else if (p1.attackType === 'kick') sound.playKick();
            else sound.playPunch();
          }

          // P2 hits P1
          if (p2.isAttacking && p2.attackTimer === 10) {
            const rawDmg = p2.attackType === 'kick' ? 18 : 10;
            const dmg = p1.isBlocking ? rawDmg * 0.2 : rawDmg;
            p1.hp = Math.max(0, p1.hp - dmg);
            setP1Hp(Math.round(p1.hp));

            p2.meter = Math.min(100, p2.meter + 8);
            setP2Meter(Math.round(p2.meter));

            p2.combo++;
            setComboText({ text: `${p2.combo}x COMBO!`, side: 'right' });
            setTimeout(() => setComboText(null), 1200);

            eng.cameraShake = 7;
            spawnHitParticles(p1.x, p1.y, p1.z, p1.isBlocking ? '#38bdf8' : p2Char.accentColor);
            p1.vx = p2.facing * 0.18;
            p1.hitStun = 12;

            if (p1.isBlocking) sound.playBlock();
            else if (p2.attackType === 'kick') sound.playKick();
            else sound.playPunch();
          }
        }

        // ------------------------------
        // UPDATE PROJECTILES
        // ------------------------------
        for (let i = eng.projectiles.length - 1; i >= 0; i--) {
          const pr = eng.projectiles[i];
          pr.mesh.position.x += pr.vx;
          pr.mesh.rotation.y += 0.25;
          pr.life--;

          const target = pr.owner === 'p1' ? p2 : p1;
          const hitRadius = pr.isSuper ? 1.6 : 0.9;

          if (Math.abs(pr.mesh.position.x - target.x) < hitRadius && Math.abs(pr.mesh.position.y - (target.y + 1.2)) < 1.4) {
            const dmg = target.isBlocking ? pr.damage * 0.25 : pr.damage;
            target.hp = Math.max(0, target.hp - dmg);
            if (pr.owner === 'p1') setP2Hp(Math.round(target.hp));
            else setP1Hp(Math.round(target.hp));

            eng.cameraShake = pr.isSuper ? 16 : 8;
            spawnHitParticles(target.x, target.y, target.z, target.isBlocking ? '#38bdf8' : '#fbbf24', 12);
            target.vx = Math.sign(pr.vx) * (pr.isSuper ? 0.35 : 0.2);
            target.hitStun = pr.isSuper ? 24 : 14;

            if (target.isBlocking) sound.playBlock();
            else sound.playKick();

            scene.remove(pr.mesh);
            eng.projectiles.splice(i, 1);
            continue;
          }

          if (pr.life <= 0 || Math.abs(pr.mesh.position.x) > 9.5) {
            scene.remove(pr.mesh);
            eng.projectiles.splice(i, 1);
          }
        }

        // ------------------------------
        // UPDATE PARTICLES
        // ------------------------------
        for (let i = eng.particles.length - 1; i >= 0; i--) {
          const pt = eng.particles[i];
          pt.mesh.position.x += pt.vx;
          pt.mesh.position.y += pt.vy;
          pt.mesh.position.z += pt.vz;
          pt.vy -= 0.015;
          pt.life--;
          if (pt.life <= 0) {
            scene.remove(pt.mesh);
            eng.particles.splice(i, 1);
          }
        }

        // ------------------------------
        // CHECK ROUND END / K.O.
        // ------------------------------
        if (p1.hp <= 0 || p2.hp <= 0) {
          executeRoundEnd('ko');
        }
      }

      // ------------------------------
      // 3D MODEL ANIMATION UPDATES
      // ------------------------------
      // P1 Animations
      if (p1.group) {
        p1.group.position.set(p1.x, p1.y, p1.z);
        p1.group.rotation.y = p1.facing === 1 ? 0 : Math.PI;

        if (p1.rightArm) {
          p1.rightArm.position.z = p1.isAttacking && p1.attackType === 'jab' ? 0.7 : 0;
        }
        if (p1.rightLeg) {
          p1.rightLeg.rotation.x = p1.isAttacking && p1.attackType === 'kick' ? -1.1 : 0;
        }
      }

      // P2 Animations
      if (p2.group) {
        p2.group.position.set(p2.x, p2.y, p2.z);
        p2.group.rotation.y = p2.facing === 1 ? 0 : Math.PI;

        if (p2.rightArm) {
          p2.rightArm.position.z = p2.isAttacking && p2.attackType === 'jab' ? 0.7 : 0;
        }
        if (p2.rightLeg) {
          p2.rightLeg.rotation.x = p2.isAttacking && p2.attackType === 'kick' ? -1.1 : 0;
        }
      }

      // ------------------------------
      // DYNAMIC 3D CAMERA TRACKING
      // ------------------------------
      const midX = (p1.x + p2.x) / 2;
      const fDist = Math.abs(p1.x - p2.x);
      const targetCamZ = 9.5 + fDist * 0.35;
      camera.position.x += (midX - camera.position.x) * 0.08;
      camera.position.z += (targetCamZ - camera.position.z) * 0.08;
      camera.lookAt(midX, 1.8, 0);

      // Camera Shake
      if (eng.cameraShake > 0) {
        camera.position.x += (Math.random() - 0.5) * eng.cameraShake * 0.05;
        camera.position.y += (Math.random() - 0.5) * eng.cameraShake * 0.05;
        eng.cameraShake *= 0.85;
      }

      renderer.render(scene, camera);
    };

    gameLoop();

    // Round Timer Interval (1 sec)
    const timerInterval = setInterval(() => {
      if (engineRef.current.roundActive) {
        setRoundTime(t => {
          if (t <= 1) {
            executeRoundEnd('timeout');
            return 0;
          }
          return t - 1;
        });
      }
    }, 1000);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      clearInterval(timerInterval);
      cancelAnimationFrame(animId);
      if (mount && renderer.domElement && mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [p1Char, p2Char, selectedArena, gameMode, aiDifficulty, startRoundCountdown, executeRoundEnd, onUpdateStats]);

  // Restart Match
  const handleRestartMatch = () => {
    sound.playButton();
    engineRef.current.p1RoundsWon = 0;
    engineRef.current.p2RoundsWon = 0;
    engineRef.current.currentRound = 1;
    setP1RoundsWon(0);
    setP2RoundsWon(0);
    setIsMatchOver(false);
    setMatchWinner(null);
    startRoundCountdown(1);
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 animate-in fade-in pb-12 select-none">
      
      {/* Top Banner & Control Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950/70 to-slate-950 border border-cyan-500/40 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-pink-600 p-[2px] flex items-center justify-center shadow-lg shadow-cyan-500/20">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-cyan-400">
              <Swords className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-arcade text-sm sm:text-base text-white">
                CYBER BRAWL 3D
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-pink-500/20 text-pink-300 border border-pink-500/40">
                THREE.JS ARENA
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">
              3D Polygonal Fighting Simulator • 3 Rounds Match • 100% Super EX
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onExit && (
            <button
              onClick={() => { sound.playButton(); onExit(); }}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition active:scale-95"
            >
              ← Back to Lobby
            </button>
          )}
          <button
            onClick={() => { sound.playButton(); setIsCharSelectOpen(true); }}
            className="px-3.5 py-1.5 rounded-xl bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Select Fighters</span>
          </button>
          <button
            onClick={handleRestartMatch}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            title="Restart 3D Match"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3D Canvas Stage Container */}
      <div className={`relative w-full max-w-[880px] mx-auto bg-black rounded-3xl overflow-hidden border-2 border-cyan-500/40 shadow-2xl h-[380px] sm:h-[480px] ${
        isSuperCinematic ? 'animate-pulse ring-4 ring-pink-500' : ''
      }`}>
        
        {/* Three.js Canvas Mount */}
        <div ref={mountRef} className="w-full h-full block cursor-grab active:cursor-grabbing" />

        {/* Cyber Brawl 3D HUD: Health, Meter, Rounds, Timer */}
        <div className="absolute top-0 inset-x-0 p-3 sm:p-5 pointer-events-none select-none">
          <div className="flex items-start justify-between gap-3">
            
            {/* Player 1 HUD */}
            <div className="flex-1 max-w-[42%] space-y-1">
              <div className="flex items-center justify-between text-xs font-arcade">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="text-base">{p1Char.avatar}</span>
                  <span style={{ color: p1Char.accentColor }}>{p1Char.name}</span>
                </div>
                <div className="flex items-center gap-1">
                  {/* Round Win Gems (3 Rounds) */}
                  <span className={`w-2.5 h-2.5 rounded-full ${p1RoundsWon >= 1 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                  <span className={`w-2.5 h-2.5 rounded-full ${p1RoundsWon >= 2 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                  <span className={`w-2.5 h-2.5 rounded-full ${p1RoundsWon >= 3 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                  <span className="ml-1 text-slate-300 font-mono text-[11px]">{p1Hp}%</span>
                </div>
              </div>

              {/* Health Bar */}
              <div className="w-full h-4 sm:h-5 bg-slate-950 rounded-lg p-0.5 border border-cyan-500/50 overflow-hidden shadow-inner">
                <div
                  className="h-full rounded transition-all duration-150"
                  style={{ 
                    width: `${p1Hp}%`,
                    background: p1Hp > 30 ? `linear-gradient(to right, ${p1Char.color}, ${p1Char.accentColor})` : 'linear-gradient(to right, #ef4444, #f87171)'
                  }}
                />
              </div>

              {/* EX Super Meter */}
              <div className="flex items-center gap-1.5 pt-0.5">
                <span className="text-[9px] font-mono font-bold text-amber-400">EX</span>
                <div className="flex-1 h-2 bg-slate-950 rounded p-[1px] border border-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded transition-all duration-100 ${
                      p1Meter >= 100 
                        ? 'bg-gradient-to-r from-amber-400 via-pink-500 to-cyan-400 animate-pulse' 
                        : 'bg-gradient-to-r from-cyan-600 to-blue-500'
                    }`}
                    style={{ width: `${p1Meter}%` }}
                  />
                </div>
                {p1Meter >= 100 && (
                  <span className="text-[9px] font-mono font-bold text-pink-400 animate-bounce">
                    MAX [V]
                  </span>
                )}
              </div>
            </div>

            {/* Center: Round Timer */}
            <div className="flex flex-col items-center shrink-0">
              <div className="w-12 h-12 rounded-2xl bg-slate-950/90 border border-amber-500/50 flex flex-col items-center justify-center shadow-lg shadow-amber-500/20">
                <span className="font-arcade text-lg text-amber-300">
                  {roundTime}
                </span>
              </div>
              <span className="text-[10px] font-mono text-amber-400 font-bold mt-0.5">
                ROUND {roundNumber}/3
              </span>
            </div>

            {/* Player 2 / CPU HUD */}
            <div className="flex-1 max-w-[42%] space-y-1">
              <div className="flex items-center justify-between text-xs font-arcade">
                <div className="flex items-center gap-1">
                  <span className="text-slate-300 font-mono text-[11px]">{p2Hp}%</span>
                  <span className={`w-2.5 h-2.5 rounded-full ${p2RoundsWon >= 1 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                  <span className={`w-2.5 h-2.5 rounded-full ${p2RoundsWon >= 2 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                  <span className={`w-2.5 h-2.5 rounded-full ${p2RoundsWon >= 3 ? 'bg-amber-400 shadow-md shadow-amber-400/80 ring-1 ring-amber-300' : 'bg-slate-800 border border-slate-700'}`} />
                </div>
                <div className="flex items-center gap-1.5 truncate">
                  <span style={{ color: p2Char.accentColor }}>{p2Char.name}</span>
                  <span className="text-base">{p2Char.avatar}</span>
                </div>
              </div>

              {/* Health Bar */}
              <div className="w-full h-4 sm:h-5 bg-slate-950 rounded-lg p-0.5 border border-pink-500/50 overflow-hidden shadow-inner">
                <div
                  className="h-full rounded transition-all duration-150 ml-auto"
                  style={{ 
                    width: `${p2Hp}%`,
                    background: p2Hp > 30 ? `linear-gradient(to left, ${p2Char.color}, ${p2Char.accentColor})` : 'linear-gradient(to left, #ef4444, #f87171)'
                  }}
                />
              </div>

              {/* EX Super Meter */}
              <div className="flex items-center gap-1.5 pt-0.5">
                {p2Meter >= 100 && (
                  <span className="text-[9px] font-mono font-bold text-pink-400 animate-bounce">
                    MAX
                  </span>
                )}
                <div className="flex-1 h-2 bg-slate-950 rounded p-[1px] border border-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded transition-all duration-100 ml-auto ${
                      p2Meter >= 100 
                        ? 'bg-gradient-to-r from-pink-500 via-amber-400 to-rose-400 animate-pulse' 
                        : 'bg-gradient-to-l from-pink-600 to-rose-500'
                    }`}
                    style={{ width: `${p2Meter}%` }}
                  />
                </div>
                <span className="text-[9px] font-mono font-bold text-amber-400">EX</span>
              </div>
            </div>

          </div>
        </div>

        {/* Dynamic Combo Banner */}
        {comboText && (
          <div className={`absolute top-20 z-20 pointer-events-none animate-in zoom-in-75 duration-100 ${
            comboText.side === 'left' ? 'left-6' : 'right-6 text-right'
          }`}>
            <span className="font-arcade text-lg sm:text-xl text-amber-300 drop-shadow-[0_2px_10px_rgba(245,158,11,0.6)]">
              {comboText.text}
            </span>
          </div>
        )}

        {/* Announcement Overlay (ROUND 1, FIGHT, K.O.) */}
        {announcement && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
            <div className="px-8 py-4 bg-slate-950/90 border-y-2 border-amber-400 shadow-2xl shadow-amber-500/30 animate-in zoom-in-75 duration-150 text-center">
              <h3 className="font-arcade text-2xl sm:text-4xl text-amber-300 glow-yellow tracking-widest">
                {announcement}
              </h3>
            </div>
          </div>
        )}

        {/* Match Completed Screen - Required: in the screen will say (____ won!) */}
        {isMatchOver && matchWinner && (
          <div className="absolute inset-0 z-40 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4 animate-in fade-in">
            <Trophy className="w-16 h-16 text-amber-400 animate-bounce" />
            
            <div className="space-y-2">
              <span className="text-xs uppercase tracking-widest font-mono text-amber-400/90 font-bold bg-amber-400/10 px-3 py-1 rounded-full border border-amber-400/30">
                MATCH OVER • 3 ROUNDS PLAYED
              </span>
              <h3 className="font-arcade text-3xl sm:text-5xl text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-pink-400 to-cyan-300 drop-shadow-[0_2px_15px_rgba(245,158,11,0.6)] py-1">
                ({matchWinner.name} won!)
              </h3>
            </div>

            <p className="text-sm text-slate-300 font-mono max-w-md bg-slate-900/80 px-4 py-2 rounded-xl border border-slate-800">
              Won the most rounds ({p1RoundsWon} - {p2RoundsWon}) across all 3 rounds in {selectedArena.name}!
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={handleRestartMatch}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-cyan-500/30 transition active:scale-95 flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Rematch 3D
              </button>
              <button
                onClick={() => setIsCharSelectOpen(true)}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition active:scale-95"
              >
                Change Fighters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Mobile & Desktop Combat Controls */}
      <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-3xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2">
            <span className="font-bold text-cyan-400">Controls:</span>
            <span className="text-slate-400 hidden sm:inline">
              Move: A/D • Jump: W/Space • Jab: F • Kick: G • Special: H • Super EX: V • Guard: B
            </span>
          </div>
          <span className="text-[11px] text-amber-400 font-bold">
            Virtual Touch Controls (Ready for Mobile & PC):
          </span>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {/* Movement */}
          <button
            onMouseDown={() => { engineRef.current.keys.a = true; }}
            onMouseUp={() => { engineRef.current.keys.a = false; }}
            onTouchStart={() => { engineRef.current.keys.a = true; }}
            onTouchEnd={() => { engineRef.current.keys.a = false; }}
            className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-cyan-600 text-white font-bold text-xs font-mono transition"
          >
            ← Move
          </button>
          <button
            onMouseDown={() => { engineRef.current.keys.d = true; }}
            onMouseUp={() => { engineRef.current.keys.d = false; }}
            onTouchStart={() => { engineRef.current.keys.d = true; }}
            onTouchEnd={() => { engineRef.current.keys.d = false; }}
            className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-cyan-600 text-white font-bold text-xs font-mono transition"
          >
            Move →
          </button>
          <button
            onClick={() => {
              engineRef.current.keys.w = true;
              setTimeout(() => { engineRef.current.keys.w = false; }, 100);
            }}
            className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-cyan-600 text-cyan-300 font-bold text-xs font-mono transition"
          >
            ↑ Jump
          </button>

          {/* Combat Moves */}
          <button
            onClick={() => {
              engineRef.current.keys.f = true;
              setTimeout(() => { engineRef.current.keys.f = false; }, 80);
            }}
            className="py-2.5 px-2 rounded-xl bg-cyan-950 hover:bg-cyan-900 active:bg-cyan-600 border border-cyan-500/40 text-cyan-300 font-bold text-xs font-mono transition"
          >
            👊 Jab (F)
          </button>
          <button
            onClick={() => {
              engineRef.current.keys.g = true;
              setTimeout(() => { engineRef.current.keys.g = false; }, 80);
            }}
            className="py-2.5 px-2 rounded-xl bg-pink-950 hover:bg-pink-900 active:bg-pink-600 border border-pink-500/40 text-pink-300 font-bold text-xs font-mono transition"
          >
            🦶 Kick (G)
          </button>
          <button
            onClick={() => {
              engineRef.current.keys.h = true;
              setTimeout(() => { engineRef.current.keys.h = false; }, 80);
            }}
            className="py-2.5 px-2 rounded-xl bg-amber-950 hover:bg-amber-900 active:bg-amber-600 border border-amber-500/40 text-amber-300 font-bold text-xs font-mono transition"
          >
            ✦ Special (H)
          </button>
          <button
            onClick={() => {
              engineRef.current.keys.v = true;
              setTimeout(() => { engineRef.current.keys.v = false; }, 80);
            }}
            className={`py-2.5 px-2 rounded-xl font-bold text-xs font-mono transition ${
              p1Meter >= 100 
                ? 'bg-gradient-to-r from-pink-500 to-amber-400 text-slate-950 shadow-lg shadow-pink-500/40 animate-pulse' 
                : 'bg-slate-950 border border-slate-800 text-slate-500'
            }`}
          >
            ⚡ Super (V)
          </button>
          <button
            onMouseDown={() => { engineRef.current.keys.b = true; }}
            onMouseUp={() => { engineRef.current.keys.b = false; }}
            onTouchStart={() => { engineRef.current.keys.b = true; }}
            onTouchEnd={() => { engineRef.current.keys.b = false; }}
            className="py-2.5 px-2 rounded-xl bg-blue-950 hover:bg-blue-900 active:bg-blue-600 border border-blue-500/40 text-blue-300 font-bold text-xs font-mono transition"
          >
            🛡️ Guard (B)
          </button>
        </div>
      </div>

      {/* Character Selection Modal */}
      {isCharSelectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-3xl bg-slate-900 border border-cyan-500/60 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                  <Swords className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-arcade text-base sm:text-lg text-white">SELECT 3D FIGHTERS</h3>
                  <p className="text-xs text-slate-400 font-mono">Choose your champion, opponent, and battle arena</p>
                </div>
              </div>
              <button
                onClick={() => setIsCharSelectOpen(false)}
                className="text-slate-400 hover:text-white font-mono text-xl"
              >
                ✕
              </button>
            </div>

            {/* Mode & Difficulty */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1.5 uppercase">Match Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { sound.playButton(); setGameMode('ai'); }}
                    className={`p-2.5 rounded-xl border text-xs font-bold font-mono flex items-center justify-center gap-2 transition ${
                      gameMode === 'ai' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Bot className="w-4 h-4" />
                    vs AI Bot
                  </button>
                  <button
                    onClick={() => { sound.playButton(); setGameMode('local'); }}
                    className={`p-2.5 rounded-xl border text-xs font-bold font-mono flex items-center justify-center gap-2 transition ${
                      gameMode === 'local' ? 'bg-pink-500/20 border-pink-400 text-pink-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    2-Player Local
                  </button>
                </div>
              </div>

              {gameMode === 'ai' && (
                <div>
                  <label className="block text-xs font-mono text-slate-400 mb-1.5 uppercase">AI Difficulty</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['easy', 'medium', 'hard'] as const).map(diff => (
                      <button
                        key={diff}
                        onClick={() => { sound.playButton(); setAiDifficulty(diff); }}
                        className={`p-2 rounded-xl border text-xs font-bold capitalize font-mono transition ${
                          aiDifficulty === diff ? 'bg-amber-500/20 border-amber-400 text-amber-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Player 1 Character Selection */}
            <div>
              <label className="block text-xs font-mono text-cyan-400 mb-2 uppercase font-bold">
                Player 1: Select Your Champion
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {FIGHTER_CHARACTERS.map(char => (
                  <div
                    key={char.id}
                    onClick={() => { sound.playButton(); setP1Char(char); }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                      p1Char.id === char.id 
                        ? 'bg-slate-800 border-cyan-400 shadow-lg shadow-cyan-500/20 scale-105' 
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-3xl text-center mb-1.5">{char.avatar}</div>
                    <div className="font-arcade text-xs text-white text-center">{char.name}</div>
                    <div className="text-[10px] text-slate-400 text-center font-mono">{char.title}</div>
                    <div className="mt-2 space-y-1 text-[9px] font-mono">
                      <div className="flex justify-between text-slate-400">
                        <span>SPD</span>
                        <span className="text-cyan-300">{char.speed}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>PWR</span>
                        <span className="text-pink-300">{char.power}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Player 2 / Opponent Character Selection */}
            <div>
              <label className="block text-xs font-mono text-pink-400 mb-2 uppercase font-bold">
                {gameMode === 'local' ? 'Player 2: Select Champion' : 'CPU Opponent Champion'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {FIGHTER_CHARACTERS.map(char => (
                  <div
                    key={char.id}
                    onClick={() => { sound.playButton(); setP2Char(char); }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                      p2Char.id === char.id 
                        ? 'bg-slate-800 border-pink-400 shadow-lg shadow-pink-500/20 scale-105' 
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-3xl text-center mb-1.5">{char.avatar}</div>
                    <div className="font-arcade text-xs text-white text-center">{char.name}</div>
                    <div className="text-[10px] text-slate-400 text-center font-mono">{char.title}</div>
                    <div className="mt-2 space-y-1 text-[9px] font-mono">
                      <div className="flex justify-between text-slate-400">
                        <span>SPD</span>
                        <span className="text-cyan-300">{char.speed}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>PWR</span>
                        <span className="text-pink-300">{char.power}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Battle Arena Selector */}
            <div>
              <label className="block text-xs font-mono text-slate-400 mb-2 uppercase">Select 3D Arena</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {FIGHTER_ARENAS.map(arena => (
                  <button
                    key={arena.id}
                    onClick={() => { sound.playButton(); setSelectedArena(arena); }}
                    className={`p-3 rounded-2xl border text-left font-mono text-xs transition ${
                      selectedArena.id === arena.id ? 'bg-slate-800 border-amber-400 text-amber-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="font-bold">{arena.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button
                onClick={() => {
                  sound.playFightSound();
                  setIsCharSelectOpen(false);
                  handleRestartMatch();
                }}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 via-pink-500 to-amber-400 hover:from-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-cyan-500/25 transition active:scale-95 flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                Start 3D Clash
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
