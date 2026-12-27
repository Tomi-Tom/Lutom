/**
 * L'accueil au téléphone : le couvercle de la boîte, vu de face, bord à bord.
 *
 * Le nom du jeu en haut, l'étiquette au milieu, les portes sous le pouce :
 * chacun son téléphone, ou un seul qu'on se passe. Ce qui se lit une fois — la
 * réclame, le mot de Jojo, les réglages — est sous le couvercle.
 */

import { useEffect, useRef, useState } from 'react';

import { DEFAULT_OPTIONS, type RoomOptions } from '@lutom/engine';
import { BoutonSon, fiche, LienArcade } from '@tombp/arcade';

import { FORMULE_PAR_DEFAUT } from '../anim/formules.js';
import { CAMPS } from '../anim/tokens.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import { Signature } from '../components/Signature.js';
import { ChoixRendu } from '../grenier/ChoixRendu.js';
import { CHEVAL_D } from '../grenier/silhouette.js';
import { courirSeul, createTable, joinTable } from '../lib/actions.js';
import { loadName, saveName } from '../lib/identity.js';
import { goIci } from '../lib/router.js';
import { useStore } from '../lib/store.js';
import { partieGardee } from '../local/memoire.js';
import { Feuille } from './Feuille.js';
import { useTiroir, vibrer } from './telephone.js';

const ID = 'TBP-003';
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function Accueil({ initialCode, onSeulIci }: { initialCode: string; onSeulIci: (nom: string, options: RoomOptions) => void }) {
  const [name, setName] = useState(loadName);
  const [busy, setBusy] = useState(false);
  const [reclame, setReclame] = useState(0);
  const [gardee] = useState(partieGardee);
  const champ = useRef<HTMLInputElement>(null);
  const tiroir = useTiroir<'code' | 'dessous'>();
  const horsLigne = useHorsLigne();
  const f = fiche(ID);
  const nom = name.trim();

  useEffect(() => {
    document.title = `Lutom · ${f.id}`;
  }, [f.id]);

  /** Sans nom sur l'étiquette, on ne grise rien : on montre l'étiquette. */
  const avecNom = (faire: () => Promise<unknown> | void) => {
    if (busy) return;
    if (nom === '') {
      setReclame((n) => n + 1);
      champ.current?.focus();
      return;
    }
    saveName(nom);
    vibrer(12);
    setBusy(true);
    void Promise.resolve(faire()).finally(() => setBusy(false));
  };

  const rejoindre = (code: string) => avecNom(() => joinTable(code, nom));

  return (
    <main className="pl-accueil">
      <header className="pl-litho">
        <div className="pl-accueil-barre">
          <LienArcade id={ID} />
          <BoutonSon />
        </div>
        <h1>Lutom</h1>
        <p>Jeu de petits chevaux</p>
        <span className="pl-prix" aria-hidden="true">
          12,50 F
        </span>
      </header>

      <svg className="pl-course" viewBox="0 0 560 140" aria-hidden="true">
        {[3, 2, 1, 0].map((q, i) => (
          <g key={q} transform={`translate(${String(20 + i * 134)} ${String([12, 20, 4, 16][i] ?? 10)}) scale(1.18)`}>
            <path d={CHEVAL_D} fill={CAMPS[q]?.color} />
            <path d={CHEVAL_D} fill="none" stroke="#2B2620" strokeWidth="2.4" transform="translate(1.6 1.1)" />
            <circle cx="40.6" cy="31" r="2.6" fill="#2B2620" />
          </g>
        ))}
        <path d="M0 137 H560" stroke="#2B2620" strokeWidth="3" />
      </svg>

      <label className="pl-etiquette" data-reclame={reclame > 0 && nom === '' ? 'oui' : 'non'} key={reclame}>
        <span>{reclame > 0 && nom === '' ? 'Écrivez votre nom ici, d’abord.' : 'Ce jeu appartient à'}</span>
        <input
          ref={champ}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          autoFocus={reclame > 0}
          maxLength={16}
          placeholder="Jojo"
          autoComplete="nickname"
          autoCapitalize="words"
          enterKeyHint="done"
          spellCheck={false}
          aria-label="Votre pseudo"
        />
      </label>

      <nav className="pl-portes" aria-label="Jouer" data-invite={initialCode === '' ? 'non' : 'oui'}>
        {initialCode !== '' && (
          <button type="button" className="pl-porte pl-porte-invite" disabled={busy} onClick={() => rejoindre(initialCode)}>
            Rejoindre la table {initialCode}
            <small>on vous y attend</small>
          </button>
        )}
        <button type="button" className="pl-porte pl-porte-verte" disabled={busy} onClick={() => avecNom(() => createTable(nom, DEFAULT_OPTIONS))}>
          Chacun le sien
          <small>ouvrir une table</small>
        </button>
        <button
          type="button"
          className="pl-porte pl-porte-jaune"
          onClick={() => {
            if (nom !== '') saveName(nom);
            vibrer(12);
            goIci();
          }}
        >
          Un seul téléphone
          <small>{gardee === null ? 'on se le passe' : 'reprendre la partie'}</small>
        </button>
        <button type="button" className="pl-porte pl-porte-petite" onClick={() => tiroir.ouvrir('code')}>
          J’ai un code
        </button>
        <button
          type="button"
          className="pl-porte pl-porte-petite"
          disabled={busy}
          // Sans réseau, les robots n'ont pas besoin du salon : ils jouent ici.
          onClick={() => avecNom(() => (horsLigne ? onSeulIci(nom, FORMULE_PAR_DEFAUT.options) : courirSeul(nom, FORMULE_PAR_DEFAUT.options)))}
        >
          Contre les robots
        </button>
      </nav>

      <button type="button" className="pl-dessous" onClick={() => tiroir.ouvrir('dessous')}>
        {horsLigne ? 'Pas de réseau : jouez sur ce téléphone' : 'De 2 à 4 joueurs. Voir sous le couvercle'}
      </button>

      {tiroir.ouvert === 'code' && (
        <Feuille titre="Le code de la table" onFermer={() => tiroir.fermer()}>
          <Tampons
            onCode={(code) =>
              tiroir.fermer(() => {
                rejoindre(code);
              })
            }
          />
        </Feuille>
      )}
      {tiroir.ouvert === 'dessous' && (
        <Feuille titre="Sous le couvercle" onFermer={() => tiroir.fermer()}>
          <p>{f.blurb}</p>
          <p className="pl-mot">
            Il manque un cheval jaune.
            <br />
            J’ai mis un bouton du manteau de Mamie.
            <br />
            Jojo
          </p>
          <div className="pl-reglages">
            <AmbianceToggle />
            <ChoixRendu />
          </div>
          <Signature className="pl-signature" />
        </Feuille>
      )}
    </main>
  );
}

/** Le code se tamponne : les lettres des tables, et elles seules, sans ouvrir le clavier. */
function Tampons({ onCode }: { onCode: (code: string) => void }) {
  const [code, setCode] = useState('');
  const frapper = (lettre: string) => {
    if (code.length >= 4) return;
    const suivant = code + lettre;
    vibrer(8);
    setCode(suivant);
    if (suivant.length === 4) setTimeout(() => onCode(suivant), 260);
  };
  return (
    <div className="pl-tampons">
      <p className="pl-tampons-cases" role="status" aria-label={code === '' ? 'Aucune lettre' : `Code : ${code.split('').join(' ')}`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} data-plein={code[i] === undefined ? 'non' : 'oui'}>
            {code[i] ?? ''}
          </span>
        ))}
        <button type="button" onClick={() => setCode(code.slice(0, -1))} disabled={code === ''} aria-label="Effacer la dernière lettre">
          ⌫
        </button>
      </p>
      <div className="pl-tampons-lettres">
        {LETTRES.split('').map((lettre) => (
          <button key={lettre} type="button" onClick={() => frapper(lettre)}>
            {lettre}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Vrai quand le salon ne répond vraiment pas : l'ouverture normale prend un instant. */
function useHorsLigne(): boolean {
  const connected = useStore((state) => state.connected);
  const [patience, setPatience] = useState(false);
  useEffect(() => {
    if (connected) {
      setPatience(false);
      return;
    }
    const id = setTimeout(() => setPatience(true), 2500);
    return () => clearTimeout(id);
  }, [connected]);
  return !connected && patience;
}
