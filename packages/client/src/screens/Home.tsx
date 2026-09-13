/**
 * Accueil : le dos de la boîte, et le guichet où l'on prend son billet.
 *
 * Le gabarit vient du cadre commun — `<DosDeBoite id="TBP-003">` porte le
 * numéro de série, le titre, le sous-titre, le pitch et la fiche technique,
 * tous lus dans le catalogue de `@tombp/arcade`. Le pitch vient de là et de
 * nulle part ailleurs : c'est ce qui empêche le hub d'annoncer un jeu que le
 * jeu ne tient pas. Les `children` sont les commandes de Lutom, et rien
 * d'autre.
 *
 * Le décor n'est plus une pile centrée dans le vide : la piste part du bas de
 * l'écran et fuit vers l'horizon (`.piste`, feuille de style — un plan
 * incliné, aucune image), et le guichet est posé dessus.
 *
 * Aucune variante ne se règle ici. Les huit cases à cocher vivent au salon,
 * une fois la table ouverte : c'est là qu'on discute des règles de la famille,
 * et c'est là que les autres joueurs peuvent les lire avant de commencer.
 * L'exception est « Courir seul » : personne n'est là pour discuter, donc la
 * formule par défaut s'applique sans demander.
 */

import { motion } from 'motion/react';
import { useState, type FormEvent, type ReactNode } from 'react';

import { DEFAULT_OPTIONS } from '@lutom/engine';
import { DosDeBoite } from '@tombp/arcade';

import { FORMULE_PAR_DEFAUT } from '../anim/formules.js';
import { CAMPS, SPRING } from '../anim/tokens.js';
import { courirSeul, createTable, joinTable } from '../lib/actions.js';
import { loadName } from '../lib/identity.js';

const MAX_NAME = 16;

export function Home({ initialCode }: { initialCode: string }) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(initialCode);
  const [mode, setMode] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const named = trimmed.length > 0 && !busy;
  const ready = named && (mode === 'create' || code.trim().length === 4);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    // Les actions signalent elles-mêmes leurs échecs au joueur.
    if (mode === 'create') await createTable(trimmed, DEFAULT_OPTIONS);
    else await joinTable(code, trimmed);
    setBusy(false);
  };

  const seul = async () => {
    if (!named) return;
    setBusy(true);
    await courirSeul(trimmed, FORMULE_PAR_DEFAUT.options);
    setBusy(false);
  };

  return (
    <div className="turf piste relative min-h-full overflow-x-hidden">
      <DosDeBoite id="TBP-003" className="lutom-dos relative z-10">
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={SPRING.panel}
          className="panel w-full rounded-[26px] p-5"
        >
          <Herd />

          <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
            <Field label="Votre pseudo">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_NAME}
                autoFocus
                placeholder="Jean-Mi"
                className="carved min-h-11 w-full rounded-xl px-3.5 py-3 text-sm outline-none"
              />
            </Field>

            <div className="carved flex gap-1 rounded-2xl p-1">
              <Tab active={mode === 'create'} onClick={() => setMode('create')}>
                Ouvrir une table
              </Tab>
              <Tab active={mode === 'join'} onClick={() => setMode('join')}>
                Rejoindre
              </Tab>
            </div>

            {mode === 'join' ? (
              <Field label="Code de la table">
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 4))}
                  placeholder="ABCD"
                  autoComplete="off"
                  spellCheck={false}
                  className="carved tnum w-full rounded-xl px-3 py-3 text-center text-3xl font-bold tracking-[0.35em] outline-none"
                />
              </Field>
            ) : (
              <p
                className="rounded-xl px-3.5 py-3 text-xs leading-relaxed"
                style={{ background: 'rgb(4 16 12 / 0.25)', color: 'var(--ink-lo)' }}
              >
                Vous serez l’hôte : c’est vous qui choisirez les variantes, ajouterez des
                robots et lancerez la partie.
              </p>
            )}

            <button
              type="submit"
              disabled={!ready}
              className="laiton relative min-h-11 overflow-hidden rounded-2xl px-4 py-3.5 text-base font-bold"
            >
              {mode === 'create' ? 'Ouvrir la table' : 'Rejoindre la table'}
            </button>
          </form>

          {/* Le troisième bouton, celui qui manquait : ouvrir une table, y
              asseoir trois robots et lancer faisaient quatre gestes pour jouer
              tout de suite. La formule est la course courte, dix minutes. */}
          <button
            type="button"
            onClick={() => void seul()}
            disabled={!named}
            className="mt-3 min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:opacity-45"
            style={{
              background: 'transparent',
              border: '1px solid var(--laiton-sur-ardoise)',
              color: 'var(--laiton-sur-ardoise)',
            }}
          >
            Courir seul contre les robots
            <span className="ml-2 text-[11px] font-semibold opacity-70">
              {FORMULE_PAR_DEFAUT.duree}
            </span>
          </button>
        </motion.div>
      </DosDeBoite>
    </div>
  );
}

/**
 * Quatre casaques de jockey qui piaffent.
 *
 * C'est l'unique élément décoratif du guichet, et il porte à lui seul la
 * promesse : de la couleur, du volume, et ça bouge.
 */
function Herd() {
  return (
    <div className="flex items-end gap-2.5" aria-hidden="true">
      {CAMPS.map((camp, index) => (
        <motion.span
          key={camp.quadrant}
          className="lacquer block size-7"
          style={{ background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})` }}
          initial={{ y: -14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ ...SPRING.badge, delay: 0.06 * index }}
        />
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span
        className="text-[11px] font-bold tracking-[0.12em] uppercase"
        style={{ color: 'var(--ink-lo)' }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative min-h-11 flex-1 rounded-xl py-2.5 text-xs font-bold transition"
      style={{ color: active ? 'var(--paper-hi)' : 'var(--ink-lo)' }}
    >
      {active && (
        <motion.span
          layoutId="home-tab"
          className="absolute inset-0 rounded-xl"
          style={{ background: 'var(--color-tole-100)' }}
          transition={SPRING.toggle}
        />
      )}
      <span className="relative">{children}</span>
    </button>
  );
}
