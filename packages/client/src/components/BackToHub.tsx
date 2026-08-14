/**
 * Le chemin du retour vers le hub des mini-jeux.
 *
 * Un jeu dont on ne sort pas est un cul-de-sac : la partie finie, on doit
 * pouvoir aller en choisir un autre sans passer par la barre d'adresse. Il est
 * volontairement discret et ne doit jamais concurrencer les actions de jeu.
 */

const HUB_URL = 'https://arcade.tombp.fr';

export function BackToHub({ className = '' }: { className?: string }) {
  return (
    <a
      href={HUB_URL}
      className={`group inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold tracking-wide transition hover:brightness-125 ${className}`}
      style={{
        background: 'rgb(10 5 2 / 0.35)',
        color: 'var(--ink-mid)',
        border: '1px solid var(--line-soft)',
      }}
      title="Retour au hub des mini-jeux"
    >
      <span
        aria-hidden="true"
        className="size-2 rounded-[1px] transition-transform duration-200 group-hover:-translate-x-0.5"
        style={{ background: 'var(--brass)' }}
      />
      Arcade
    </a>
  );
}
