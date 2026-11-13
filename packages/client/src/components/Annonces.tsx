/**
 * Annonces (ce que le plateau ne dit pas de lui-même) et avis du serveur.
 *
 * Elles ont une **place réservée** à la table : dans la colonne de droite en
 * 16:9, dans une bande fixe entre les sièges et le plateau au téléphone. Elles
 * tombaient du haut de l'écran, sur le siège d'en face (jusqu'à 168 × 40 px
 * sur le panneau du haut, 219 relevés sur 250 en 1920) et sur le bouton du son.
 */

import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';

import { ANNOUNCEMENT_MS, NOTICE_MS, SPRING } from '../anim/tokens.js';
import { campAtSeat, useStore, type Announcement, type Notice } from '../lib/store.js';

/** Au téléphone, tout s'empile dans la même case : la bande ne déborde jamais. */
const STACK = 'grid items-center [&>*]:col-start-1 [&>*]:row-start-1';

/**
 * La place des annonces à la table. `compact` : une seule ligne, la dernière
 * nouvelle, dans une bande de hauteur fixe.
 */
export function AnnouncementSlot({ compact }: { compact: boolean }) {
  return (
    <div
      className={`lutom-annonces pointer-events-none overflow-hidden ${compact ? `h-10 ${STACK}` : 'flex h-[8.5rem] flex-col items-stretch justify-start gap-1.5'}`}
      aria-live="polite"
    >
      <Announcements compact={compact} />
      <Notices compact={compact} />
    </div>
  );
}

export function Notices({ compact = false }: { compact?: boolean }) {
  const notices = useStore((state) => state.notices);
  const dismiss = useStore((state) => state.dismissNotice);
  return (
    <div className={compact ? STACK : 'flex flex-col items-center gap-2'}>
      <AnimatePresence initial={false}>
        {(compact ? notices.slice(-1) : notices).map((notice) => (
          <NoticeCard key={notice.id} notice={notice} compact={compact} onDone={() => dismiss(notice.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function NoticeCard({
  notice,
  compact,
  onDone,
}: {
  notice: Notice;
  compact: boolean;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDone, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <motion.div
      layout={!compact}
      initial={{ y: compact ? 0 : -16, opacity: 0, scale: 0.96 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: compact ? 0 : -8, opacity: 0, scale: 0.96 }}
      transition={SPRING.badge}
      data-annonce=""
      className={`pointer-events-auto rounded-xl text-sm font-semibold ${compact ? 'truncate px-3 py-2 text-xs' : 'px-4 py-2.5'}`}
      style={{
        background: notice.tone === 'error' ? 'var(--danger)' : 'var(--color-ardoise-700)',
        color: notice.tone === 'error' ? '#fff' : 'var(--ink-hi)',
        boxShadow: 'var(--lift-3)',
      }}
      role="status"
    >
      {notice.message}
    </motion.div>
  );
}

export function Announcements({ compact = false }: { compact?: boolean }) {
  const announcements = useStore((state) => state.announcements);
  const dismiss = useStore((state) => state.dismissAnnouncement);
  return (
    <div className={compact ? STACK : 'flex flex-col items-center gap-2'}>
      <AnimatePresence initial={false}>
        {(compact ? announcements.slice(-1) : announcements).map((announcement) => (
          <AnnouncementCard
            key={announcement.id}
            compact={compact}
            announcement={announcement}
            onDone={() => dismiss(announcement.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

function AnnouncementCard({
  announcement,
  compact,
  onDone,
}: {
  announcement: Announcement;
  compact: boolean;
  onDone: () => void;
}) {
  const game = useStore((state) => state.game);
  useEffect(() => {
    const timer = setTimeout(onDone, ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  const camp = announcement.seat === null ? null : campAtSeat(game, announcement.seat);
  const accent =
    announcement.tone === 'bad'
      ? 'var(--danger)'
      : announcement.tone === 'good'
        ? 'var(--good)'
        : 'var(--laiton)';

  return (
    <motion.div
      layout={!compact}
      initial={{ y: compact ? 0 : -18, opacity: 0, scale: 0.94 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: compact ? 0 : -12, opacity: 0, scale: 0.94 }}
      transition={SPRING.badge}
      data-annonce=""
      className={`flex min-w-0 items-center gap-3 rounded-2xl ${compact ? 'px-3 py-2' : 'px-4 py-2.5'}`}
      style={{
        background: 'var(--color-ardoise-800)',
        boxShadow: `var(--lift-3), inset 0 0 0 1px ${camp?.color ?? accent}`,
      }}
      role="status"
    >
      {camp !== null && (
        <span
          className="lacquer size-4 shrink-0"
          style={{ background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})` }}
        />
      )}
      <span className="shrink-0 text-sm font-bold whitespace-nowrap" style={{ color: accent }}>
        {announcement.text}
      </span>
      {announcement.detail !== null && (
        <span className="truncate text-xs" style={{ color: 'var(--ink-lo)' }}>
          {announcement.detail}
        </span>
      )}
    </motion.div>
  );
}
