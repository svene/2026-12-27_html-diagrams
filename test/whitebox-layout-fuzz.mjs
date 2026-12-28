// Runs the layout on random microservices and checks the result.   node test/whitebox-layout-fuzz.mjs
// Checks: boxes don't overlap, no line runs through a box, lines end on their boxes and on
// the right section, no line is missing,
// duplicated or doubles back, ports sit on the border, parts are inside it, topics and systems outside.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../lib/microservice-whitebox.js', import.meta.url), 'utf8');
// The layout is private to the script, so cut it out between these two markers.
const start = src.indexOf('const PORT_SPACING'), end = src.indexOf('  // ───────────────────────────── Elements');
if (start < 0 || end < 0) throw new Error('Layout markers not found');
const layout = new Function(src.slice(start, end) + ';return layout')();

let seed = 1;
const random = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (from, k) => [...new Set(Array.from({ length: from.length ? k : 0 }, () => from[random(from.length)]))];

function randomMicroservice() {
  const make = (kind, count, h) => Array.from({ length: count }, (_, i) =>
    ({ id: kind + i, kind, w: 60 + random(200), h: h + random(30) }));
  const ins = make('in', random(8), 26), parts = make('part', random(10), 36), outs = make('out', random(8), 26);
  // Some parts have sections: the first row is the title, the others have ids of their own.
  for (const p of parts) if (random(2)) {
    let y = 1;
    p.rows = Array.from({ length: 2 + random(5) }, (_, i) => {
      const row = { id: i ? `${p.id}.${i}` : p.id, y, h: 24 + random(40) };
      y += row.h;
      return row;
    });
    p.h = y + 1;
  }
  const rowsOf = n => (n.rows ?? [n]).map(({ id }) => ({ id, node: n }));
  const partRows = parts.flatMap(rowsOf);
  const sources = ins.length ? make('source', random(5), 26) : [], targets = outs.length ? make('target', random(5), 26) : [];
  const links = [];
  const connect = (a, bs) => { for (const b of bs) if ((a.node ?? a) !== (b.node ?? b)) links.push({ from: a.id, to: b.id }); };
  for (const n of ins) connect(n, pick([...partRows, ...partRows, ...outs], random(3)));
  for (const n of partRows) connect(n, pick([...partRows, ...outs], random(4)));
  for (const n of sources) connect(n, pick(ins, 1 + random(2)));
  for (const n of targets) for (const p of pick(outs, 1 + random(2))) connect(p, [n]);
  return { nodes: [...sources, ...ins, ...parts, ...outs, ...targets], links, header: { w: 80 + random(300), h: 50 } };
}

function sample(d) {
  const tokens = d.match(/[MHC]|-?[\d.]+(?:e-?\d+)?/g), points = [], directions = new Set();
  let x, y;
  for (let j = 0; j < tokens.length;) {
    const command = tokens[j++];
    if (command === 'M') { x = +tokens[j++]; y = +tokens[j++]; points.push([x, y]); continue; }
    const [a, b, c, e, X, Y] = command === 'H'
      ? [x, y, +tokens[j], y, +tokens[j++], y] : tokens.slice(j, j += 6).map(Number);
    if (X !== x) directions.add(Math.sign(X - x));
    for (let k = 1; k <= 20; k++) {
      const u = k / 20, v = 1 - u;
      points.push([v ** 3 * x + 3 * v * v * u * a + 3 * v * u * u * c + u ** 3 * X,
                   v ** 3 * y + 3 * v * v * u * b + 3 * v * u * u * e + u ** 3 * Y]);
    }
    x = X; y = Y;
  }
  return { points, directions };
}

const bad = {}, runs = 3000;
let maxMs = 0;
for (let run = 0; run < runs; run++) {
  const fail = what => (bad[what] ??= new Set()).add(run);
  const { nodes, links, header } = randomMicroservice();
  const t0 = performance.now();
  const result = layout(nodes, links, header);
  maxMs = Math.max(maxMs, performance.now() - t0);
  const rows = new Map(nodes.flatMap(n => (n.rows ?? [{ id: n.id, y: 0, h: n.h }]).map(row => [row.id, { ...row, node: n.id }])));
  const { box, width, height } = result, boxes = [...result.nodes];

  for (const b of [box, ...result.nodes.values()]) {
    if (![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.x < 0 || b.y < 0 || b.x + b.w > width + 1 || b.y + b.h > height + 1) fail('bounds');
  }
  if (box.w < header.w) fail('title does not fit');
  boxes.forEach(([, p], a) => boxes.slice(a + 1).forEach(([, q]) => {
    if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) fail('overlap');
  }));
  for (const { id, kind } of nodes) {
    const n = result.nodes.get(id), right = n.x + n.w, boxRight = box.x + box.w, middle = n.x + n.w / 2;
    if (kind === 'source' ? right >= box.x : kind === 'target' ? n.x <= boxRight
      : kind === 'in' ? Math.abs(middle - box.x) > 1 : kind === 'out' ? Math.abs(middle - boxRight) > 1
      : n.x <= box.x || right >= boxRight) fail(`${kind} on the wrong side of the border`);
    if (!['source', 'target'].includes(kind) && (n.y < box.y + header.h || n.y + n.h > box.y + box.h)) fail('sticks out or covers title');
  }

  if (result.edges.length !== links.length) fail('edge count');
  if (new Set(result.edges.map(e => e.d)).size !== links.length) fail('duplicate line');
  for (const e of result.edges) {
    const { points, directions } = sample(e.d);
    if (directions.size > 1) fail('direction flips');
    for (const [, b] of boxes) {
      if (points.some(([x, y]) => x > b.x + 1 && x < b.x + b.w - 1 && y > b.y + 1 && y < b.y + b.h - 1)) fail('line through box');
    }
    for (const [[x, y], id] of [[points[0], e.from], [points.at(-1), e.to]]) {
      const row = rows.get(id), n = result.nodes.get(row.node), top = n.y + row.y;
      if (y < top || y > top + row.h || Math.min(Math.abs(x - n.x), Math.abs(x - n.x - n.w)) > 1) fail('line end off box');
    }
  }
}
console.log({ runs, maxMs: maxMs.toFixed(1), bad: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, [v.size, [...v].slice(0, 5)]])) });
process.exitCode = Object.keys(bad).length ? 1 : 0;
