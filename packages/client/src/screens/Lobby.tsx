/**
 * Le salon : qui joue, avec quelles règles.
 *
 * C'est l'écran qui décide de la partie. Les huit variantes y sont écrites en
 * toutes lettres, avec ce qu'elles changent réellement — pas un intitulé
 * énigmatique à cocher au hasard. L'hôte les règle ; les autres les lisent, en
 * lecture seule mais sans rien perdre de l'explication : arriver à une table
 * sans savoir à quoi on joue est le meilleur moyen de se croire volé au
 * premier coup surprenant.
 */

import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';

import { quadrantsFor, type PlayerInfo, type RoomOptions, type RoomView } from '@lutom/engine';
import { BoutonSon } from '@tombp/arcade';

import { FORMULES, formuleActive, type Formule } from '../anim/formules.js';
import { campOf, OPTION_COPY, optionBlockedBy, SPRING } from '../anim/tokens.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import {
  addBot,
  chooseSeat,
  leaveTable,
  removeBot,
  startGame,
  updateOptions,
} from '../lib/actions.js';
import { invitationLink } from '../lib/router.js';
import { selectMe, useStore } from '../lib/store.js';

/**
 * Couleurs prévues pour chaque siège, à l'effectif actuel.
 *
 * À deux joueurs le moteur choisit des quadrants opposés (R13) : afficher dès
 * le salon la couleur réellement attribuée évite la surprise du premier tour.
 * Tant que la table n'est pas viable, on montre les quatre couleurs dans
 * l'ordre, faute de mieux.
 */
function previewQuadrants(count: number): number[] {
  if (count < 2 || count > 4) return [0, 1, 2, 3];
  const assigned = quadrantsFor(count);
  return [...assigned, ...[0, 1, 2, 3].slice(assigned.length)];
}

export function Lobby({ room }: { room: RoomView }) {
  const playerId = useStore((state) => state.playerId);
  const pushNotice = useStore((state) => state.pushNotice);
  const me = selectMe({ room, playerId });
  const isHost = me?.isHost ?? false;

  const count = room.players.length;
  const quadrants = previewQuadrants(count);
  const seats = Array.from({ length: room.maxPlayers }, (_, seat) => seat);
  const canStart = count >= room.minPlayers && count <= room.maxPlayers;
  const pawnsEach = room.options.deuxChevaux ? 2 : 4;
  const active = formuleActive(room.options);

  const copyLink = async () => {
    const link = invitationLink(room.code, location.origin);
    try {
      await navigator.clipboard.writeText(link);
      pushNotice('Lien d’invitation copié');
    } catch {
      pushNotice(`Partagez le code ${room.code}`);
    }
  };

  return (
    <div className="turf relative min-h-full overflow-auto p-4 sm:p-6">
      <motion.main
        initial={{ y: 18, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={SPRING.panel}
        className="relative z-10 mx-auto flex w-[min(52rem,100%)] flex-col gap-4"
      >
        <header className="panel flex flex-wrap items-center justify-between gap-4 rounded-[26px] p-5">
          <div>
            <p
              className="text-[11px] font-bold tracking-[0.14em] uppercase"
              style={{ color: 'var(--ink-lo)' }}
            >
              Code de la table
            </p>
            <p className="tnum text-[2.6rem] leading-none font-bold tracking-[0.2em]" style={{ color: 'var(--laiton-sur-ardoise)' }}>
              {room.code}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AmbianceToggle />
            <BoutonSon />
            <button
              type="button"
              onClick={() => void copyLink()}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:brightness-125"
              style={{ background: 'rgb(4 16 12 / 0.4)', border: '1px solid var(--line-firm)' }}
            >
              Copier l’invitation
            </button>
            <button
              type="button"
              onClick={() => void leaveTable()}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:brightness-125"
              style={{ background: 'rgb(4 16 12 / 0.25)', color: 'var(--ink-mid)' }}
            >
              Quitter
            </button>
          </div>
        </header>

        <section className="panel rounded-[26px] p-5">
          <SectionTitle
            title="À la table"
            aside={`${String(count)} joueur${count > 1 ? 's' : ''} · ${String(pawnsEach)} chevaux chacun`}
          />
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {seats.map((seat) => (
              <SeatCard
                key={seat}
                seat={seat}
                quadrant={quadrants[seat] ?? seat}
                player={room.players.find((candidate) => candidate.seat === seat)}
                isMe={room.players.find((candidate) => candidate.seat === seat)?.id === playerId}
                isHost={isHost}
              />
            ))}
          </div>
        </section>

        {/* La première question n'est pas « quelles variantes ? » mais
            « combien de temps ça dure ? ». Les huit interrupteurs n'étaient
            pas huit questions égales : trois d'entre eux décidaient de la
            durée, les cinq autres du goût. Les trois formules répondent donc
            d'abord, chacune avec sa durée mesurée, et les huit restent
            entières derrière « Régler à la main ». */}
        <section className="panel rounded-[26px] p-5">
          <SectionTitle
            title="Combien de temps ?"
            aside={isHost ? 'vous décidez' : 'réglées par l’hôte'}
          />
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            {FORMULES.map((formule) => (
              <CarteFormule
                key={formule.id}
                formule={formule}
                active={active?.id === formule.id}
                editable={isHost}
                onChoose={() => void updateOptions(formule.options)}
              />
            ))}
          </div>

          <details className="mt-3">
            <summary
              className="flex min-h-11 cursor-pointer items-center text-sm font-semibold"
              style={{ color: 'var(--ink-lo)' }}
            >
              Régler à la main
              {active === null && (
                <span className="ml-2 text-xs" style={{ color: 'var(--laiton-sur-ardoise)' }}>
                  réglage libre en cours
                </span>
              )}
            </summary>
            <div className="mt-3 grid gap-2.5 lg:grid-cols-2">
              {OPTION_COPY.map((copy) => (
                <VariantToggle
                  key={copy.id}
                  id={copy.id}
                  label={copy.label}
                  hint={copy.hint}
                  options={room.options}
                  editable={isHost}
                />
              ))}
            </div>
          </details>

          {!isHost && (
            <p className="mt-3 text-xs" style={{ color: 'var(--ink-lo)' }}>
              Seul l’hôte peut modifier les variantes. Elles se figent au lancement de la
              partie.
            </p>
          )}
        </section>

        {isHost ? (
          <button
            type="button"
            onClick={() => void startGame()}
            disabled={!canStart}
            className="laiton relative overflow-hidden rounded-[22px] px-4 py-4 text-lg font-bold"
          >
            {canStart
              ? 'Lancer la partie'
              : `Il faut au moins ${String(room.minPlayers)} joueurs (${String(count)}/${String(room.maxPlayers)})`}
          </button>
        ) : (
          <p className="py-3 text-center text-sm" style={{ color: 'var(--ink-mid)' }}>
            {canStart
              ? 'Tout est prêt — l’hôte peut lancer la partie.'
              : `En attente de joueurs (${String(count)}/${String(room.maxPlayers)})`}
          </p>
        )}
      </motion.main>
    </div>
  );
}

function SectionTitle({ title, aside }: { title: string; aside?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-base font-bold tracking-tight">{title}</h2>
      {aside !== undefined && (
        <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-lo)' }}>
          {aside}
        </span>
      )}
    </div>
  );
}

function SeatCard({
  seat,
  quadrant,
  player,
  isMe,
  isHost,
}: {
  seat: number;
  quadrant: number;
  player: PlayerInfo | undefined;
  isMe: boolean;
  /** Composer la table — robots compris — revient à l'hôte seul. */
  isHost: boolean;
}) {
  const camp = campOf(quadrant);

  if (player === undefined) {
    return (
      <div className="carved flex items-center gap-2 rounded-2xl p-2">
        <button
          type="button"
          onClick={() => void chooseSeat(seat)}
          className="flex flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left text-sm font-semibold transition hover:brightness-125"
          style={{ color: 'var(--ink-lo)' }}
        >
          <span
            className="grid size-9 place-items-center rounded-full text-lg"
            style={{ border: `2px dashed ${camp.color}`, color: camp.color }}
          >
            +
          </span>
          Prendre cette place
        </button>
        {isHost && (
          <button
            type="button"
            onClick={() => void addBot(seat)}
            className="min-h-11 rounded-xl px-3 py-2 text-xs font-bold transition"
            style={{ background: 'rgb(255 244 224 / 0.08)', color: 'var(--ink-mid)' }}
            // `title` ne s'affiche qu'au survol, qui n'existe pas au doigt : le
            // libellé accessible dit donc la même chose, pour tout le monde.
            aria-label="Confier cette place à un robot"
          >
            + Robot
          </button>
        )}
      </div>
    );
  }

  return (
    <motion.div
      layout
      transition={SPRING.badge}
      className="flex items-center gap-3 rounded-2xl px-3 py-2.5"
      style={{
        background: `linear-gradient(100deg, ${camp.glow} 0%, rgb(4 16 12 / 0.3) 62%)`,
        boxShadow: isMe ? `inset 0 0 0 2px ${camp.color}` : 'inset 0 0 0 1px var(--line-soft)',
      }}
    >
      <span
        className="lacquer grid size-9 shrink-0 place-items-center text-[11px] font-bold"
        style={{
          background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
          color: camp.ink,
        }}
      >
        <span className="relative z-10">{player.name.slice(0, 2).toUpperCase()}</span>
      </span>

      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold">
          {player.name}
          {isMe && <span style={{ color: 'var(--ink-lo)' }}> (vous)</span>}
        </span>
        <span className="text-[11px] font-semibold" style={{ color: camp.color }}>
          {camp.label}
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-1.5">
        {player.isHost && <Badge tone="laiton">Hôte</Badge>}
        {player.isBot && <Badge tone="mute">Robot</Badge>}
        {player.standIn && <Badge tone="danger">Remplacé</Badge>}
        {!player.connected && !player.isBot && <Badge tone="danger">Absent</Badge>}
        {player.isBot && isHost && (
          <button
            type="button"
            onClick={() => void removeBot(seat)}
            className="grid min-h-11 min-w-11 place-items-center rounded-full text-sm transition hover:brightness-150"
            style={{ background: 'rgb(4 16 12 / 0.45)', color: 'var(--ink-mid)' }}
          >
            ×<span className="sr-only">Retirer le robot</span>
          </button>
        )}
      </span>
    </motion.div>
  );
}

/**
 * Une formule : son nom, sa durée mesurée en évidence, et ce qu'elle change.
 *
 * La durée est le chiffre qu'on cherche, donc elle est le plus gros élément de
 * la carte. C'est un bouton, pas une case à cocher : on en choisit une, et
 * choisir la suivante remplace la précédente.
 */
function CarteFormule({
  formule,
  active,
  editable,
  onChoose,
}: {
  formule: Formule;
  active: boolean;
  editable: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      disabled={!editable}
      aria-pressed={active}
      className="flex min-h-11 flex-col gap-1 rounded-2xl p-3 text-left transition"
      style={{
        cursor: editable ? 'pointer' : 'default',
        background: active ? 'rgb(232 178 58 / 0.13)' : 'rgb(4 16 12 / 0.3)',
        boxShadow: active
          ? 'inset 0 0 0 2px var(--laiton-sur-ardoise)'
          : 'inset 0 0 0 1px var(--line-soft)',
        opacity: editable || active ? 1 : 0.7,
      }}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold">{formule.nom}</span>
        <span
          className="tnum text-base font-bold"
          style={{ color: active ? 'var(--laiton-sur-ardoise)' : 'var(--ink-mid)' }}
        >
          {formule.duree}
        </span>
      </span>
      <span className="text-xs leading-snug" style={{ color: 'var(--ink-lo)' }}>
        {formule.hint}
      </span>
    </button>
  );
}

function Badge({ tone, children }: { tone: 'laiton' | 'mute' | 'danger'; children: ReactNode }) {
  const color =
    tone === 'laiton' ? 'var(--laiton-sur-ardoise)' : tone === 'danger' ? 'var(--danger)' : 'var(--ink-lo)';
  return (
    <span
      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] uppercase"
      style={{ color, background: 'rgb(4 16 12 / 0.4)' }}
    >
      {children}
    </span>
  );
}

/**
 * Une variante, sa phrase d'explication, et son interrupteur.
 *
 * L'exclusion `barrage` / `aucunSaut` (R138) se lit sans avoir à essayer :
 * l'interrupteur est grisé, et la raison s'affiche à sa place. Un refus muet
 * du serveur au moment du clic serait techniquement correct et humainement
 * désagréable.
 */
function VariantToggle({
  id,
  label,
  hint,
  options,
  editable,
}: {
  id: keyof RoomOptions;
  label: string;
  hint: string;
  options: RoomOptions;
  editable: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const checked = options[id];
  const blocked = optionBlockedBy(id, options);
  const disabled = !editable || blocked !== null;

  const toggle = () => {
    if (disabled) return;
    void updateOptions({ ...options, [id]: !checked });
  };

  return (
    <label
      /* Le survol n'existe pas au doigt : l'infobulle d'une variante grisée
         restait hors de portée de qui n'a pas de souris. Le survol est donc
         réservé à la souris, et un tap sur une variante bloquée l'ouvre —
         sans rien changer au comportement d'une variante réglable, qui
         bascule comme avant. */
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setHovered(false);
      }}
      onClick={() => setHovered((value) => (disabled ? !value : value))}
      className="relative flex gap-3 rounded-2xl p-3 transition"
      style={{
        cursor: disabled ? 'default' : 'pointer',
        background: checked ? 'rgb(232 178 58 / 0.13)' : 'rgb(4 16 12 / 0.3)',
        boxShadow: checked
          ? 'inset 0 0 0 1px rgb(232 178 58 / 0.5)'
          : 'inset 0 0 0 1px var(--line-soft)',
        opacity: blocked !== null ? 0.5 : 1,
      }}
    >
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        disabled={disabled}
        onChange={toggle}
        aria-describedby={`${id}-hint`}
      />

      <Switch checked={checked} muted={disabled} />

      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-bold">{label}</span>
        <span id={`${id}-hint`} className="text-xs leading-snug" style={{ color: 'var(--ink-lo)' }}>
          {hint}
        </span>
      </span>

      <AnimatePresence>
        {blocked !== null && hovered && (
          <motion.span
            role="tooltip"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={SPRING.badge}
            className="paper absolute inset-x-2 bottom-full z-20 mb-1.5 rounded-xl px-3 py-2 text-xs leading-snug font-semibold"
          >
            {blocked}
          </motion.span>
        )}
      </AnimatePresence>
    </label>
  );
}

/** Interrupteur en laiton : une rainure creusée, un pion laqué qui glisse dedans. */
function Switch({ checked, muted }: { checked: boolean; muted: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative mt-0.5 block h-6 w-11 shrink-0 rounded-full transition-colors"
      style={{
        background: checked ? 'var(--laiton)' : 'rgb(4 16 12 / 0.6)',
        boxShadow: 'inset 0 2px 5px rgb(0 0 0 / 0.6)',
        filter: muted ? 'saturate(0.35)' : undefined,
      }}
    >
      <motion.span
        className="lacquer absolute top-0.5 size-5"
        style={{
          background: checked
            ? 'radial-gradient(120% 120% at 32% 24%, #fff3d6, #e0b44e)'
            : 'radial-gradient(120% 120% at 32% 24%, #6d8378, #33443c)',
        }}
        animate={{ left: checked ? 22 : 2 }}
        transition={SPRING.toggle}
      />
    </span>
  );
}
