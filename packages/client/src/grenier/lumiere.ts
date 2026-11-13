/**
 * Le plateau éclairé par la lucarne : un shader écrit à la main, sans moteur.
 *
 * Il lit les trois cartes de `peinture.ts` : relief (normales), lumière de la
 * lucarne avec son masque (rayon, meneau, traverse), brillance de l'encre.
 *
 * - Économie : dessiné une fois, en demi-résolution, puis figé.
 * - Équilibré : dessiné une fois, pleine résolution, puis figé.
 * - Splendide : le rayon frémit (nuages qui passent), redessiné à 30 i/s au plus.
 *
 * Sans WebGL, la couleur seule est posée sur un canvas 2D : la partie se joue.
 */

import { LUMIERE, RAYON_GLSL } from './scene.js';
import type { Cartes } from './peinture.js';

const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';

const FS = `precision highp float;varying vec2 uv;uniform sampler2D A,Hm,Gm;uniform float t,BUMP;uniform vec2 TX;uniform vec3 KC,AM;
${RAYON_GLSL}
void main(){vec3 a=texture2D(A,uv).rgb;a=pow(a,vec3(2.2));float g=texture2D(Gm,uv).r;
float hl=texture2D(Hm,uv-vec2(TX.x,0.)).r,hr=texture2D(Hm,uv+vec2(TX.x,0.)).r,hu=texture2D(Hm,uv-vec2(0.,TX.y)).r,hd=texture2D(Hm,uv+vec2(0.,TX.y)).r;
vec3 n=normalize(vec3((hl-hr)*BUMP,(hd-hu)*BUMP,1.));
vec3 P=vec3(uv.x,1.-uv.y,0.);vec3 L=normalize(vec3(-1.6,1.3,1.9)-P);float m=keyMask(uv,t);
float d=max(dot(n,L),0.);vec3 V=normalize(vec3(0.,-.36,1.));vec3 Hh=normalize(L+V);
float sp=pow(max(dot(n,Hh),0.),mix(8.,110.,g))*g;
vec3 c=a*(AM+KC*d*m)+KC*sp*m*.85;
c=c/(1.+c*.12);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}`;

export interface Eclairage {
  /** Redessine à l'instant `t` (secondes). */
  dessiner: (t: number) => void;
  /** Vrai si le rendu passe par WebGL. */
  gl: boolean;
  liberer: () => void;
}

/** Monte l'éclairage sur `canvas`, déjà à sa taille de rendu. */
export function eclairer(canvas: HTMLCanvasElement, cartes: Cartes): Eclairage {
  const g = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (g === null) return repli(canvas, cartes);
  try {
    const shader = (type: number, src: string) => {
      const s = g.createShader(type);
      if (s === null) throw new Error('shader');
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = g.createProgram();
    if (prog === null) throw new Error('programme');
    g.attachShader(prog, shader(g.VERTEX_SHADER, VS));
    g.attachShader(prog, shader(g.FRAGMENT_SHADER, FS));
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error('liaison');
    g.useProgram(prog);
    const buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(prog, 'p');
    g.enableVertexAttribArray(loc);
    g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    const textures: WebGLTexture[] = [];
    ([['A', cartes.couleur], ['Hm', cartes.relief], ['Gm', cartes.brillance]] as const).forEach(([nom, cv], i) => {
      const tx = g.createTexture();
      if (tx === null) throw new Error('texture');
      textures.push(tx);
      g.activeTexture(g.TEXTURE0 + i);
      g.bindTexture(g.TEXTURE_2D, tx);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, cv);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.uniform1i(g.getUniformLocation(prog, nom), i);
    });
    const uT = g.getUniformLocation(prog, 't');
    g.uniform2f(g.getUniformLocation(prog, 'TX'), 1 / cartes.couleur.width, 1 / cartes.couleur.height);
    g.uniform1f(g.getUniformLocation(prog, 'BUMP'), LUMIERE.relief);
    g.uniform3fv(g.getUniformLocation(prog, 'KC'), LUMIERE.cle);
    g.uniform3fv(g.getUniformLocation(prog, 'AM'), LUMIERE.ambiance);
    g.viewport(0, 0, canvas.width, canvas.height);
    return {
      gl: true,
      dessiner(t) {
        g.uniform1f(uT, t);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      },
      liberer() {
        for (const tx of textures) g.deleteTexture(tx);
        g.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  } catch (erreur) {
    console.warn('[lutom] plateau sans WebGL :', erreur);
    return repli(canvas, cartes);
  }
}

function repli(canvas: HTMLCanvasElement, cartes: Cartes): Eclairage {
  // Un canvas déjà lié à WebGL ne rend plus de contexte 2D : on en fait un autre.
  let cible = canvas;
  let ctx = canvas.getContext('2d');
  if (ctx === null) {
    cible = document.createElement('canvas');
    cible.width = canvas.width;
    cible.height = canvas.height;
    cible.className = canvas.className;
    canvas.replaceWith(cible);
    ctx = cible.getContext('2d');
  }
  ctx?.drawImage(cartes.couleur, 0, 0, cible.width, cible.height);
  return { gl: false, dessiner: () => undefined, liberer: () => undefined };
}
