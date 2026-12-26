import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  GraduationCap, Brain, Calculator, Atom, Code2, 
  Globe, Trophy, CheckCircle2, XCircle, ArrowRight, RotateCcw, Sparkles 
} from 'lucide-react';
import { sound } from '../../services/audio';

interface Question {
  id: number;
  category: 'math' | 'science' | 'code' | 'geo';
  question: string;
  options: string[];
  correct: number;
  explanation: string;
}

const QUESTIONS: Question[] = [
  // Math
  {
    id: 1,
    category: 'math',
    question: 'What is 15 × 12 - 30?',
    options: ['120', '150', '160', '180'],
    correct: 1,
    explanation: '15 × 12 = 180, and 180 - 30 = 150.',
  },
  {
    id: 2,
    category: 'math',
    question: 'If a triangle has angles of 45° and 85°, what is the third angle?',
    options: ['40°', '50°', '60°', '70°'],
    correct: 1,
    explanation: 'The sum of angles in a triangle is 180°. 180 - (45 + 85) = 50°.',
  },
  {
    id: 3,
    category: 'math',
    question: 'What is the square root of 256?',
    options: ['14', '16', '18', '24'],
    correct: 1,
    explanation: '16 × 16 = 256.',
  },
  // Science
  {
    id: 4,
    category: 'science',
    question: 'Which planet in our solar system has the most extensive ring system?',
    options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
    correct: 1,
    explanation: 'Saturn has the most prominent and extensive planetary ring system.',
  },
  {
    id: 5,
    category: 'science',
    question: 'What is the powerhouse of the cell responsible for ATP production?',
    options: ['Nucleus', 'Mitochondria', 'Ribosome', 'Endoplasmic Reticulum'],
    correct: 1,
    explanation: 'Mitochondria generate most of the chemical energy needed by the cell (ATP).',
  },
  {
    id: 6,
    category: 'science',
    question: 'What is the atomic number of Carbon?',
    options: ['4', '6', '8', '12'],
    correct: 1,
    explanation: 'Carbon has 6 protons, giving it atomic number 6.',
  },
  // Coding
  {
    id: 7,
    category: 'code',
    question: 'In computer science, what is the time complexity of searching in a balanced Binary Search Tree?',
    options: ['O(1)', 'O(n)', 'O(log n)', 'O(n²)'],
    correct: 2,
    explanation: 'Balanced BST divides the search space in half each step: O(log n).',
  },
  {
    id: 8,
    category: 'code',
    question: 'Which data structure follows the First-In, First-Out (FIFO) principle?',
    options: ['Stack', 'Queue', 'Tree', 'Graph'],
    correct: 1,
    explanation: 'A Queue processes items in the exact order they arrive (FIFO).',
  },
  {
    id: 9,
    category: 'code',
    question: 'What does "HTML" stand for?',
    options: [
      'Hyper Text Markup Language',
      'High Transfer Machine Learning',
      'Hyperlink Technology Modern Loop',
      'Home Tool Markup Logic'
    ],
    correct: 0,
    explanation: 'HTML stands for Hyper Text Markup Language.',
  },
  // Geography
  {
    id: 10,
    category: 'geo',
    question: 'What is the capital city of Japan?',
    options: ['Kyoto', 'Osaka', 'Tokyo', 'Sapporo'],
    correct: 2,
    explanation: 'Tokyo is the capital and most populous city of Japan.',
  },
  {
    id: 11,
    category: 'geo',
    question: 'Which is the longest river in the world?',
    options: ['Amazon River', 'Nile River', 'Yangtze River', 'Mississippi River'],
    correct: 1,
    explanation: 'The Nile River is widely considered the longest river at approximately 6,650 km.',
  },
];

export interface EducationAppProps {
  userProfile?: any;
  onBack?: () => void;
}

export const EducationApp: React.FC<EducationAppProps> = ({ userProfile, onBack }) => {
  const [activeCategory, setActiveCategory] = useState<'all' | 'math' | 'science' | 'code' | 'geo'>('all');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [isFinished, setIsFinished] = useState(false);

  const filteredQuestions = activeCategory === 'all' 
    ? QUESTIONS 
    : QUESTIONS.filter(q => q.category === activeCategory);

  const q = filteredQuestions[currentIdx] || filteredQuestions[0];

  const handleSelectOption = (idx: number) => {
    if (isAnswered) return;
    setSelectedAnswer(idx);
    setIsAnswered(true);

    if (idx === q.correct) {
      sound.playWin();
      setScore(s => s + 100 + streak * 20);
      setStreak(st => st + 1);
    } else {
      sound.playBlock();
      setStreak(0);
    }
  };

  const handleNext = () => {
    sound.playMove();
    if (currentIdx + 1 < filteredQuestions.length) {
      setCurrentIdx(i => i + 1);
      setSelectedAnswer(null);
      setIsAnswered(false);
    } else {
      setIsFinished(true);
      sound.playWin();
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
    }
  };

  const handleRestart = () => {
    sound.playButton();
    setCurrentIdx(0);
    setScore(0);
    setStreak(0);
    setSelectedAnswer(null);
    setIsAnswered(false);
    setIsFinished(false);
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in pb-12">
      {/* Header Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-emerald-950 via-slate-900 to-cyan-950 border border-emerald-500/40 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-arcade text-base sm:text-lg text-white">BRAINQUEST ACADEMY</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                UNLOCKED
              </span>
            </div>
            <p className="text-xs text-slate-300 font-sans">
              Interactive STEM & Logic Speed Arena — Test your knowledge and level up your mind!
            </p>
          </div>
        </div>

        {/* Live Score Counter & Optional Back Button */}
        <div className="flex items-center gap-4 sm:gap-6 font-mono text-center">
          <div>
            <span className="text-[10px] text-slate-400 block uppercase">Score</span>
            <span className="text-base font-bold text-emerald-400">{score} PTS</span>
          </div>
          <div className="w-[1px] h-8 bg-slate-800" />
          <div>
            <span className="text-[10px] text-slate-400 block uppercase">Streak</span>
            <span className="text-base font-bold text-amber-400">🔥 {streak}x</span>
          </div>
          {onBack && (
            <button
              onClick={() => { sound.playButton(); onBack(); }}
              className="ml-2 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-sans font-semibold transition active:scale-95"
            >
              ← Back to Lobby
            </button>
          )}
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-900/80 rounded-2xl border border-slate-800">
        {[
          { id: 'all', label: 'All Subjects', icon: Brain },
          { id: 'math', label: 'Math Speed', icon: Calculator },
          { id: 'science', label: 'Science & Cosmos', icon: Atom },
          { id: 'code', label: 'Coding & Logic', icon: Code2 },
          { id: 'geo', label: 'World Knowledge', icon: Globe },
        ].map((cat) => {
          const Icon = cat.icon;
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => {
                sound.playButton();
                setActiveCategory(cat.id as any);
                setCurrentIdx(0);
                setSelectedAnswer(null);
                setIsAnswered(false);
                setIsFinished(false);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-mono transition ${
                isActive
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Quiz Card */}
      {!isFinished ? (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-emerald-500/30 shadow-2xl space-y-6">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400 border-b border-slate-800 pb-3">
            <span>QUESTION {currentIdx + 1} OF {filteredQuestions.length}</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 uppercase">
              {q.category}
            </span>
          </div>

          <h3 className="font-sans font-bold text-lg sm:text-xl text-white leading-relaxed">
            {q.question}
          </h3>

          {/* Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {q.options.map((opt, idx) => {
              let btnStyle = 'bg-slate-950 border-slate-800 hover:border-emerald-500/50 text-slate-200';
              if (isAnswered) {
                if (idx === q.correct) {
                  btnStyle = 'bg-emerald-950/80 border-2 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-500/20 font-bold';
                } else if (idx === selectedAnswer) {
                  btnStyle = 'bg-rose-950/80 border-2 border-rose-400 text-rose-300';
                } else {
                  btnStyle = 'bg-slate-950 border-slate-800 opacity-40 text-slate-500';
                }
              }

              return (
                <button
                  key={idx}
                  onClick={() => handleSelectOption(idx)}
                  disabled={isAnswered}
                  className={`p-4 rounded-2xl border text-left text-sm font-medium transition-all flex items-center justify-between gap-3 ${btnStyle}`}
                >
                  <span>{opt}</span>
                  {isAnswered && idx === q.correct && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  )}
                  {isAnswered && idx === selectedAnswer && idx !== q.correct && (
                    <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Explanation & Next */}
          {isAnswered && (
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 animate-in fade-in">
              <div className="text-xs text-slate-300 font-sans leading-relaxed">
                <strong className="text-emerald-400 block mb-0.5">Explanation:</strong>
                {q.explanation}
              </div>
              <div className="flex justify-end pt-1">
                <button
                  onClick={handleNext}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition active:scale-95"
                >
                  <span>Next Question</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Quiz Finished Screen */
        <div className="p-8 sm:p-12 rounded-3xl bg-slate-900 border border-emerald-500/50 text-center space-y-4 shadow-2xl">
          <Trophy className="w-16 h-16 text-amber-400 mx-auto animate-bounce" />
          <h3 className="font-arcade text-xl sm:text-2xl text-white">QUIZ COMPLETED!</h3>
          <p className="text-sm text-slate-300">
            Great mastery of educational subjects! Your final score: <strong className="text-emerald-400 text-lg">{score} PTS</strong>
          </p>
          <div className="pt-4 flex justify-center gap-3">
            <button
              onClick={handleRestart}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-500/25 transition active:scale-95"
            >
              <RotateCcw className="w-4 h-4" />
              Play Another Quiz
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
