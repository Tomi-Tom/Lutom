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
      /* `min-h-[44px]` : la sortie du jeu est une commande comme une autre, et
         c'est justement parce qu'elle paraît mineure qu'elle échappait à la
         règle du pouce — elle mesurait 30 px de haut. Discret ne veut pas dire
         petit : la retenue est dans la couleur, pas dans la cible. */
      className={`group inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide transition hover:brightness-125 ${className}`}
      style={{
        background: 'rgb(4 16 12 / 0.35)',
        color: 'var(--ink-mid)',
        border: '1px solid var(--line-soft)',
      }}
      title="Retour au hub des mini-jeux"
    >
      <span
        aria-hidden="true"
        className="size-2 rounded-[1px] transition-transform duration-200 group-hover:-translate-x-0.5"
        style={{ background: 'var(--laiton)' }}
      />
      Arcade
    </a>
  );
}
