// A turned part cut in half by the plane that holds its axis and faces the viewer.
// The frame's u lies in the cut plane and its v points away from the viewer, so the
// half that is kept runs over angles 0..π. What shows is what a sectioned display
// engine shows: the two flat cut faces in the plane and the concave inside of the
// far half. Returns the kit's SolidPaths, so solidSvg paints it.
import { iso, pathOf } from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";

const PI = Math.PI;

const areaOf = (points) => {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const [x0, y0] = points[index];
    const [x1, y1] = points[(index + 1) % points.length];
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
};
const wound = (points) => (areaOf(points) < 0 ? [...points].reverse() : points);
const closed = (points) => pathOf(wound(points), true);

export function cutFrame(origin, axis, P) {
  const V = G.viewOf(P);
  const a = G.unit3(axis);
  const across = G.unit3(G.sub3(V, G.mul3(a, G.dot3(V, a))));
  const u = G.unit3(G.cross3(across, a));
  return { o: origin, a, u: G.dot3(u, [0, 0, 1]) >= 0 ? u : G.mul3(u, -1), v: G.mul3(across, -1) };
}

// poly: closed [s, r, smooth?] polygon in the meridian half-plane (r >= 0).
export function halfSection(poly, F, P, { steps = 56 } = {}) {
  const V = G.viewOf(P);
  const count = poly.length;
  const ccw = areaOf(poly.map(([s, r]) => [s, r])) > 0;
  const at = (point, angle) => iso(G.pointOf(F, point[0], point[1], angle), P);
  const angleAt = (j) => (j / steps) * PI;
  const shades = [[], [], [], [], []];
  const fill = [];
  const visible = [];
  const toneOf = [];
  // A run of edges joined by smooth vertices is one curved surface: shade it from the
  // run's mean normal so its tone bands are clean meridian strips, not a staircase.
  const normalOf = (i) => {
    const A = poly[i];
    const B = poly[(i + 1) % count];
    const ds = B[0] - A[0];
    const dr = B[1] - A[1];
    const length = Math.hypot(ds, dr) || 1;
    return [(ccw ? dr : -dr) / length, (ccw ? -ds : ds) / length];
  };
  const runOf = new Array(count).fill(-1);
  let runs = 0;
  for (let i = 0; i < count; i++) {
    if (runOf[i] >= 0) continue;
    runOf[i] = runs;
    for (let j = i; poly[(j + 1) % count][2] && runOf[(j + 1) % count] < 0; j = (j + 1) % count) runOf[(j + 1) % count] = runs;
    for (let j = i; poly[j][2] && runOf[(j - 1 + count) % count] < 0; j = (j - 1 + count) % count) runOf[(j - 1 + count) % count] = runs;
    runs++;
  }
  const mean = Array.from({ length: runs }, (_, run) => {
    let ms = 0;
    let mr = 0;
    poly.forEach((_, i) => {
      if (runOf[i] !== run) return;
      const [a, b] = normalOf(i);
      ms += a;
      mr += b;
    });
    const length = Math.hypot(ms, mr) || 1;
    return [ms / length, mr / length];
  });
  for (let i = 0; i < count; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % count];
    const ds = B[0] - A[0];
    const dr = B[1] - A[1];
    const length = Math.hypot(ds, dr);
    const row = new Array(steps).fill(false);
    const tones = new Array(steps).fill(-1);
    if (length > 1e-9 && (A[1] > 1e-6 || B[1] > 1e-6)) {
      const [ns, nr] = normalOf(i);
      const [ts, tr] = mean[runOf[i]];
      for (let j = 0; j < steps; j++) {
        const radial = G.radialOf(F, angleAt(j + 0.5));
        const normal = G.add3(G.mul3(F.a, ns), G.mul3(radial, nr));
        if (G.dot3(normal, V) > 1e-6) {
          row[j] = true;
          tones[j] = G.toneOf(G.add3(G.mul3(F.a, ts), G.mul3(radial, tr)), P);
        }
      }
      // Merge runs of facets into strips: one per run for the fill, one per tone run for the shades.
      const strip = (j0, j1) => {
        const points = [];
        for (let j = j0; j <= j1; j++) points.push(at(A, angleAt(j)));
        for (let j = j1; j >= j0; j--) points.push(at(B, angleAt(j)));
        return points;
      };
      let j = 0;
      while (j < steps) {
        if (!row[j]) {
          j++;
          continue;
        }
        let end = j;
        while (end + 1 < steps && row[end + 1]) end++;
        fill.push(closed(strip(j, end + 1)));
        let k = j;
        while (k <= end) {
          let last = k;
          while (last + 1 <= end && tones[last + 1] === tones[k]) last++;
          shades[tones[k]].push(closed(strip(k, last + 1)));
          k = last + 1;
        }
        j = end + 1;
      }
    }
    visible.push(row);
    toneOf.push(tones);
  }
  const faces = [0, PI].map((angle) => poly.map((point) => at(point, angle)));
  const top = faces.map(closed).join("");
  const outline = [];
  const crease = [];
  for (let i = 0; i < count; i++) {
    const before = visible[(i - 1 + count) % count];
    const after = visible[i];
    const point = poly[i];
    if (point[1] < 1e-6) continue;
    let run = null;
    let kind = "";
    const flush = () => {
      if (run && run.length > 1) (kind === "edge" ? outline : crease).push(pathOf(run));
      run = null;
    };
    for (let j = 0; j < steps; j++) {
      const edge = before[j] !== after[j];
      const fold = before[j] && after[j] && !point[2];
      const now = edge ? "edge" : fold ? "crease" : "";
      if (now !== kind) {
        flush();
        kind = now;
      }
      if (!now) continue;
      if (!run) run = [at(point, angleAt(j))];
      run.push(at(point, angleAt(j + 1)));
    }
    flush();
  }
  // The shell (the far half's inside) and the cut faces are separate solids, so every
  // shell can be painted before every cut face: the faces lie in the plane nearest the viewer.
  return {
    shell: { fill: fill.join(""), shades: shades.slice(0, 4).map((list) => list.join("")), top: shades[4].join(""), crease: crease.join(""), outline: outline.join("") },
    face: { fill: top, shades: ["", "", "", ""], top, crease: "", outline: faces.map((face) => pathOf(face, true)).join("") },
  };
}

// The far half of a ring on a concave inner surface, as a polyline: seams and hole rows.
export function farArc(F, s, r, P, { from = 0, to = PI, steps = 40 } = {}) {
  const points = [];
  for (let j = 0; j <= steps; j++) points.push(iso(G.pointOf(F, s, r, from + ((to - from) * j) / steps), P));
  return pathOf(points);
}
