/**
 * Le salon : la boîte est ouverte, le plateau déplié, on s'installe.
 *
 * Même grenier, même plateau, au même endroit que pendant la partie : les
 * fiches des joueurs sont déjà punaisées au coin de leur écurie, et leurs
 * chevaux attendent dans l'écurie. Ce qu'on règle ici — combien de temps,
 * quelles règles de la maison — est écrit sur le feuillet de la règle, à la
 * place du couvercle où roulera le dé. L'hôte règle ; les autres lisent, sans
 * rien perdre de l'explication : arriver à une table sans savoir à quoi on
 * joue est le meilleur moyen de se croire volé au premier coup surprenant.
 */

import { AnimatePresence, motion } from 'motion/react';
import { useState, type ReactNode } from 'react';

import { quadrantsFor, STABLE_SLOTS, stableXY, type PlayerInfo, type RoomOptions, type RoomView } from '@lutom/engine';
import { BoutonSon } from '@tombp/arcade';

import { FORMULES, formuleActive, type Formule } from '../anim/formules.js';
import { campOf, OPTION_COPY, optionBlockedBy, SPRING } from '../anim/tokens.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import { Carton } from '../grenier/Carton.js';
import { ChoixRendu } from '../grenier/ChoixRendu.js';
import { tourner } from '../grenier/peinture.js';
import { projeter } from '../grenier/scene.js';
import { BOUTON, CHEVAUX } from '../grenier/sprites.gen.js';
import {
  addBot,
  chooseSeat,
  leaveTable,
  removeBot,
  startGame,
  updateOptions,
} from '../lib/actions.js';
import { boardRotation, PAWN_RADIUS } from '../lib/layout.js';
import { invitationLink } from '../lib/router.js';
import { selectMe, useStore } from '../lib/store.js';
import { coinDe } from './Table.js';

/**
 * Couleurs prévues pour chaque siège, à l'effectif actuel.
 *
 * À deux joueurs le moteur choisit des quadrants opposés (R13) : afficher dès
 * le salon la couleur réellement attribuée évite la surprise du premier tour.
 * Tant que la table n'est pas viable, on montre les quatre couleurs dans
 * l'ordre, faute de mieux.
 */
export function previewQuadrants(count: number): number[] {
  if (count < 2 || count > 4) return [0, 1, 2, 3];
  const assigned = quadrantsFor(count);
  // Les places libres prennent les couleurs restantes, jamais une couleur
  // déjà donnée : à deux, [0, 2] puis 1 et 3 (et non 2 et 3, qui faisait deux
  // fiches vertes au même coin du plateau).
  return [...assigned, ...[0, 1, 2, 3].filter((quadrant) => !assigned.includes(quadrant))];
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
  const myQuadrant = me === undefined ? 0 : (quadrants[me.seat] ?? 0);
  const rotation = boardRotation(myQuadrant);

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
    <div className="table-grenier salon">
      <header className="table-entete">
        <span className="tampon-code tnum" title="Code de la table">
          {room.code}
        </span>
        <span className="table-entete-droite">
          <AmbianceToggle />
          <BoutonSon />
          <ChoixRendu />
          <button type="button" onClick={() => void leaveTable()} className="bouton-papier bouton-quitter">
            Quitter
          </button>
        </span>
      </header>

      {/* Le plateau, déplié à sa place de partie : les chevaux des joueurs
          assis attendent dans leur écurie. */}
      <div className="table-plateau">
        <div className="plateau" aria-hidden="true">
          <div className="plateau-plan">
            <Carton rotation={rotation} />
          </div>
          <svg viewBox="0 0 100 100" className="plateau-pions" overflow="visible">
            {seats.map((seat) => {
              const player = room.players.find((candidate) => candidate.seat === seat);
              if (player === undefined) return null;
              const quadrant = quadrants[seat] ?? seat;
              return Array.from({ length: Math.min(pawnsEach, STABLE_SLOTS) }, (_, slot) => {
                const sprite = quadrant === 3 && slot === 3 ? BOUTON : CHEVAUX[quadrant];
                if (sprite === undefined) return null;
                const r = tourner(stableXY(quadrant, slot), rotation);
                const p = projeter(r.x, r.y);
                const unite = PAWN_RADIUS * p.s * 2.98;
                const w = (sprite.w / sprite.ppu) * unite;
                const h = (sprite.h / sprite.ppu) * unite;
                return (
                  <motion.image
                    key={`${String(seat)}-${String(slot)}`}
                    href={sprite.src}
                    x={p.x - w / 2}
                    y={p.y - (sprite.anchor / sprite.ppu) * unite}
                    width={w}
                    height={h}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25, delay: slot * 0.05 }}
                  />
                );
              });
            })}
          </svg>
        </div>
      </div>

      <div className="table-etiquette">
        <div className="etiquette" role="status" aria-live="polite">
          <span className="etiquette-titre">
            {canStart ? 'Tout le monde est là ?' : 'On attend les joueurs'}
          </span>
          <span className="etiquette-sous">
            {`${String(count)} joueur${count > 1 ? 's' : ''} sur ${String(room.maxPlayers)} · ${String(pawnsEach)} chevaux chacun · code ${room.code}`}
          </span>
        </div>
      </div>

      {seats.map((seat) => {
        const quadrant = quadrants[seat] ?? seat;
        const player = room.players.find((candidate) => candidate.seat === seat);
        return (
          <div key={seat} className="table-fiche" data-coin={coinDe(quadrant, myQuadrant)}>
            <SeatCard
              seat={seat}
              quadrant={quadrant}
              player={player}
              isMe={player?.id === playerId}
              isHost={isHost}
            />
          </div>
        );
      })}

      {/* À la place du carnet : comment faire venir les autres. */}
      <aside className="carnet salon-invitation" aria-label="Inviter">
        <p>Pour jouer avec la famille, donnez le code</p>
        <p className="salon-invitation-code tnum">{room.code}</p>
        <p>ou envoyez le lien.</p>
        <button type="button" onClick={() => void copyLink()} className="bouton-papier">
          Copier l’invitation
        </button>
      </aside>

      {/* À la place du couvercle : le feuillet de la règle. */}
      <section className="feuillet" aria-label="La règle de la maison">
        <h2 className="feuillet-titre">
          Combien de temps ?
          <small>{isHost ? 'vous décidez' : 'réglé par l’hôte'}</small>
        </h2>
        <div className="feuillet-formules">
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

        <details className="feuillet-main">
          <summary>
            Régler à la main
            {active === null && <span className="feuillet-libre">réglage libre en cours</span>}
          </summary>
          <div className="feuillet-variantes">
            <p className="feuillet-variantes-titre">Les règles de la maison</p>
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
          <p className="feuillet-note">Seul l’hôte peut modifier les règles. Elles se figent au lancement.</p>
        )}
      </section>

      <div className="table-actions">
        {isHost ? (
          <button type="button" onClick={() => void startGame()} disabled={!canStart} className="bouton-lancer">
            {canStart ? 'Lancer la partie' : 'Il manque du monde'}
            <small>
              {canStart
                ? 'les chevaux sont à l’écurie'
                : `au moins ${String(room.minPlayers)} joueurs (${String(count)}/${String(room.maxPlayers)})`}
            </small>
          </button>
        ) : (
          <p className="action-note">
            {canStart
              ? 'Tout est prêt — l’hôte peut lancer la partie.'
              : `En attente de joueurs (${String(count)}/${String(room.maxPlayers)})`}
          </p>
        )}
      </div>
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
  const sprite = CHEVAUX[quadrant];
  const style = { ['--camp' as string]: camp.color, ['--camp-papier' as string]: camp.onPaper };

  if (player === undefined) {
    return (
      <div className="fiche fiche-libre" style={style}>
        <span className="fiche-punaise" aria-hidden="true" />
        {sprite !== undefined && <img className="fiche-pion fiche-pion-pale" src={sprite.src} alt="" aria-hidden="true" />}
        <span className="fiche-nom fiche-nom-vide">Place libre</span>
        <span className="fiche-camp">{camp.label}</span>
        <span className="fiche-gestes">
          <button type="button" onClick={() => void chooseSeat(seat)} className="fiche-geste">
            S’asseoir ici
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => void addBot(seat)}
              className="fiche-geste min-h-11"
              // `title` ne s'affiche qu'au survol, qui n'existe pas au doigt : le
              // libellé accessible dit donc la même chose, pour tout le monde.
              aria-label="Confier cette place à un robot"
            >
              + Robot
            </button>
          )}
        </span>
      </div>
    );
  }

  return (
    <div className="fiche" data-moi={isMe ? 'oui' : 'non'} style={style}>
      <span className="fiche-punaise" aria-hidden="true" />
      {sprite !== undefined && <img className="fiche-pion" src={sprite.src} alt="" aria-hidden="true" />}
      <span className="fiche-nom">
        {player.name}
        {isMe && <span className="fiche-vous"> (vous)</span>}
      </span>
      <span className="fiche-camp">
        {camp.label}
        <span className="fiche-filets">{camp.filets === 0 ? 'uni' : '|'.repeat(camp.filets)}</span>
      </span>
      <span className="fiche-gestes">
        {player.isHost && <Badge tone="laiton">hôte</Badge>}
        {player.isBot && <Badge tone="mute">robot</Badge>}
        {player.standIn && <Badge tone="danger">remplacé</Badge>}
        {!player.connected && !player.isBot && <Badge tone="danger">absent</Badge>}
        {player.isBot && isHost && (
          <button
            type="button"
            onClick={() => void removeBot(seat)}
            className="fiche-geste fiche-retirer min-h-11 min-w-11"
          >
            ×<span className="sr-only">Retirer le robot</span>
          </button>
        )}
      </span>
    </div>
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
      className={`formule${active ? ' formule-active' : ''}`}
    >
      <span className="formule-tete">
        <span className="formule-nom">{formule.nom}</span>
        <span className="formule-duree">{formule.duree}</span>
      </span>
      {/* L'explication ne s'écrit que sous la formule choisie : le feuillet
          tient à la place du couvercle, sans déborder sur le bouton. */}
      <span className={active ? 'formule-hint' : 'sr-only'}>{formule.hint}</span>
    </button>
  );
}

function Badge({ tone, children }: { tone: 'laiton' | 'mute' | 'danger'; children: ReactNode }) {
  return <span className={`fiche-tag${tone === 'danger' ? ' fiche-tag-alerte' : tone === 'laiton' ? ' fiche-tag-hote' : ''}`}>{children}</span>;
}

/**
 * Une variante, sa phrase d'explication, et son interrupteur.
 *
 * L'exclusion `barrage` / `aucunSaut` (R138) se lit sans avoir à essayer :
 * l'interrupteur est grisé, et la raison s'affiche à sa place. Un refus muet
 * du serveur au moment du clic serait techniquement correct et humainement
 * désagréable.
 */
export function VariantToggle({
  id,
  label,
  hint,
  options,
  editable,
  onChange = (next) => void updateOptions(next),
}: {
  id: keyof RoomOptions;
  label: string;
  hint: string;
  options: RoomOptions;
  editable: boolean;
  /** Où va le réglage ; au salon en ligne par défaut. */
  onChange?: (options: RoomOptions) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const checked = options[id];
  const blocked = optionBlockedBy(id, options);
  const disabled = !editable || blocked !== null;

  const toggle = () => {
    if (disabled) return;
    onChange({ ...options, [id]: !checked });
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
      className={`variante${checked ? ' variante-cochee' : ''}${blocked !== null ? ' variante-bloquee' : ''}`}
      style={{ cursor: disabled ? 'default' : 'pointer' }}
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

      <span className="variante-texte">
        <span className="variante-nom">{label}</span>
        <span id={`${id}-hint`} className="variante-hint">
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
            className="variante-bulle"
          >
            {blocked}
          </motion.span>
        )}
      </AnimatePresence>
    </label>
  );
}

/** La case à cocher du feuillet : un carré à l'encre, une croix au crayon quand c'est oui. */
function Switch({ checked, muted }: { checked: boolean; muted: boolean }) {
  return (
    <span aria-hidden="true" className={`case-crayon${muted ? ' case-crayon-muette' : ''}`}>
      {checked && (
        <motion.svg viewBox="0 0 20 20" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING.toggle}>
          <path d="M3 10 L8 15 L17 3" />
        </motion.svg>
      )}
    </span>
  );
}
