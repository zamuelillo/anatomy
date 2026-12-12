import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";
import { tubePieces, tubeSvg } from "../../kit/tube.mjs";
import { glCamera } from "../../kit/gl.mjs";
import { kitScript, glScript } from "../../scripts/inline-kit.mjs";
import { cutFrame, halfSection, farArc } from "./section.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const THEME = process.argv.includes("--light") ? "light" : "dark";
const PI = Math.PI;
const DEG = PI / 180;

// ── World. Units are millimetres of the real engine. The engine lies along x with
// its inlet at +x (towards the viewer) and its nozzle at −x; s runs from the inlet
// lip (s = 0) to the nozzle exit (s = 330).
const W = 960;
const H = 600;
const AZIMUTH = 50;
const ELEVATION = 27;
const X_LIP = 168;
const ZC = 124;
const S_EXIT = 330;
const xAt = (s) => X_LIP - s;

const BASE = { x: -205, y: -104, w: 445, d: 208, r: 10 };
const BASE_H = 14;
const FOOT_H = 8;
const PLUME_END = -360;

const P = k.fitProjection(
  [...k.boxCorners(BASE, -BASE_H - FOOT_H, 0), [xAt(0), -70, ZC + 70], [xAt(0), 70, ZC + 70], [xAt(S_EXIT), 0, ZC + 70], [PLUME_END, -30, ZC + 40], [PLUME_END, 30, ZC - 30]],
  W,
  H,
  { pad: 18, azimuth: AZIMUTH, elevation: ELEVATION },
);
const V = G.viewOf(P);
const KS = G.scaleOf(P);
const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const Ln = (d, style) => k.lineSvg(d, style);
const Dots = (points, style) => k.dotsSvg(points, style);
const byDepth = (list, of = (entry) => entry) => [...list].sort((a, b) => G.dot3(of(a), V) - G.dot3(of(b), V));

// The engine frame: a along the gas path (−x), u in the cut plane (up and back),
// v straight away from the viewer. The kept half of every static part is 0..π.
const ENG = cutFrame([X_LIP, 0, ZC], [-1, 0, 0], P);
const on = (s, r, angle) => G.pointOf(ENG, s, r, angle);

// ── Engine geometry, as half-sections [s, r, smooth].
const curve = (from, to, f, count, flag = 1) => Array.from({ length: count + 1 }, (_, index) => {
  const s = from + ((to - from) * index) / count;
  return [s, f(s), index === 0 || index === count ? 0 : flag];
});
const HUB = (s) => 10 + 36.5 * Math.pow(Math.max(0, (s - 33) / 39), 2.2);
const TIP = (s) => 40.5 + 6 * Math.pow(Math.max(0, (s - 34) / 32), 1.6);
const BELL = (s) => 41.5 + 16.5 * Math.pow(1 - (s - 4) / 30, 2);
const lip = Array.from({ length: 9 }, (_, index) => {
  const t = PI * (1 - index / 8);
  return [4 - 4 * Math.sin(t), 62 - 4 * Math.cos(t), index === 0 || index === 8 ? 0 : 1];
});

const HOUSING = [
  ...lip,
  [8, 66],
  [58, 66],
  [58, 69],
  [62, 69],
  [62, 61.5],
  [66, 57.5],
  [66, 47.5],
  ...curve(66, 34, (s) => TIP(s) + 1, 12).slice(1),
  ...curve(34, 4, BELL, 12).slice(1, -1),
];
const CASING = [[62, 61.5], [62, 69], [66, 69], [66, 64], [254, 64], [254, 68], [258, 68], [258, 61.5]];
const DIFFUSER = [[76, 18], [76, 58], [80, 58], [80, 18]];
const LINER_OUT = [[100, 52], [100, 53.5], [238, 53.5], [238, 52]];
const DOME = [[100, 27.5], [100, 52], [102.5, 52], [102.5, 27.5]];
const LINER_IN = [[100, 26], [100, 27.5], [232, 27.5], [232, 26]];
const NGV_OUT = [[238, 52], [238, 61.5], [242, 61.5], [242, 55], [266, 55], [266, 51], [252, 51], [252, 52]];
const NGV_IN = [[232, 23], [232, 26], [252, 26], [252, 23]];
const TUNNEL = [[80, 11], [80, 20], [92, 20], [92, 16], [236, 16], [236, 20], [250, 20], [250, 11]];
const NOZZLE = [[258, 56], [258, 68], [262, 68], [262, 63], [S_EXIT, 46.2], [S_EXIT, 44.6], [266, 55.6]];
const TAIL = [[270, 0], [270, 32], ...curve(270, 318, (s) => 32 * Math.pow(1 - (s - 270) / 52, 0.9), 10).slice(1), [322, 0]];
const RACES = [84, 240].map((s) => [[s, 9.6], [s, 11], [s + 6, 11], [s + 6, 9.6]]);

const STATIC = [
  { name: "casing", poly: CASING, tone: "mid" },
  { name: "nozzle", poly: NOZZLE, tone: "mid" },
  { name: "housing", poly: HOUSING, tone: "mid" },
  { name: "ngv-out", poly: NGV_OUT, tone: "mid" },
  { name: "diffuser", poly: DIFFUSER, tone: "mid" },
  { name: "liner-out", poly: LINER_OUT, tone: "hi" },
  { name: "dome", poly: DOME, tone: "hi" },
  { name: "liner-in", poly: LINER_IN, tone: "hi" },
  { name: "ngv-in", poly: NGV_IN, tone: "mid" },
  { name: "tail", poly: TAIL, tone: "mid" },
  { name: "tunnel", poly: TUNNEL, tone: "mid" },
  ...RACES.map((poly, index) => ({ name: `race-${index}`, poly, tone: "mid" })),
].map((part) => ({ ...part, cut: halfSection(part.poly, ENG, P, { steps: part.poly.length > 12 ? 48 : 56 }) }));

// ── Stand: base plate on feet, two rails, a carriage on four bearing blocks.
const back = [];
const front = [];
back.push(`<path class="iso-halo" d="${k.haloOf(BASE, -BASE_H - FOOT_H, BASE_H, P)}"/>`);
for (const [x, y] of byDepth([...k.corners(BASE, 22), [17.5, BASE.y + 22], [17.5, BASE.y + BASE.d - 22]], ([x, y]) => [x, y, 0])) {
  back.push(S(k.cylinder(x, y, 9, -BASE_H - FOOT_H, 2, P, 28), { tone: "lo" }));
  back.push(S(k.cylinder(x, y, 6.8, -BASE_H - FOOT_H + 2, FOOT_H - 2, P, 28), { tone: "mid" }));
}
back.push(S(k.slabOf(BASE, -BASE_H, BASE_H, P, 8, 1.6), { tone: "mid" }));
back.push(Ln(k.planOutline(k.insetPlan(BASE, 6), 0, P), { tone: "lo" }));
const BASE_SCREWS = k.corners(BASE, 12);
back.push(Ln(BASE_SCREWS.map(([x, y]) => k.ring(x, y, 2.6, 0, P, 16)).join(""), { tone: "lo" }));
back.push(Dots(BASE_SCREWS.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
const SIDE = k.sideTicks(BASE.x + 24, BASE.x + BASE.w - 24, 10, 5, BASE.y + BASE.d, 0, [2.2, 4.2], P, "x");
back.push(Ln(SIDE.minor, { tone: "lo" }), Ln(SIDE.major, { tone: "mid" }));

const RAIL_Y = [-42, 42];
const RAIL = { from: -186, to: 206, w: 10, h: 7 };
for (const y of RAIL_Y) {
  const plan = { x: RAIL.from, y: y - RAIL.w / 2, w: RAIL.to - RAIL.from, d: RAIL.w, r: 1.2 };
  back.push(S(k.slabOf(plan, 0, RAIL.h, P, 3, 0.4), { tone: "mid" }));
  back.push(Ln(k.lineOnTop([plan.x, y], [plan.x + plan.w, y], RAIL.h, P), { tone: "faint" }));
  back.push(Dots(Array.from({ length: 8 }, (_, index) => at([RAIL.from + 18 + index * 51, y, RAIL.h])), { size: 0.42 }));
  for (const x of [RAIL.from - 7, RAIL.to]) {
    back.push(S(k.slabOf({ x, y: y - 9, w: 7, d: 18, r: 1.2 }, 0, 12, P, 3, 0.5), { tone: "mid" }));
    back.push(Dots([at([x + 3.5, y - 4.5, 12]), at([x + 3.5, y + 4.5, 12])], { size: 0.42 }));
  }
}
const BLOCKS = [];
for (const x of [-92, 92]) for (const y of RAIL_Y) BLOCKS.push([x, y]);
for (const [x, y] of byDepth(BLOCKS, ([x, y]) => [x, y, 8])) {
  const plan = { x: x - 13, y: y - 9, w: 26, d: 18, r: 2 };
  back.push(S(k.slabOf(plan, 4, 9, P, 3, 0.5), { tone: "mid" }));
  back.push(Ln(k.sideSeam(plan, 8, P, 3), { tone: "faint" }));
}
const CARRIAGE = { x: -114, y: -64, w: 232, d: 128, r: 4 };
const CAR_Z = 13;
const CAR_TOP = 21;
back.push(`<path class="iso-halo" d="${k.haloOf(k.insetPlan(CARRIAGE, 6), CAR_Z, 0.1, P)}" style="filter:blur(5px);opacity:.5"/>`);
back.push(S(k.slabOf(CARRIAGE, CAR_Z, CAR_TOP - CAR_Z, P, 6, 0.8), { tone: "mid" }));
back.push(Ln(k.planOutline(k.insetPlan(CARRIAGE, 5), CAR_TOP, P, 4), { tone: "faint" }));
back.push(Dots(k.corners(CARRIAGE, 9).map(([x, y]) => at([x, y, CAR_TOP])), { size: 0.5 }));

// V-block cradles: two convex halves per cradle, so each is one prism.
const CRADLES = [xAt(90), xAt(230)];
const VB = 64 * Math.SQRT2;
const horn = (sign) => (sign < 0 ? [[-62, CAR_TOP], [0, CAR_TOP], [0, ZC - VB], [-62, ZC - VB + 62]] : [[0, CAR_TOP], [62, CAR_TOP], [62, ZC - VB + 62], [0, ZC - VB]]);
const cradle = (x, sign) => {
  const F = G.frameOf([x, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const paths = G.prismOf(F, horn(sign), -6, 6, P);
  const face = sign < 0 ? -62 : 62;
  const screws = [CAR_TOP + 10, CAR_TOP + 40].map((z) => at([x + 6, face * 0.55, z]));
  return S(paths, { tone: "mid" }) + Dots(screws, { size: 0.45 });
};
for (const x of CRADLES) back.push(cradle(x, -1));

// ── The engine's far halves (shells), back to front, in the darker inside tokens.
back.push(`<g class="mt-inside">`);
const shellOf = (name) => STATIC.find((part) => part.name === name);
const shell = (name, extra = "") => S(shellOf(name).cut.shell, { tone: shellOf(name).tone, crease: "faint", inner: extra });
back.push(shell("casing", Ln([120, 160, 200].map((s) => farArc(ENG, s, 61.5, P)).join(""), { tone: "faint" })));
back.push(shell("nozzle"));
back.push(shell("housing"));
back.push(shell("ngv-out"));
back.push(shell("diffuser"));
// Diffuser vanes on the plate's front face, inside the radial channel.
const vanes = [];
for (let index = 1; index < 16; index++) {
  const t = (index / 16) * PI;
  vanes.push(k.pathOf([at(on(76, 48.5, t)), at(on(76, 57.5, t + 0.16))]));
}
back.push(Ln(vanes.join("") + farArc(ENG, 76, 48.5, P) + farArc(ENG, 76, 57.5, P, { from: 0.16, to: PI }), { tone: "lo" }));
// Combustor: outer liner with rows of dilution holes, the dome, the vaporiser sticks, the inner liner.
const HOLE_ROWS = [128, 162, 196];
back.push(shell("liner-out", Ln(HOLE_ROWS.map((s) => farArc(ENG, s, 52, P)).join(""), { tone: "faint" })));
const holes = [];
for (const s of HOLE_ROWS) for (let index = 1; index < 12; index++) holes.push(at(on(s, 52, (index / 12) * PI)));
back.push(Dots(holes, { size: 1.1, tone: "lo" }));
back.push(shell("dome"));
const MANIFOLD_S = 96;
const STICKS = [22.5, 67.5, 112.5, 157.5].map((deg) => deg * DEG);
const STICK_R = 40;
for (const t of byDepth(STICKS, (t) => on(140, STICK_R, t))) {
  const route = [on(102.5, STICK_R, t), on(160, STICK_R, t)];
  for (const part of tubePieces(route, 2.1, P, { maxLength: 400, caps: [false, true] })) back.push(tubeSvg(part, { tone: "hi" }));
  const feed = [on(MANIFOLD_S + 2.2, STICK_R, t), on(100, STICK_R, t)];
  for (const part of tubePieces(feed, 1.1, P, { maxLength: 400, caps: false })) back.push(tubeSvg(part, { tone: "mid" }));
}
const RING = G.arcPoints(ENG, MANIFOLD_S, STICK_R, 0, PI, 48);
for (const part of tubePieces(RING, 2.2, P, { maxLength: 400 })) back.push(tubeSvg(part, { tone: "mid" }));
// Nozzle guide vanes span the annulus between the two rings.
const ngv = [];
for (let index = 1; index < 14; index++) {
  const t = (index / 14) * PI;
  ngv.push(k.pathOf([at(on(245, 26, t)), at(on(245, 52, t + 0.12))]));
}
back.push(Ln(ngv.join(""), { tone: "lo" }) + Ln(farArc(ENG, 245, 52, P), { tone: "faint" }));
back.push(shell("liner-in"));
back.push(shell("ngv-in"));
back.push(shell("tail"));
back.push(shell("tunnel"));
for (const name of ["race-0", "race-1"]) back.push(shell(name));
const BALL_R = 1.55;
for (const s of [87, 243]) for (let index = 1; index < 5; index++) {
  const centre = on(s, 8.6, index * 40 * DEG);
  back.push(S(G.sphereOf(centre, BALL_R, P, { steps: 20 }), { tone: "hi" }));
}

back.push(`</g>`);

// ── Front: cut faces, then the rotor, then everything nearer than the cut plane.
const ROTOR_DEFS = [];
const faces = `<g class="mt-cut">${STATIC.map((part) => S(part.cut.face, { tone: "mid", crease: "none" })).join("")}</g>`;

// Rotor drawings, built for one blade pitch of phases so the page can swap them.
const PHASES = 12;
const WHEEL_BLADES = 7;
function wheelSvg(phase) {
  const F = ENG;
  const out = [];
  const hub = [[33, 0], ...curve(33, 72, HUB, 14), [72, 46.5], [75, 46.5], [75, 0]];
  const hubPaths = G.solidOf(hub, F, P, { smooth: { rows: 4 } });
  const blades = [];
  for (let index = 0; index < WHEEL_BLADES * 2; index++) {
    const main = index % 2 === 0;
    const base = phase + (index / (WHEEL_BLADES * 2)) * 2 * PI;
    const from = main ? 34 : 48;
    const lean = (s) => base + 0.55 * Math.pow(1 - (s - 34) / 38, 2);
    const hubLine = [];
    const tipLine = [];
    for (let step = 0; step <= 10; step++) {
      const s = from + ((71 - from) * step) / 10;
      hubLine.push(on(s, HUB(s) + 0.2, lean(s)));
      tipLine.push(on(s, Math.min(TIP(s), 46.5), lean(s)));
    }
    const ring = [...hubLine, ...tipLine.reverse()].map(at);
    const mid = on((from + 71) / 2, (HUB((from + 71) / 2) + TIP((from + 71) / 2)) / 2, lean((from + 71) / 2));
    const normal = G.tangentOf(F, lean((from + 71) / 2));
    const tone = G.toneOf(G.dot3(normal, V) > 0 ? normal : G.mul3(normal, -1), P);
    const d = k.pathOf(ring, true);
    const paint = tone > 3 ? `<path class="iso-top" d="${d}"/>` : `<path class="iso-shade" data-shade="${tone}" d="${d}"/>`;
    blades.push({ depth: G.dot3(mid, V), svg: `<g class="iso-solid"><path class="iso-fill" d="${d}"/>${paint}<path class="iso-line iso-edge" data-tone="hi" d="${d}"/></g>` });
  }
  const centre = G.dot3(on(55, 0, 0), V);
  blades.sort((a, b) => a.depth - b.depth);
  out.push(...blades.filter((blade) => blade.depth < centre).map((blade) => blade.svg));
  out.push(S(hubPaths, { tone: "hi" }));
  out.push(...blades.filter((blade) => blade.depth >= centre).map((blade) => blade.svg));
  return out.join("");
}
const TURBINE_BLADES = 27;
function turbineSvg(phase) {
  const out = [];
  const disc = [[254, 0], [254, 12], [256, 26], [256, 30], [262, 30], [264, 16], [264, 0]];
  out.push(S(G.solidOf(disc, ENG, P), { tone: "hi" }));
  const ring = [[255, 30], [255, 50], [262, 50], [262, 30]];
  const ribs = G.ribsOf(ENG, 255, 262, 50, TURBINE_BLADES, P, { phase, twist: 0.32, fade: [0.04, 0.45], seams: true });
  out.push(S(G.lathe(ring, ENG, P), { tone: "hi", inner: k.fadedSvg(ribs, { tone: "lo" }) }));
  out.push(Ln(G.spokesOf(ENG, 255, 30.6, 49.6, TURBINE_BLADES, P, { phase, sweep: 0.08 }), { tone: "faint" }));
  return out.join("");
}
const wheelFrames = Array.from({ length: PHASES }, (_, index) => wheelSvg(((index / PHASES) * 2 * PI) / WHEEL_BLADES));
const turbineFrames = Array.from({ length: PHASES }, (_, index) => turbineSvg(((index / PHASES) * 2 * PI) / TURBINE_BLADES));

// A screen half-plane beyond a ring at s: where a rotor drawn after the cut faces may show.
const beyond = (s) => {
  const a = at(on(s, 90, 0));
  const b = at(on(s, 90, PI));
  const d = [at(G.add3(on(s, 90, 0), [-400, 0, 0])), at(G.add3(on(s, 90, PI), [-400, 0, 0]))];
  return k.pathOf([a, b, d[1], d[0]], true);
};
ROTOR_DEFS.push(`<clipPath id="mt-past-wheel"><path d="${beyond(34)}"/></clipPath><clipPath id="mt-past-turbine"><path d="${beyond(254.5)}"/></clipPath>`);
ROTOR_DEFS.push(`<g id="mt-wheel" data-part="wheel">${wheelFrames[0]}</g><g id="mt-turbine" data-part="turbine">${turbineFrames[0]}</g>`);
front.push(`<defs>${ROTOR_DEFS.join("")}</defs>`);
front.push(`<use href="#mt-wheel"/><use href="#mt-turbine"/>`);
front.push(faces);

// Gas path in the cut plane, top and bottom: lip → compressor → diffuser → annulus → liner → NGV → turbine → nozzle.
const FLOW = [
  [6, 49],
  [26, 34],
  [40, 31],
  [60, 39],
  [68, 47],
  [70, 56],
  [86, 59.5],
  [112, 57.5],
  [140, 50],
  [170, 40],
  [232, 39.5],
  [252, 40],
  [262, 40],
  [300, 37],
  [S_EXIT, 33],
];
const flowRoute = (angle) => G.fillet(FLOW.map(([s, r]) => on(s, r, angle)), 9, 8);
const FLOW_D = [0, PI].map((angle) => k.pathOf(flowRoute(angle).map(at)));
front.push(`<g class="mt-flow">${FLOW_D.map((d) => `<path class="iso-line" data-tone="hi" data-free="" data-gas="" d="${d}"/>`).join("")}</g>`);

front.push(`<use href="#mt-wheel" clip-path="url(#mt-past-wheel)"/><use href="#mt-turbine" clip-path="url(#mt-past-turbine)"/>`);
front.push(S(G.disc(28, 268, 6, ENG, P), { tone: "hi", crease: "none" }));
for (const s of [84, 240]) front.push(S(G.ringBand(s, s + 6, 6, 7.6, ENG, P), { tone: "hi" }));
for (const s of [87, 243]) for (const t of [0, PI]) front.push(S(G.sphereOf(on(s, 8.6, t), BALL_R, P, { steps: 20 }), { tone: "hi" }));
const SPINNER = [[16, 0, 0], ...curve(16, 33, (s) => 9 * Math.sqrt(Math.max(0, (s - 16) / 17)), 10).slice(1), [33, 0]];
front.push(S(G.solidOf([[264, 8], [270, 8]], ENG, P), { tone: "hi" }));
front.push(S(G.lathe(SPINNER, ENG, P, { smooth: { rows: 4 } }), { tone: "hi" }));

// Struts that hold the tail cone, cut where they cross the plane.
for (const t of [0, PI]) {
  const quad = [[282, 30], [290, 27], [290, 54.4], [282, 56]].map(([s, r]) => at(on(s, r, t)));
  front.push(`<g class="iso-solid"><path class="iso-fill" d="${k.pathOf(quad, true)}"/><path class="iso-top" d="${k.pathOf(quad, true)}"/><path class="iso-line iso-edge" data-tone="mid" d="${k.pathOf(quad, true)}"/></g>`);
}

// Near halves of the cradles, the load cell, the thrust meter and the throttle.
for (const x of CRADLES) front.push(cradle(x, 1));
const TAB = { x: CARRIAGE.x + CARRIAGE.w, y: -9, w: 8, d: 18, r: 1 };
front.push(S(k.slabOf(TAB, CAR_Z, 22, P, 2, 0.4), { tone: "mid" }));
const CELL = { x: TAB.x + TAB.w, y: -10, w: 16, d: 20, r: 1.5 };
const CELL_Z = 15;
const CELL_H = 26;
front.push(S(k.slabOf(CELL, CELL_Z, CELL_H, P, 3, 0.6), { tone: "hi", inner: Ln(k.sideSeam(CELL, CELL_Z + CELL_H / 2, P, 3), { tone: "faint" }) }));
front.push(Dots([at([CELL.x + 4, CELL.y + CELL.d, CELL_Z + 6]), at([CELL.x + 12, CELL.y + CELL.d, CELL_Z + 20])], { size: 0.5 }));
const BRACKET = { x: CELL.x + CELL.w, y: -26, w: 14, d: 52, r: 2 };
front.push(S(k.slabOf({ x: BRACKET.x - 6, y: BRACKET.y - 6, w: 30, d: BRACKET.d + 12, r: 2 }, 0, 4, P, 3, 0.5), { tone: "mid" }));
front.push(Dots(k.corners({ x: BRACKET.x - 6, y: BRACKET.y - 6, w: 30, d: BRACKET.d + 12 }, 4).map(([x, y]) => at([x, y, 4])), { size: 0.5 }));
front.push(S(k.slabOf(BRACKET, 4, 46, P, 3, 0.6), { tone: "mid" }));
front.push(Dots([at([BRACKET.x + BRACKET.w, -16, 40]), at([BRACKET.x + BRACKET.w, 16, 40]), at([BRACKET.x + BRACKET.w, -16, 14]), at([BRACKET.x + BRACKET.w, 16, 14])], { size: 0.5 }));

const CABLE = G.fillet([[CELL.x + 8, CELL.y + CELL.d, 22], [CELL.x + 8, 30, 22], [CELL.x + 8, 52, 12], [CELL.x + 8, 58, 12], [172, 58, 12], [172, 66, 12]], 5, 10, { P, tube: 0.9 });
for (const part of tubePieces(CABLE, 0.9, P, { maxLength: 400 })) front.push(tubeSvg(part, { tone: "mid" }));

const METER = { x: 150, y: 66, w: 64, d: 34, r: 3 };
const METER_H = 26;
const DIAL = [METER.x + 32, METER.y + 17];
const DIAL_R = 13;
const DIAL_TOP = METER_H + 3;
const SWEEP = 270 * DEG;
const SWEEP_FROM = -135 * DEG;
front.push(`<path class="iso-halo" d="${k.haloOf(METER, 0, 1, P)}" style="opacity:.4"/>`);
front.push(S(k.slabOf(METER, 0, METER_H, P, 4, 0.8), { tone: "mid", inner: Ln(k.sideSeam(METER, 6, P, 4), { tone: "faint" }) }));
front.push(S(k.cylinder(DIAL[0], DIAL[1], DIAL_R + 1.6, METER_H, 3, P, 56, 0.6), { tone: "hi", crease: "lo" }));
front.push(Ln(k.ring(DIAL[0], DIAL[1], DIAL_R, DIAL_TOP, P, 56), { tone: "lo" }));
const TICKS = k.radialTicks(DIAL[0], DIAL[1], DIAL_R - 1, 20, 2, DIAL_TOP, [1.3, 2.6], P, SWEEP_FROM, SWEEP);
front.push(Ln(TICKS.minor, { tone: "lo" }), Ln(TICKS.major, { tone: "mid" }));
front.push(Dots([at([METER.x + 5, METER.y + 5, METER_H]), at([METER.x + METER.w - 5, METER.y + 5, METER_H]), at([METER.x + 5, METER.y + METER.d - 5, METER_H]), at([METER.x + METER.w - 5, METER.y + METER.d - 5, METER_H])], { size: 0.45 }));
const needleAt = (share) => {
  const angle = SWEEP_FROM + SWEEP * share;
  return k.lineOnTop([DIAL[0] - Math.sin(angle) * 2.6, DIAL[1] + Math.cos(angle) * 2.6], [DIAL[0] + Math.sin(angle) * (DIAL_R - 2), DIAL[1] - Math.cos(angle) * (DIAL_R - 2)], DIAL_TOP + 0.2, P);
};
front.push(`<path data-part="needle" class="iso-line" data-tone="lit" data-free="start" d="${needleAt(0)}" style="stroke-width:1.1"/>`);
front.push(Dots([at([DIAL[0], DIAL[1], DIAL_TOP + 0.2])], { size: 0.9, tone: "hi" }));

const THROTTLE = { x: 34, y: 70, w: 92, d: 26, r: 3 };
const THR_H = 14;
const SLOT = { from: THROTTLE.x + 12, to: THROTTLE.x + THROTTLE.w - 12, y: THROTTLE.y + 13 };
front.push(`<path class="iso-halo" d="${k.haloOf(THROTTLE, 0, 1, P)}" style="opacity:.4"/>`);
front.push(S(k.slabOf(THROTTLE, 0, THR_H, P, 4, 0.8), { tone: "mid" }));
front.push(Ln(k.planOutline({ x: SLOT.from - 2, y: SLOT.y - 2, w: SLOT.to - SLOT.from + 4, d: 4, r: 2 }, THR_H, P, 4), { tone: "lo" }));
const THR_TICKS = k.topTicks(SLOT.from, SLOT.to, (SLOT.to - SLOT.from) / 10, 5, SLOT.y + 4.5, THR_H, [1.6, 3.2], P, "x");
front.push(Ln(THR_TICKS.minor, { tone: "lo" }), Ln(THR_TICKS.major, { tone: "mid" }));
front.push(Ln(k.planOutline({ x: SLOT.from - 2, y: SLOT.y + 4.5, w: SLOT.to - SLOT.from + 4, d: 4.5, r: 0.6 }, THR_H, P, 2), { tone: "faint" }));
front.push(Dots([at([THROTTLE.x + 4, THROTTLE.y + 4, THR_H]), at([THROTTLE.x + THROTTLE.w - 4, THROTTLE.y + 4, THR_H])], { size: 0.45 }));
const knob = () => {
  const [x, y] = [0, SLOT.y];
  return S(k.cylinder(x, y, 1.6, THR_H - 1, 8, P, 16), { tone: "mid", crease: "none" }) + S(k.cylinder(x, y, 5, THR_H + 7, 6, P, 32, 0.5), { tone: "hi", crease: "lo" }) + Ln(k.knurl(x, y, 5, THR_H + 7.4, THR_H + 12.6, 30, P), { tone: "lo" });
};
front.push(`<g data-part="knob" transform="${k.translateAlong(P, [SLOT.from, 0, 0])}">${knob()}</g>`);

const LABEL = { x: -150, y: 76, w: 58, d: 18, r: 1.5 };
front.push(S(k.slabOf(LABEL, 0, 1, P, 3), { tone: "mid" }));
front.push(Ln(k.planOutline(k.insetPlan(LABEL, 1.6), 1, P), { tone: "faint" }));
front.push(k.faceTextSvg(k.topMatrix([LABEL.x + 5, LABEL.y + 11], 1, P, "x"), "MT-800", { size: 5, tone: "lo" }));
front.push(Ln([0, 1].map((row) => k.onTop([[LABEL.x + 32, LABEL.y + 6 + row * 4], [LABEL.x + (row ? 46 : 52), LABEL.y + 6 + row * 4]], 1, P)).join(""), { tone: "lo", free: true }));
front.push(Dots([at([LABEL.x + 2.6, LABEL.y + LABEL.d / 2, 1]), at([LABEL.x + LABEL.w - 2.6, LABEL.y + LABEL.d / 2, 1])], { size: 0.45 }));

// ── Page.
const LABEL_TEXT =
  "Un microturborreactor de 800 newtons de empuje, cortado por la mitad como un motor de exposición, sobre un banco de empuje: base con patas, dos raíles, un carro sobre cuatro patines y dos cunas en V. Dentro se ven la toma de aire, el compresor centrífugo, el difusor, la cámara de combustión anular con sus tubos vaporizadores, los álabes guía, la turbina axial, el eje con sus dos rodamientos y la tobera con su cono de cola. El carro empuja una célula de carga cuya aguja marca el empuje; un mando de gases fija las revoluciones.";

const backSvg = k.figureSvg({ width: W, height: H, label: LABEL_TEXT, body: back.join(""), className: "mt-back" });
const frontSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="iso-svg mt-front" viewBox="0 0 ${W} ${H}" aria-hidden="true">${front.join("")}</svg>`;

const unit = (vector) => {
  const o = at([0, 0, 0]);
  const p = at(vector);
  return [p[0] - o[0], p[1] - o[1]];
};
const DATA = {
  W,
  H,
  P,
  camera: glCamera(P),
  axis: { o: ENG.o, a: ENG.a, u: ENG.u, v: ENG.v },
  sExit: S_EXIT,
  exitR: 44.6,
  liner: { s0: 102.5, s1: 232, rIn: 27.5, rOut: 52 },
  plumeEnd: PLUME_END,
  phases: PHASES,
  wheelBlades: WHEEL_BLADES,
  turbineBlades: TURBINE_BLADES,
  wheelFrames,
  turbineFrames,
  slot: [SLOT.from, SLOT.to],
  dial: { at: DIAL, r: DIAL_R, top: DIAL_TOP, from: SWEEP_FROM, sweep: SWEEP, full: 1000 },
  ex: unit([1, 0, 0]),
};

const MODEL = readFileSync(join(HERE, "model.mjs"), "utf8").replace(/^export /gm, "");
const CSS = readFileSync(join(HERE, "turbojet.css"), "utf8");
const LIVE = readFileSync(join(HERE, "live.js"), "utf8").replace("__DATA__", JSON.stringify(DATA));
const full = M.engineAt(M.N_MAX);
const stage = `<div class="mt-stage" tabindex="0" role="slider" aria-label="Microturbina en banco de empuje. Mueve el puntero de izquierda a derecha o usa las flechas para abrir gases; Inicio para ralentí, Fin para potencia máxima." aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${backSvg}<canvas class="mt-gl" aria-hidden="true"></canvas>${frontSvg}</div>`;
const caption = `El aire entra por la boca acampanada y el compresor centrífugo, a ${Math.round(M.N_MAX / 1000)}.000 rpm, lo lanza hacia fuera a ${Math.round(full.tip)} m/s: el difusor convierte esa velocidad en presión, ${full.pr.toFixed(1).replace(".", ",")} veces la atmosférica. En la cámara anular los tubos vaporizadores queman ${full.litresPerMin.toFixed(1).replace(".", ",")} L/min de queroseno y el gas llega a ${Math.round(full.titC)} °C a los álabes guía. La turbina le roba ${Math.round(full.drop)} °C para mover el compresor, que absorbe ${Math.round(full.power / 1000)} kW, y la tobera acelera lo que queda a ${Math.round(full.ve)} m/s. Empuje = caudal × velocidad de salida: ${full.flow.toFixed(2).replace(".", ",")} kg/s × ${Math.round(full.ve)} m/s ≈ ${M.THRUST_MAX} N, unos 82 kgf. Ciclo de Brayton con pérdidas reales; el rotor se dibuja 2.000 veces más lento.`;
const body = k.plateHtml({
  fig: "Fig 1",
  title: "Microturbina · 800 N",
  hint: "Mueve el puntero para abrir gases",
  readout: "33.000 rpm · 59 N",
  keys: [
    { mark: "lit", label: "Aguja: el empuje que mide la célula de carga" },
    { mark: "dashed", label: "Recorrido del aire y del gas" },
    { mark: "raised", label: "Rotor: compresor, eje y turbina, una sola pieza" },
  ],
  caption,
  body: stage,
});
const page = k.pageHtml({ title: "Microturbina de 800 N", theme: THEME, body: `<style>${CSS}</style>${body}`, script: kitScript() + glScript() + MODEL + LIVE, width: 980 }).replace('<html lang="en">', '<html lang="es">')
  .replace("</title>", '</title><meta name="claude:search" content="Ilustración isométrica interactiva de un microturborreactor de 800 N cortado por la mitad sobre un banco de empuje. Al mover el puntero se abren gases: suben las revoluciones, el empuje, la temperatura de escape y el consumo, gira el compresor, arde la cámara de combustión y la aguja de la célula de carga marca los newtons. Diagrama técnico en corte de una turbina de aeromodelismo (jet engine cutaway, Brayton cycle).">');
const name = THEME === "light" ? "micro-turbojet-light.html" : "micro-turbojet.html";
writeFileSync(join(HERE, name), page);
console.log("wrote", name, `${(page.length / 1024).toFixed(0)} KB`);
