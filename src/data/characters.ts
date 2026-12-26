import { CharacterInfo } from '../types';

export const FIGHTER_CHARACTERS: CharacterInfo[] = [
  {
    id: 'ryuu',
    name: 'RYUU',
    title: 'Neon Shadow',
    description: 'Agile cyber-shinobi specializing in rapid strikes and plasma shurikens.',
    color: '#06b6d4', // Cyan
    accentColor: '#67e8f9',
    avatar: '🥷',
    speed: 5.5,
    power: 3.5,
    defense: 3.0,
    specialName: 'Plasma Shuriken',
    superName: 'Phantom Blade Dance',
    specialIcon: '✦',
    superIcon: '⚡',
  },
  {
    id: 'blaze',
    name: 'BLAZE',
    title: 'Infernal Fist',
    description: 'Underground brawl champion with incendiary punches and devastating knockouts.',
    color: '#f97316', // Orange/Flame
    accentColor: '#fdba74',
    avatar: '🥊',
    speed: 4.2,
    power: 5.0,
    defense: 3.5,
    specialName: 'Inferno Orb',
    superName: 'Dragon Meteor Smash',
    specialIcon: '🔥',
    superIcon: '💥',
  },
  {
    id: 'nova',
    name: 'NOVA',
    title: 'Valkyrie Mech',
    description: 'Armed with experimental hyper-light technology and particle beam cannons.',
    color: '#ec4899', // Pink / Magenta
    accentColor: '#f472b6',
    avatar: '🤖',
    speed: 4.8,
    power: 4.0,
    defense: 4.0,
    specialName: 'Photon Pulse',
    superName: 'Hyper Particle Beam',
    specialIcon: '💠',
    superIcon: '☄️',
  },
  {
    id: 'titan',
    name: 'TITAN',
    title: 'Iron Colossus',
    description: 'Heavily armored juggernaut possessing impenetrable defense and seismic power.',
    color: '#a855f7', // Purple
    accentColor: '#c084fc',
    avatar: '🦾',
    speed: 3.4,
    power: 5.2,
    defense: 5.0,
    specialName: 'Seismic Wave',
    superName: 'Cataclysmic Crash',
    specialIcon: '🗿',
    superIcon: '🌋',
  },
];

export const FIGHTER_ARENAS = [
  {
    id: 'neo_tokyo',
    name: 'Neo-Tokyo Rooftop',
    bgGradient: 'from-slate-950 via-indigo-950 to-purple-950',
    groundColor: '#1e1b4b',
    gridColor: 'rgba(99, 102, 241, 0.25)',
  },
  {
    id: 'underground',
    name: 'Cyberpunk Underground',
    bgGradient: 'from-neutral-950 via-zinc-900 to-amber-950',
    groundColor: '#1c1917',
    gridColor: 'rgba(245, 158, 11, 0.25)',
  },
  {
    id: 'synthwave',
    name: 'Synthwave Highway',
    bgGradient: 'from-violet-950 via-fuchsia-950 to-pink-950',
    groundColor: '#3b0764',
    gridColor: 'rgba(236, 72, 153, 0.3)',
  },
];
