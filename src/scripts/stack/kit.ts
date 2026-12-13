import {
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import type { Mode } from '../../components/blueprint/mode';
import type { Project } from '../../data/projects';

/**
 * Stack kit: one product drawn as a stack of flat layers, design on top.
 * Shared by the Work section and the build pages. Colours come from the CSS
 * tokens of the layer each canvas lives in, so tokens.css stays the one source.
 */

export interface Palette {
  fill: string; fillO: number;
  edge: string; edgeO: number;
  line: string; lineO: number;
  soft: number;
  key: string;
  lead: string;
}

/** The served design layer ("paper"), always drawn in served colours. */
export interface Paper {
  paper: string; ink: string; muted: string; signal: string; white: string; hair: string;
}

export interface Palettes {
  served: Palette;
  blueprint: Palette;
  paper: Paper;
}

export interface Stack {
  root: Group;
  layers: Group[];
  edges: LineSegments<BufferGeometry, LineBasicMaterial>[];
  /** Node centres per layer, bottom layer first: [x, z]. */
  pos: Array<Array<[number, number]>>;
  keys: string[];
  n: number;
  leaders: LineSegments<BufferGeometry, LineBasicMaterial>;
  baseLeadO: number;
  edgeO: number;
  edgeColor: Color;
  keyColor: Color;
  linkGeo: BufferGeometry;
  linkMat: LineDashedMaterial;
  linkLines: LineSegments<BufferGeometry, LineDashedMaterial>;
  links: Array<[number, number, number, number]>;
}

const W2 = 160;
const D2 = 110;

const cssVar = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

/** Read stack colours from the elements that carry data-theme="served" / "blueprint". */
export function readPalettes(servedEl: Element, blueprintEl: Element): Palettes {
  const s = (n: string) => cssVar(servedEl, n);
  const b = (n: string) => cssVar(blueprintEl, n);
  return {
    served: {
      fill: s('--surface-raised'), fillO: 0.95,
      edge: s('--ink'), edgeO: 0.3,
      line: s('--ink-muted'), lineO: 0.9,
      soft: 0.4, key: s('--signal'), lead: s('--ink'),
    },
    blueprint: {
      fill: b('--surface-raised'), fillO: 0.9,
      edge: b('--wire'), edgeO: 0.75,
      line: b('--wire'), lineO: 0.9,
      soft: 0.45, key: b('--measure'), lead: b('--measure'),
    },
    paper: {
      paper: s('--surface'), ink: s('--ink'), muted: s('--ink-muted'),
      signal: s('--signal'), white: s('--surface-raised'), hair: s('--line'),
    },
  };
}

const lineMat = (c: string, o = 1) =>
  new LineBasicMaterial({ color: new Color(c), transparent: true, opacity: o, depthTest: false, depthWrite: false });
const fillMat = (c: string, o = 1) =>
  new MeshBasicMaterial({ color: new Color(c), transparent: true, opacity: o, depthTest: false, depthWrite: false, side: DoubleSide });

function lines<M extends Material>(pts: number[], m: M, order: number) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const l = new LineSegments(g, m);
  l.renderOrder = order;
  return l;
}

const rectPts = (x0: number, z0: number, x1: number, z1: number, y = 0) =>
  [x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0];

function circPts(cx: number, cz: number, r: number, y: number, n = 40) {
  const a: number[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2;
    const t1 = ((i + 1) / n) * Math.PI * 2;
    a.push(cx + Math.cos(t0) * r, y, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, y, cz + Math.sin(t1) * r);
  }
  return a;
}

function quad(x0: number, z0: number, x1: number, z1: number, m: Material, order: number) {
  const q = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0), m);
  q.rotation.x = -Math.PI / 2;
  q.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  q.renderOrder = order;
  return q;
}

function disc(cx: number, cz: number, r: number, m: Material, order: number) {
  const q = new Mesh(new CircleGeometry(r, 48), m);
  q.rotation.x = -Math.PI / 2;
  q.position.set(cx, 0, cz);
  q.renderOrder = order;
  return q;
}

/** A miniature of the served page: header, name, disc, buttons, two project cards. */
function paperPage(grp: Group, P: Paper, base: number) {
  const add = (o: Object3D) => grp.add(o);
  add(quad(-148, -103, -112, -96, fillMat(P.ink), base + 2));
  add(quad(60, -101, 82, -99, fillMat(P.muted), base + 2));
  add(quad(90, -101, 112, -99, fillMat(P.muted), base + 2));
  add(quad(120, -101, 148, -99, fillMat(P.muted), base + 2));
  add(quad(-148, -76, 6, -50, fillMat(P.ink), base + 2));
  add(disc(12, -60, 30, fillMat(P.signal), base + 3));
  add(quad(-148, -41, -46, -38, fillMat(P.muted), base + 2));
  add(quad(-148, -34, -78, -31, fillMat(P.muted), base + 2));
  add(quad(-148, -24, -108, -13, fillMat(P.signal), base + 2));
  add(lines(rectPts(-102, -24, -62, -13, 0.4), lineMat(P.ink), base + 4));
  add(quad(-150, 4, -4, 70, fillMat(P.white), base + 2));
  add(quad(4, 4, 150, 70, fillMat(P.white), base + 2));
  add(quad(-142, 12, -12, 50, fillMat(P.hair), base + 3));
  add(quad(12, 12, 142, 50, fillMat(P.hair), base + 3));
  add(quad(-142, 56, -92, 61, fillMat(P.ink), base + 3));
  add(quad(12, 56, 62, 61, fillMat(P.ink), base + 3));
  add(lines([-150, 0.4, 84, 150, 0.4, 84], lineMat(P.hair), base + 4));
  add(quad(-148, 92, -100, 95, fillMat(P.muted), base + 3));
}

/** The same page as a wireframe, for the blueprint side. */
function wirePage(grp: Group, C: Palette, base: number) {
  const wp: number[] = [];
  const boxes: Array<[number, number, number, number]> = [
    [-148, -103, -112, -96], [-148, -76, 6, -50], [-148, -41, -46, -38], [-148, -24, -108, -13],
    [-102, -24, -62, -13], [-150, 4, -4, 70], [4, 4, 150, 70], [-150, 84, 150, 98],
  ];
  boxes.forEach((r) => wp.push(...rectPts(r[0], r[1], r[2], r[3], 0.3)));
  grp.add(lines(wp, lineMat(C.line, C.lineO), base + 11));
  grp.add(lines(circPts(12, -60, 30, 0.3), lineMat(C.key, 1), base + 12));
}

/**
 * Build a product's stack into a scene.
 * @param paperTop draw the design layer as the served page even in blueprint style (build pages)
 */
export function buildStack(scene: Scene, product: Project, style: Mode, palettes: Palettes, paperTop = false): Stack {
  const BP = style === 'blueprint';
  const C = palettes[style];
  const n = product.layers.length;
  const root = new Group();
  scene.add(root);

  const layers: Group[] = [];
  const edges: Stack['edges'] = [];
  const pos: Stack['pos'] = [];
  const keys: string[] = [];

  for (let li = 0; li < n; li++) {
    const d = product.layers[n - 1 - li];
    const grp = new Group();
    root.add(grp);
    layers.push(grp);
    keys.push(d.key);
    const base = li * 20;
    const paper = d.kind === 'design' && (paperTop || !BP);
    grp.add(quad(-W2, -D2, W2, D2, fillMat(paper ? palettes.paper.paper : C.fill, paper ? 1 : C.fillO), base));
    const e = lines(rectPts(-W2, -D2, W2, D2, 0.2), lineMat(C.edge, C.edgeO), base + 10);
    grp.add(e);
    edges.push(e);

    const p: Array<[number, number]> = [];
    const nodes = d.nodes;
    const cnt = nodes.length;

    if (d.kind === 'design') {
      if (paper) paperPage(grp, palettes.paper, base);
      else wirePage(grp, C, base);
      p.push([12, -60]);
    } else if (d.kind === 'stores') {
      const sr = Math.min(24, 288 / Math.max(1, cnt) / 3.2);
      for (let k = 0; k < cnt; k++) {
        const cx = -144 + (288 / cnt) * (k + 0.5);
        const cz = 0;
        const col = k === 0 ? C.key : C.line;
        grp.add(lines(circPts(cx, cz, sr, 0.3).concat(circPts(cx, cz, sr, 28)), lineMat(col, C.lineO), base + 11));
        const v: number[] = [];
        for (const [ox, oz] of [[sr, 0], [-sr, 0], [0, sr], [0, -sr]]) v.push(cx + ox, 0.3, cz + oz, cx + ox, 28, cz + oz);
        grp.add(lines(v, lineMat(col, C.soft), base + 11));
        p.push([cx, cz]);
      }
    } else if (d.kind === 'ext') {
      const ap: number[] = [];
      for (let k = 0; k < cnt; k++) {
        const cx = 92;
        const cz = cnt === 1 ? 0 : -72 + (144 / (cnt - 1)) * k;
        grp.add(lines(circPts(cx, cz, 14, 0.3, 32), lineMat(k === 0 ? C.key : C.line, C.lineO), base + 11));
        ap.push(cx + 16, 0.3, cz, 196, 0.3, cz, 196, 0.3, cz, 188, 0.3, cz - 5, 196, 0.3, cz, 188, 0.3, cz + 5);
        p.push([cx, cz]);
      }
      ap.push(-140, 0.3, -80, -20, 0.3, -80);
      grp.add(lines(ap, lineMat(C.line, C.soft), base + 11));
    } else {
      const cols = cnt <= 3 ? Math.max(1, cnt) : Math.ceil(cnt / 2);
      const rows = Math.max(1, Math.ceil(cnt / cols));
      const cw = 288 / cols;
      const ch = 176 / rows;
      const bw = Math.min(cw - 22, 112) / 2;
      const bh = Math.min(ch - 26, 58) / 2;
      for (let k = 0; k < cnt; k++) {
        const cx = -144 + cw * ((k % cols) + 0.5);
        const cz = -88 + ch * (Math.floor(k / cols) + 0.5);
        const red = !!nodes[k].redacted;
        grp.add(lines(rectPts(cx - bw, cz - bh, cx + bw, cz + bh, 0.3), lineMat(k === 0 || red ? C.key : C.line, C.lineO), base + 11));
        if (red) {
          const hp: number[] = [];
          for (let hx = -bw + 8; hx < bw; hx += 10) hp.push(cx + hx, 0.3, cz - bh, cx + hx - 8, 0.3, cz + bh);
          grp.add(lines(hp, lineMat(C.key, 0.5), base + 11));
        }
        p.push([cx, cz]);
      }
    }
    pos.push(p);
  }

  // Corner leaders: four verticals tying the layers together, scaled to the stack height.
  const lp: number[] = [];
  for (const [x, z] of [[-W2, -D2], [W2, -D2], [W2, D2], [-W2, D2]]) lp.push(x, 0, z, x, 1, z);
  const baseLeadO = BP ? 0.5 : 0.25;
  const leaders = lines(lp, lineMat(C.lead, baseLeadO), 5);
  root.add(leaders);

  // Dashed links between nodes on different layers.
  const links: Stack['links'] = [];
  for (const [fromKey, fromNode, toKey, toNode] of product.links) {
    const a = keys.indexOf(fromKey);
    const b = keys.indexOf(toKey);
    if (a < 0 || b < 0 || !pos[a][fromNode] || !pos[b][toNode]) continue;
    links.push([a, fromNode, b, toNode]);
  }
  const linkGeo = new BufferGeometry();
  linkGeo.setAttribute('position', new Float32BufferAttribute(new Float32Array(Math.max(1, links.length) * 6), 3));
  const linkMat = new LineDashedMaterial({ color: new Color(C.key), transparent: true, opacity: 0.8, dashSize: 4, gapSize: 3, depthTest: false, depthWrite: false });
  const linkLines = new LineSegments(linkGeo, linkMat);
  linkLines.renderOrder = 6;
  root.add(linkLines);

  return {
    root, layers, edges, pos, keys, n, leaders, baseLeadO, edgeO: C.edgeO,
    edgeColor: new Color(C.edge), keyColor: new Color(C.key),
    linkGeo, linkMat, linkLines, links,
  };
}

/**
 * Space the layers apart.
 * @param gap distance between layers (0.8 = closed, ~52 = exploded)
 * @param lift extra lift per layer index, scaled by pe
 * @param pe explode progress 0..1 (fades leaders and links)
 * @param active layer index to highlight, -1 for none
 */
export function layoutStack(S: Stack, gap: number, lift: number[], pe: number, active: number) {
  for (let i = 0; i < S.n; i++) S.layers[i].position.y = i * gap + (lift[i] || 0) * pe;
  S.leaders.scale.y = Math.max(0.001, (S.n - 1) * gap + (lift[S.n - 1] || 0) * pe);
  S.leaders.visible = pe > 0.02;
  S.leaders.material.opacity = S.baseLeadO * pe;
  for (let i = 0; i < S.n; i++) {
    const on = active === i;
    S.edges[i].material.color.copy(on ? S.keyColor : S.edgeColor);
    S.edges[i].material.opacity = on ? 1 : S.edgeO;
  }
  const a = S.linkGeo.attributes.position.array as Float32Array;
  S.links.forEach(([la, na, lb, nb], i) => {
    const f = S.pos[la][na];
    const t = S.pos[lb][nb];
    a.set([f[0], S.layers[la].position.y + 0.5, f[1], t[0], S.layers[lb].position.y + 0.5, t[1]], i * 6);
  });
  S.linkGeo.attributes.position.needsUpdate = true;
  S.linkLines.computeLineDistances();
  S.linkLines.visible = pe > 0.5 && S.links.length > 0;
  S.linkMat.opacity = 0.8 * Math.max(0, (pe - 0.5) * 2);
}

export function disposeStack(scene: Scene, S: Stack | null) {
  if (!S) return;
  scene.remove(S.root);
  S.root.traverse((o) => {
    const obj = o as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
    obj.geometry?.dispose();
    if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
    else obj.material?.dispose();
  });
}

export const smoothstep = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Point the ortho camera at the stack from azimuth/elevation (degrees). */
export function orbit(
  cam: { position: { set(x: number, y: number, z: number): void }; up: { set(x: number, y: number, z: number): void }; lookAt(x: number, y: number, z: number): void },
  azDeg: number,
  elDeg: number,
  ty: number,
) {
  const el = (elDeg * Math.PI) / 180;
  const az = (azDeg * Math.PI) / 180;
  const R = 1500;
  cam.position.set(R * Math.cos(el) * Math.sin(az), ty + R * Math.sin(el), R * Math.cos(el) * Math.cos(az));
  cam.up.set(0, 1, 0);
  cam.lookAt(0, ty, 0);
}
