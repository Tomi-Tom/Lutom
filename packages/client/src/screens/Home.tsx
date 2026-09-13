/**
 * Accueil : choisir un pseudo, puis ouvrir une table ou en rejoindre une.
 *
 * Aucune variante ne se règle ici. Les huit cases à cocher vivent au salon,
 * une fois la table ouverte : c'est là qu'on discute des règles de la famille,
 * et c'est là que les autres joueurs peuvent les lire avant de commencer.
 */

import { motion } from 'motion/react';
import { useState, type FormEvent, type ReactNode } from 'react';

import { DEFAULT_OPTIONS } from '@lutom/engine';
import { BoutonSon, LienArcade } from '@tombp/arcade';

import { CAMPS, SPRING } from '../anim/tokens.js';
import { Signature } from '../components/Signature.js';
import { createTable, joinTable } from '../lib/actions.js';
import { loadName } from '../lib/identity.js';

const MAX_NAME = 16;

export function Home({ initialCode }: { initialCode: string }) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(initialCode);
  const [mode, setMode] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const ready = trimmed.length > 0 && (mode === 'create' || code.trim().length === 4) && !busy;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    // Les actions signalent elles-mêmes leurs échecs au joueur.
    if (mode === 'create') await createTable(trimmed, DEFAULT_OPTIONS);
    else await joinTable(code, trimmed);
    setBusy(false);
  };

  // `content-center` : le panneau et la signature forment un seul bloc centré,
  // sinon les deux rangées se partagent la hauteur et le nom part au sol.
  return (
    <div className="wood relative grid min-h-full content-center justify-items-center gap-4 overflow-hidden p-5">
      <motion.main
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={SPRING.panel}
        className="panel relative z-10 w-[min(27rem,100%)] rounded-[28px] p-7"
      >
        <div className="absolute right-5 top-5 flex items-center gap-2">
          <BoutonSon />
          <LienArcade id="TBP-003" />
        </div>

        <Herd />

        <h1 className="mt-5 text-[2.75rem] leading-none font-bold tracking-tight">
          Lu<span style={{ color: 'var(--brass)' }}>tom</span>
        </h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--ink-mid)' }}>
          Les petits chevaux, de deux à quatre, avec vos règles de famille.
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <Field label="Votre pseudo">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={MAX_NAME}
              autoFocus
              placeholder="Jean-Mi"
              className="carved w-full rounded-xl px-3.5 py-3 text-sm outline-none"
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
              style={{ background: 'rgb(10 5 2 / 0.25)', color: 'var(--ink-lo)' }}
            >
              Vous serez l’hôte : c’est vous qui choisirez les variantes, ajouterez des
              robots et lancerez la partie.
            </p>
          )}

          <button
            type="submit"
            disabled={!ready}
            className="brass relative overflow-hidden rounded-2xl px-4 py-3.5 text-base font-bold"
          >
            {mode === 'create' ? 'Ouvrir la table' : 'Rejoindre la table'}
          </button>
        </form>
      </motion.main>

      <Signature className="relative z-10" />
    </div>
  );
}

/**
 * Quatre pions laqués qui piaffent.
 *
 * C'est l'unique élément décoratif de l'écran, et il porte à lui seul la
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
      className="relative flex-1 rounded-xl py-2.5 text-xs font-bold transition"
      style={{ color: active ? 'var(--paper-hi)' : 'var(--ink-lo)' }}
    >
      {active && (
        <motion.span
          layoutId="home-tab"
          className="absolute inset-0 rounded-xl"
          style={{ background: 'var(--color-parchment-100)' }}
          transition={SPRING.toggle}
        />
      )}
      <span className="relative">{children}</span>
    </button>
  );
}
