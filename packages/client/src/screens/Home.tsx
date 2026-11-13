/**
 * Accueil : le couvercle de la boîte, posé sur le plancher du grenier.
 *
 * C'est la vieille boîte de petits chevaux qu'on ressort un mercredi de pluie :
 * le titre en litho sur bandeau rouge, l'étiquette « Ce jeu appartient à » où
 * l'on écrit son nom, le prix du bazar, deux bouts de scotch, et le mot de
 * Jojo collé dessus — le cheval jaune est perdu, c'est un bouton du manteau de
 * Mamie qui le remplace. Le couvercle est posé exactement là où le plateau
 * s'ouvrira : du couvercle à la partie, la boîte ne bouge pas.
 *
 * Les trois portes sont des onglets de carton : ouvrir une table, rejoindre une
 * table par son code, courir seul contre les robots. Le pitch vient du
 * catalogue de `@tombp/arcade` et de nulle part ailleurs, et le lien vers
 * l'arcade porte le fil `TBP-003`.
 *
 * Aucune variante ne se règle ici : les règles de la famille se discutent au
 * salon, une fois la table ouverte. L'exception est « Courir seul » : personne
 * n'est là pour discuter, la formule par défaut s'applique sans demander.
 */

import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { DEFAULT_OPTIONS } from '@lutom/engine';
import { BoutonSon, fiche, LienArcade } from '@tombp/arcade';

import { FORMULE_PAR_DEFAUT } from '../anim/formules.js';
import { CAMPS, SPRING } from '../anim/tokens.js';
import { Signature } from '../components/Signature.js';
import { ChoixRendu } from '../grenier/ChoixRendu.js';
import { CHEVAL_D } from '../grenier/silhouette.js';
import { courirSeul, createTable, joinTable } from '../lib/actions.js';
import { loadName } from '../lib/identity.js';

const MAX_NAME = 16;
const ID = 'TBP-003';

export function Home({ initialCode }: { initialCode: string }) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  // Sans nom sur l'étiquette, on ne grise rien : on montre l'étiquette.
  const [reclame, setReclame] = useState(0);
  const champ = useRef<HTMLInputElement>(null);
  const f = fiche(ID);

  useEffect(() => {
    document.title = `Lutom · ${f.id}`;
  }, [f.id]);

  const trimmed = name.trim();
  const named = trimmed.length > 0 && !busy;
  const codeOk = code.trim().length === 4;

  /** Vrai si l'on peut y aller ; sinon, l'étiquette se rappelle au joueur. */
  const nomPret = (): boolean => {
    if (named) return true;
    if (!busy) {
      setReclame((n) => n + 1);
      champ.current?.focus();
    }
    return false;
  };

  const ouvrir = async () => {
    if (!nomPret()) return;
    setBusy(true);
    // Les actions signalent elles-mêmes leurs échecs au joueur.
    await createTable(trimmed, DEFAULT_OPTIONS);
    setBusy(false);
  };

  const rejoindre = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!codeOk || !nomPret()) return;
    setBusy(true);
    await joinTable(code, trimmed);
    setBusy(false);
  };

  const seul = async () => {
    if (!nomPret()) return;
    setBusy(true);
    await courirSeul(trimmed, FORMULE_PAR_DEFAUT.options);
    setBusy(false);
  };

  return (
    <div className="accueil">
      <header className="accueil-barre">
        <LienArcade id={ID} />
        <span className="accueil-barre-droite">
          <BoutonSon />
          <ChoixRendu />
        </span>
      </header>

      <motion.section
        className="couvercle-boite"
        aria-label="Lutom, jeu de petits chevaux"
        initial={{ y: -40, opacity: 0, rotate: -6 }}
        animate={{ y: 0, opacity: 1, rotate: -2.4 }}
        transition={SPRING.panel}
      >
        <div className="couvercle-litho">
          <div className="couvercle-bandeau">
            <h1 className="couvercle-titre">Lutom</h1>
            <p className="couvercle-sous">Jeu de petits chevaux</p>
          </div>
          <span className="couvercle-prix" aria-hidden="true">
            12,50 F
          </span>
          <span className="couvercle-scotch couvercle-scotch-1" aria-hidden="true" />
          <span className="couvercle-scotch couvercle-scotch-2" aria-hidden="true" />

          <label className="couvercle-etiquette" data-reclame={reclame > 0 && !named ? 'oui' : 'non'} key={`etiquette-${String(reclame)}`}>
            <span>Ce jeu appartient à</span>
            <input
              ref={champ}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={MAX_NAME}
              autoFocus
              placeholder="Jojo"
              autoComplete="nickname"
              spellCheck={false}
              aria-label="Votre pseudo"
            />
            {reclame > 0 && !named && <em className="couvercle-etiquette-rappel">Écrivez votre nom ici, d’abord.</em>}
          </label>

          <div className="couvercle-course" aria-hidden="true">
            <svg viewBox="0 0 560 150">
              {[3, 2, 1, 0].map((q, i) => (
                <g key={q} transform={`translate(${String(20 + i * 134)} ${String([22, 30, 14, 26][i] ?? 20)}) scale(1.18)`}>
                  <path d={CHEVAL_D} fill={CAMPS[q]?.color} />
                  <path d={CHEVAL_D} fill="none" stroke="#2B2620" strokeWidth="2.4" transform="translate(1.6 1.1)" />
                  <circle cx="40.6" cy="31" r="2.6" fill="#2B2620" />
                </g>
              ))}
              <path d="M0 146 H560" stroke="#2B2620" strokeWidth="3" />
            </svg>
          </div>

          <p className="couvercle-age">De 2 à 4 joueurs, dès 6 ans. La règle est sous le couvercle.</p>
          <p className="couvercle-pitch">{f.blurb}</p>

          <div className="couvercle-onglets">
            <button type="button" className="onglet onglet-prem" disabled={busy} onClick={() => void ouvrir()}>
              Ouvrir une table
              <small>vous choisirez les règles</small>
            </button>
            <form className="onglet onglet-code" onSubmit={(event) => void rejoindre(event)}>
              <label htmlFor="code-table">Rejoindre la table</label>
              <input
                id="code-table"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 4))}
                placeholder="KBRT"
                autoComplete="off"
                spellCheck={false}
                maxLength={4}
              />
              <button type="submit" disabled={busy || !codeOk} aria-label="Rejoindre la table">
                Entrer
              </button>
            </form>
            <button type="button" className="onglet" disabled={busy} onClick={() => void seul()}>
              Courir seul contre les robots
              <small>{FORMULE_PAR_DEFAUT.duree}</small>
            </button>
          </div>
        </div>
        <p className="couvercle-mot">
          Il manque un cheval jaune.
          <br />
          J’ai mis un bouton du manteau de Mamie.
          <br />
          Jojo
        </p>
      </motion.section>

      <Signature className="accueil-signature" />
    </div>
  );
}
