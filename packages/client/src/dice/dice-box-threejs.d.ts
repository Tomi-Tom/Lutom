/**
 * Déclaration de `@3d-dice/dice-box-threejs`, livré sans types.
 *
 * On ne décrit que ce que Lutom utilise réellement, et on le décrit d'après le
 * source du paquet (`dist/dice-box-threejs.es.js`), pas d'après son README :
 * le README omet `iterationLimit`, `assetPath` et la forme exacte du résultat.
 *
 * `renderer` est optionnel parce qu'il n'existe qu'après `initialize()` : le
 * marquer ainsi force les gardes plutôt que les points d'exclamation.
 */
declare module '@3d-dice/dice-box-threejs' {
  /** Jeu de couleurs personnalisé, fusionné par-dessus le jeu « white ». */
  export interface DiceColorSet {
    name: string;
    /** Couleur des points. */
    foreground: string;
    /** Laque du dé. */
    background: string;
    /** Liseré des chiffres. */
    outline: string;
    /** Nom d'une texture ; « none » n'entraîne aucun chargement de fichier. */
    texture: string;
    /** « none » | « metal » | « wood » | « glass » | « perfectmetal ». */
    material: string;
  }

  export interface DiceBoxConfig {
    assetPath: string;
    framerate: number;
    sounds: boolean;
    volume: number;
    color_spotlight: number;
    shadows: boolean;
    theme_surface: string;
    theme_customColorset: DiceColorSet | null;
    theme_colorset: string;
    theme_texture: string;
    theme_material: string;
    gravity_multiplier: number;
    light_intensity: number;
    baseScale: number;
    strength: number;
    /** Nombre d'images au-delà duquel le jet est déclaré terminé de force. */
    iterationLimit: number;
    onRollComplete: (results: DiceResults) => void;
  }

  export interface DiceRollResult {
    type: string;
    sides: number;
    id: number;
    value: number;
    reason: string;
  }

  export interface DiceResultSet {
    num: number;
    type: string;
    sides: number;
    rolls: DiceRollResult[];
    total: number;
  }

  export interface DiceResults {
    notation: string;
    sets: DiceResultSet[];
    modifier: number;
    total: number;
  }

  /** Le sous-ensemble du renderer three.js que l'on manipule à la main. */
  export interface DiceRenderer {
    domElement: HTMLCanvasElement;
    setPixelRatio: (ratio: number) => void;
    setSize: (width: number, height: number) => void;
    dispose: () => void;
    forceContextLoss: () => void;
  }

  export default class DiceBox {
    /** Le constructeur prend un *sélecteur*, pas un élément, et lit son clientWidth. */
    constructor(selector: string, config?: Partial<DiceBoxConfig>);
    container: HTMLElement;
    renderer?: DiceRenderer;
    /** Le monde `cannon-es` : on n'y écoute que l'ajout des corps, pour régler leur sommeil. */
    world?: {
      addEventListener(
        type: 'addBody',
        listener: (event: { body?: { sleepTimeLimit: number; sleepSpeedLimit: number } }) => void,
      ): void;
    };
    initialize(): Promise<void>;
    /** Seuls les champs `theme_*` sont réellement pris en compte. */
    updateConfig(config: Partial<DiceBoxConfig>): Promise<void>;
    /** Notation « 1d6@4 » : un d6 qui s'immobilisera sur le 4. */
    roll(notation: string): Promise<DiceResults | undefined>;
    clearDice(): void;
  }
}
