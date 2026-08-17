/**
 * La signature de l'auteur, gravée dans le bois sous le plateau.
 *
 * Le fabricant d'un jeu de société signe le dessous de la boîte, pas le
 * plateau : elle reste à l'accueil, en dehors du panneau, et ne suit personne
 * jusqu'à la partie où seuls les chevaux comptent.
 *
 * Le domaine nu ne répond pas : seul `www` est servi. Ces quatre lettres sont
 * la différence entre une signature et un lien mort.
 */

const AUTHOR_URL = 'https://www.tombp.fr';

export function Signature({ className = '' }: { className?: string }) {
  return (
    <p className={`signature text-xs ${className}`}>
      fait par{' '}
      {/* Nouvel onglet : une table peut être ouverte derrière, et on ne fait
          pas perdre son siège à quelqu'un pour un lien. */}
      <a className="signature__name" href={AUTHOR_URL} target="_blank" rel="noreferrer">
        Tomi-Tom
      </a>
    </p>
  );
}
