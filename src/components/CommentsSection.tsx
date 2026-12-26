import React, { useState, useEffect, useMemo } from 'react';
import { MessageSquare, Send, Trash2, LogIn } from 'lucide-react';
import { UserProfile } from '../types';
import {
  CommentDoc,
  GameCommentTag,
  subscribeAuthState,
  subscribeComments,
  postComment,
  deleteComment,
} from '../lib/firebase';
import { sound } from '../services/audio';

interface CommentsSectionProps {
  userProfile: UserProfile;
  onOpenLogin: () => void;
  onShowToast?: (message: string) => void;
}

const TAG_OPTIONS: Array<{ id: GameCommentTag; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'tictactoe', label: 'Tic-Tac-Toe' },
  { id: 'fighter', label: 'Cyber Brawl' },
  { id: 'floorislava', label: 'Floor is Lava' },
  { id: 'chutesandladders', label: 'Chutes & Ladders' },
  { id: 'fighter3d', label: 'Cyber Clash 3D' },
  { id: 'education', label: 'BrainQuest' },
  { id: 'gamemaker', label: 'Game Maker' },
];

const getTagLabel = (tag: GameCommentTag): string => {
  return TAG_OPTIONS.find(t => t.id === tag)?.label || 'General';
};

const formatRelativeTime = (comment: CommentDoc): string => {
  if (!comment.createdAt || typeof comment.createdAt.toMillis !== 'function') {
    return 'Just now';
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - comment.createdAt.toMillis()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(comment.createdAt.toMillis()).toLocaleDateString();
};

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  userProfile,
  onOpenLogin,
  onShowToast,
}) => {
  const [comments, setComments] = useState<CommentDoc[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUid, setCurrentUid] = useState<string | null>(null);
  const [isVerifiedAuth, setIsVerifiedAuth] = useState(false);
  const [text, setText] = useState('');
  const [gameTag, setGameTag] = useState<GameCommentTag>('general');
  const [filterTag, setFilterTag] = useState<'all' | GameCommentTag>('all');
  const [isPosting, setIsPosting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = subscribeAuthState(user => {
      setCurrentUid(user?.uid || null);
      setIsVerifiedAuth(Boolean(user && user.emailVerified));
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const unsub = subscribeComments(
      list => {
        setComments(list);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filteredComments = useMemo(() => {
    if (filterTag === 'all') return comments;
    return comments.filter(c => c.gameTag === filterTag);
  }, [comments, filterTag]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isVerifiedAuth) {
      onOpenLogin();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setErrorMsg('Write a message before posting.');
      return;
    }

    setIsPosting(true);
    try {
      await postComment({
        text: trimmed,
        gameTag,
        authorName: userProfile.name || 'Player',
        authorAvatar: userProfile.avatar || '🎮',
      });
      setText('');
      sound.playWin();
      onShowToast?.('Comment posted!');
    } catch (err: any) {
      let friendly = 'Could not post comment right now. Please try again.';
      if (err?.message && !err.message.startsWith('{')) {
        friendly = err.message;
      }
      setErrorMsg(friendly);
      sound.playBlock();
    } finally {
      setIsPosting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setDeletingId(commentId);
    try {
      await deleteComment(commentId);
      sound.playButton();
      onShowToast?.('Comment deleted.');
    } catch {
      setErrorMsg('Could not delete that comment.');
      sound.playBlock();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="comments"
      aria-label="Community Comments"
      className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 pb-10 pt-2"
    >
      <div className="rounded-3xl bg-slate-900/80 border border-cyan-500/30 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/90 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-arcade text-sm sm:text-base text-white">
                COMMUNITY COMMENTS
              </h2>
              <p className="text-xs text-slate-400 font-mono">
                Share high scores, game feedback, or say hi to Ayan Games players
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-300">
            {comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}
          </span>
        </div>

        {/* Composer */}
        {isVerifiedAuth ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono">
                <span className="text-lg">{userProfile.avatar || '🎮'}</span>
                <span>
                  Posting as <strong className="text-white">{userProfile.name}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="comment-game-tag" className="text-[11px] font-mono text-slate-400">
                  Topic:
                </label>
                <select
                  id="comment-game-tag"
                  value={gameTag}
                  onChange={e => setGameTag(e.target.value as GameCommentTag)}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-200 focus:border-cyan-400 outline-none"
                >
                  {TAG_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              value={text}
              onChange={e => {
                setText(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              maxLength={500}
              rows={3}
              placeholder="Write a comment about your favorite game, match, or idea..."
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 focus:border-cyan-400 text-sm text-white placeholder:text-slate-500 outline-none transition resize-y"
            />

            {errorMsg && (
              <p className="text-xs font-mono text-rose-400">{errorMsg}</p>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-slate-500">
                {text.length}/500 characters
              </span>
              <button
                type="submit"
                disabled={isPosting || !text.trim()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-40 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-cyan-500/20 transition active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                {isPosting ? 'Posting...' : 'Post Comment'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-300">
              Sign in with Google to leave a comment and join the conversation.
            </p>
            <button
              type="button"
              onClick={() => {
                sound.playButton();
                onOpenLogin();
              }}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition active:scale-95"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In to Comment
            </button>
          </div>
        )}

        {/* Topic Filter */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setFilterTag('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
              filterTag === 'all'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            All Topics
          </button>
          {TAG_OPTIONS.map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterTag(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                filterTag === opt.id
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Comments List */}
        {isLoading ? (
          <div className="py-8 text-center text-xs font-mono text-slate-400">
            Loading comments...
          </div>
        ) : filteredComments.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400 font-mono">
            {filterTag === 'all'
              ? 'No comments yet. Be the first to say hello!'
              : `No comments under ${getTagLabel(filterTag)} yet.`}
          </div>
        ) : (
          <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {filteredComments.map(comment => {
              const isAuthor = Boolean(currentUid && comment.authorUid === currentUid);
              return (
                <article
                  key={comment.id}
                  className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 hover:border-slate-700 transition space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-base shrink-0">
                        {comment.authorAvatar || '🎮'}
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white">
                          {comment.authorName}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-300">
                          {getTagLabel(comment.gameTag)}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {formatRelativeTime(comment)}
                        </span>
                      </div>
                    </div>
                    {isAuthor && (
                      <button
                        type="button"
                        onClick={() => handleDelete(comment.id)}
                        disabled={deletingId === comment.id}
                        title="Delete your comment"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap break-words pl-10">
                    {comment.text}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
