/*
 * <microservice-whitebox>: the inside of one microservice, from its incoming to its outgoing ports.
 *
 *   <microservice-whitebox name="Order">
 *     <inbound-rest method="POST" path="/orders" to="service"></inbound-rest>
 *     <inbound-kafka topic="payment.completed" to="service"></inbound-kafka>
 *     <service-part id="service" name="OrderService" to="created db"></service-part>
 *     <outbound-kafka id="created" topic="order.created"></outbound-kafka>
 *     <outbound-port id="db" type="SQL" name="orders" system="PostgreSQL"></outbound-port>
 *   </microservice-whitebox>
 *
 * A part can have sections, for example one per method, each with lines of its own:
 *
 *   <service-part name="OrderReceiver">
 *     <part-section id="create" name="create" to="service"></part-section>
 *   </service-part>
 *
 * Classic script on purpose: pages also work when opened directly from disk (file://).
 * Independent of microservice-landscape.js; both can be used on the same page.
 */
(() => {
  'use strict';

  // ───────────────────────────── Layout (pure, no DOM) ─────────────────────────────
  //
  // Layered graph layout. The columns are, from left to right:
  //   outside (sources) | inbound ports | parts, one or more columns | outbound ports | outside (targets)
  // The border of the microservice runs through the middle of the two port columns.
  // An edge that has to cross a column gets a "lane" node there, which takes up space like
  // any other node. That is what keeps lines from running through boxes.

  const PORT_SPACING = 14;
  const BOX_PADDING = 22;
  const sum = xs => xs.reduce((a, b) => a + b, 0);

  /**
   * nodes: [{id, kind: 'source' | 'in' | 'part' | 'out' | 'target', w, h, rows?: [{id, y, h}]}]
   *   rows: where the lines of a box with sections attach, from top to bottom, y from the top of the box;
   *   the row for the box itself has the id of the node. Without rows, lines use the whole side.
   * links: [{from: id, to: id}], ids of nodes or rows; they only lead from left to right, except between
   *   parts, and never from a node to itself
   * header: {w, h}, space for the title at the top of the microservice
   * Returns {width, height, box: {x, y, w, h}, nodes: Map(id → {x, y, w, h}), edges: [{from, to, d}]}
   */
  function layout(nodeList, links, header) {
    const nodes = new Map(nodeList.map(n => [n.id, { ...n, segments: [] }]));
    // Where the lines of an id attach: the node, the middle and height of the row, and how far down it is (0 to 1).
    const anchors = new Map();
    for (const node of nodes.values()) for (const { id, y, h } of node.rows ?? [{ id: node.id, y: 0, h: node.h }]) {
      anchors.set(id, { node, y: y + h / 2 - node.h / 2, h, down: (y + h / 2) / node.h });
    }
    const nodeOf = id => anchors.get(id).node;
    const partColumns = assignColumns(nodes, links.map(({ from, to }) => ({ from: nodeOf(from).id, to: nodeOf(to).id })));
    const layers = Array.from({ length: partColumns + 4 }, () => []);
    const place = n => layers[n.layer].push(n);
    for (const n of nodes.values()) place(n);

    const segments = [];
    const edges = links.map(({ from, to }) => {
      const source = nodeOf(from), target = nodeOf(to);
      const dir = Math.sign(target.layer - source.layer);
      const chain = [source];
      for (let l = source.layer + dir; l !== target.layer; l += dir) {
        const lane = { kind: 'lane', layer: l, w: 0, h: 4, segments: [] };
        place(lane);
        chain.push(lane);
      }
      chain.push(target);
      const middle = { y: 0, h: 4, down: 0.5 };
      const anchorAt = i => (i === 0 ? anchors.get(from) : i === chain.length - 1 ? anchors.get(to) : middle);
      const steps = [];
      for (let i = 1; i < chain.length; i++) {
        const [l, r] = dir > 0 ? [i - 1, i] : [i, i - 1], left = chain[l], right = chain[r];
        const seg = { left, right, leftAnchor: anchorAt(l), rightAnchor: anchorAt(r), leftPort: 0, rightPort: 0 };
        segments.push(seg);
        steps.push(seg);
        left.segments.push(seg);
        right.segments.push(seg);
      }
      return { from, to, chain, steps, dir };
    });

    orderLayers(layers, segments);
    assignPorts(nodes.values());
    const { height, top, bottom } = assignY(layers, header);
    const { width, left, right } = assignX(layers, segments, header);

    return {
      width, height,
      box: { x: left, y: top, w: right - left, h: bottom - top },
      nodes: new Map([...nodes].map(([id, n]) => [id, { x: n.x, y: n.y - n.h / 2, w: n.w, h: n.h }])),
      edges: edges.map(e => ({ from: e.from, to: e.to, d: edgePath(e, layers) })),
    };
  }

  /** Sets the layer of every node and returns the number of columns with parts. */
  function assignColumns(nodes, links) {
    const parts = [...nodes.values()].filter(n => n.kind === 'part');
    const next = new Map(parts.map(p => [p.id, new Set()]));
    const hasInput = new Set(), hasOutput = new Set();
    for (const { from, to } of links) {
      if (next.has(from) && next.has(to)) next.get(from).add(to);
      if (nodes.get(from).kind === 'in') hasInput.add(to);
      if (nodes.get(to).kind === 'out') hasOutput.add(from);
    }

    // Start at the parts behind the inbound ports, so that cycles are broken in the direction of
    // the data. Edges that close a cycle are ignored here and run backwards.
    const state = new Map(), order = [], runsBack = new Set();
    const visit = id => {
      state.set(id, 'open');
      for (const c of [...next.get(id)]) {
        if (state.get(c) === 'open') { next.get(id).delete(c); runsBack.add(id); }
        else if (!state.has(c)) visit(c);
      }
      state.set(id, 'done');
      order.unshift(id);
    };
    for (const p of [...parts.filter(p => hasInput.has(p.id)), ...parts]) if (!state.has(p.id)) visit(p.id);

    // Longest path from the left.
    const column = new Map(parts.map(p => [p.id, 0]));
    for (const id of order) for (const c of next.get(id)) {
      hasInput.add(c);
      column.set(c, Math.max(column.get(c), column.get(id) + 1));
    }
    const count = Math.max(0, ...[...column.values()].map(c => c + 1));
    for (const id of order) {
      const following = [...next.get(id)].map(c => column.get(c));
      // Parts that only serve outbound ports line up next to them.
      if (!following.length && hasOutput.has(id) && !runsBack.has(id)) column.set(id, count - 1);
      // Parts without input (a scheduler, say) move next to the first part they call.
      if (following.length && !hasInput.has(id)) column.set(id, Math.min(...following) - 1);
    }

    const layerOf = { source: 0, in: 1, out: count + 2, target: count + 3 };
    for (const n of nodes.values()) n.layer = layerOf[n.kind] ?? column.get(n.id) + 2;
    return count;
  }

  /** Position of the ends of a segment within their layers; the rows of a box count as well. */
  const leftEnd = s => s.left.order + s.leftAnchor.down;
  const rightEnd = s => s.right.order + s.rightAnchor.down;

  /** Reorder nodes within their layers to reduce line crossings. */
  function orderLayers(layers, segments) {
    const index = () => layers.forEach(layer => layer.forEach((n, i) => { n.order = i; }));
    const gaps = layers.map((_, l) => segments.filter(s => s.left.layer === l));
    const crossingsIn = segs => {
      let count = 0;
      for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i], b = segs[j];
        if ((leftEnd(a) - leftEnd(b)) * (rightEnd(a) - rightEnd(b)) < 0) count++;
      }
      return count;
    };
    // Swapping two neighbours in a layer only changes the crossings between their own lines.
    const crossingsBetween = (m, n) => {
      let count = 0;
      for (const a of m.segments) for (const b of n.segments) {
        if ((a.left === m) !== (b.left === n)) continue; // on different sides
        if ((leftEnd(a) - leftEnd(b)) * (rightEnd(a) - rightEnd(b)) < 0) count++;
      }
      return count;
    };
    const total = () => sum(gaps.map(crossingsIn));

    index();
    let best = total(), snapshot = layers.map(l => [...l]);
    for (let sweep = 0; sweep < 12 && best > 0; sweep++) {
      const leftToRight = sweep % 2 === 0;
      for (const layer of leftToRight ? layers : [...layers].reverse()) {
        for (const n of layer) {
          const others = n.segments.filter(s => (leftToRight ? s.left : s.right) !== n).map(leftToRight ? leftEnd : rightEnd);
          n.rank = others.length ? sum(others) / others.length : n.order + 0.5;
        }
        layer.sort((a, b) => a.rank - b.rank || a.order - b.order);
        layer.forEach((n, i) => { n.order = i; });
      }
      for (let l = 0; l < layers.length; l++) for (let i = 1; i < layers[l].length; i++) {
        const layer = layers[l], pair = [layer[i - 1], layer[i]], before = crossingsBetween(...pair);
        const swap = () => {
          [layer[i - 1], layer[i]] = [layer[i], layer[i - 1]];
          layer[i - 1].order = i - 1;
          layer[i].order = i;
        };
        swap();
        if (crossingsBetween(...pair) >= before) swap();
      }
      if (total() < best) { best = total(); snapshot = layers.map(l => [...l]); }
    }
    snapshot.forEach((l, i) => { layers[i] = l; });
    index();
  }

  /** Spread the lines along the sides of a box or its rows, in the order of what they lead to. */
  function assignPorts(nodes) {
    for (const n of nodes) for (const side of ['left', 'right']) {
      const [port, anchor, otherEnd] = side === 'left' ? ['rightPort', 'rightAnchor', leftEnd] : ['leftPort', 'leftAnchor', rightEnd];
      const segs = n.segments.filter(s => s[side] !== n).sort((a, b) => otherEnd(a) - otherEnd(b));
      for (const [{ y, h }, group] of Map.groupBy(segs, s => s[anchor])) {
        const spacing = Math.min(PORT_SPACING, (h - 10) / group.length);
        group.forEach((s, i) => { s[port] = y + (i - (group.length - 1) / 2) * spacing; });
      }
    }
  }

  /** Pull every node level with its neighbours, as far as order and minimum gaps allow. */
  function assignY(layers, header) {
    const gap = (a, b) => (a.kind === 'part' && b.kind === 'part' ? 24 : 14);
    for (const layer of layers) {
      let y = 0;
      layer.forEach((n, i) => {
        y += i ? (layer[i - 1].h + n.h) / 2 + gap(layer[i - 1], n) : 0;
        n.stack = n.y = y;
      });
      for (const n of layer) n.y -= y / 2;
    }
    const weight = s => (s.left.kind === 'lane') + (s.right.kind === 'lane') === 2 ? 20
      : s.left.kind === 'lane' || s.right.kind === 'lane' ? 3 : 1;

    for (let sweep = 0; sweep < 300; sweep++) {
      for (const layer of sweep % 2 ? [...layers].reverse() : layers) {
        // Least squares under "keep at least the stacked distance": pool adjacent violators.
        const blocks = [];
        for (const n of layer) {
          let w = 0, pull = 0;
          for (const s of n.segments) {
            const level = s.left === n ? s.right.y + s.rightPort - s.leftPort : s.left.y + s.leftPort - s.rightPort;
            w += weight(s);
            pull += weight(s) * level;
          }
          const block = w ? { w, y: pull / w - n.stack, nodes: [n] } : { w: 0.01, y: n.y - n.stack, nodes: [n] };
          while (blocks.length && blocks.at(-1).y > block.y) {
            const prev = blocks.pop();
            block.y = (prev.y * prev.w + block.y * block.w) / (prev.w + block.w);
            block.w += prev.w;
            block.nodes.unshift(...prev.nodes);
          }
          blocks.push(block);
        }
        for (const b of blocks) for (const n of b.nodes) n.y = b.y + n.stack;
      }
    }

    const topOf = ns => Math.min(...ns.map(n => n.y - n.h / 2));
    const bottomOf = ns => Math.max(...ns.map(n => n.y + n.h / 2));
    const all = layers.flat(), inner = layers.slice(1, -1).flat();
    if (!inner.length) return { height: header.h, top: 0, bottom: header.h };
    const start = Math.min(topOf(all), topOf(inner) - header.h);
    for (const n of all) n.y = Math.round(n.y - n.h / 2 - start) + n.h / 2;
    const bottom = Math.ceil(bottomOf(inner)) + BOX_PADDING;
    return { height: Math.max(bottom, Math.ceil(bottomOf(all))), top: Math.floor(topOf(inner)) - header.h, bottom };
  }

  function assignX(layers, segments, header) {
    const last = layers.length - 1;
    let x = 0, left = 0, right = 0;
    layers.forEach((layer, l) => {
      layer.w = Math.max(0, ...layer.map(n => n.w));
      const outerGap = l === 1 ? layers[0].length : l === last ? layer.length : l;
      if (outerGap) {
        // Steep lines need a wider gap to stay readable.
        const rise = Math.max(0, ...segments.filter(s => s.right.layer === l)
          .map(s => Math.abs(s.left.y + s.leftPort - s.right.y - s.rightPort)));
        x += Math.round(Math.min(90, Math.max(40, rise * 0.3)));
      }
      if (l === last - 1) x = Math.max(x, Math.ceil(left + header.w - layer.w / 2));
      layer.x = x;
      if (l === 1) left = Math.round(x + layer.w / 2);
      if (l === last - 1) right = Math.round(x + layer.w / 2);
      for (const n of layer) {
        // Boxes in a column share its width; what is outside stays close to the microservice.
        if (n.kind === 'source') n.x = x + layer.w - n.w;
        else if (n.kind === 'lane' || n.kind === 'target') n.x = x;
        else { n.x = x; n.w = layer.w; }
      }
      x += layer.w;
    });
    return { width: Math.ceil(x), left, right };
  }

  /** Curves only in the gaps between layers; straight and level while crossing a layer. */
  function edgePath({ chain, steps, dir }, layers) {
    const leaving = l => (dir > 0 ? layers[l].x + layers[l].w : layers[l].x);
    const entering = l => (dir > 0 ? layers[l].x : layers[l].x + layers[l].w);
    const first = chain[0], last = chain.at(-1);
    let d = '';
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i], seg = steps[i - 1];
      const y1 = a.y + (dir > 0 ? seg.leftPort : seg.rightPort);
      const y2 = b.y + (dir > 0 ? seg.rightPort : seg.leftPort);
      if (a === first) d += `M${dir > 0 ? a.x + a.w : a.x} ${y1}`;
      const x1 = leaving(a.layer), x2 = entering(b.layer), mid = (x1 + x2) / 2;
      d += `H${x1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
      const end = dir > 0 ? b.x : b.x + b.w;
      if (b === last && end !== x2) d += `H${end}`;
    }
    return d;
  }

  // ───────────────────────────── Elements ─────────────────────────────

  const FONT = 'var(--mw-font, system-ui, sans-serif)';
  const MONO = 'var(--mw-mono, ui-monospace, "Cascadia Code", Menlo, Consolas, monospace)';
  const TEXT = 'var(--mw-text, light-dark(#1b2430, #e3e8ef))';
  const MUTED = 'var(--mw-muted, light-dark(#5a6675, #9aa6b5))';
  const BOX = 'var(--mw-box, light-dark(#ffffff, #1f252e))';
  const PART = 'var(--mw-part, light-dark(#eef2f7, #2b333f))';
  const BORDER = 'var(--mw-border, light-dark(#b3bcc8, #4b5665))';
  const PAGE = 'var(--mw-background, light-dark(#f6f7f9, #14181e))';
  const LINE = 'var(--mw-line, light-dark(#5f6f84, #8e9db0))';
  const KAFKA = 'var(--mw-kafka, light-dark(#a8480a, #f2a765))';

  const INBOUND = ['inbound-rest', 'inbound-kafka', 'inbound-port'];
  const OUTBOUND = ['outbound-rest', 'outbound-kafka', 'outbound-port'];
  const kindOf = el => (INBOUND.includes(el.localName) ? 'in' : OUTBOUND.includes(el.localName) ? 'out'
    : el.localName === 'service-part' ? 'part' : el.localName === 'cron-job' ? 'source' : null);
  /** What the "to" of each kind may lead to. */
  const LEADS_TO = { source: ['in'], in: ['part', 'section', 'out'], part: ['part', 'section', 'out'], section: ['part', 'section', 'out'] };

  class ShadowElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${this.constructor.css}</style>${this.constructor.html}`;
    }
    $(selector) { return this.shadowRoot.querySelector(selector); }
    /** Every observed attribute is shown in the shadow element with that id. */
    attributeChangedCallback(name, _, value) { this.$(`#${name}`).textContent = value ?? ''; }
  }

  class Port extends ShadowElement {
    static css = `
      :host { display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: max-content; padding: 3px 10px;
              font: 12px/1.5 ${MONO}; white-space: nowrap; color: ${TEXT}; background: ${BOX};
              border: 1.5px solid ${BORDER}; border-radius: 5px; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: 2px; }
      #method, #type { font-weight: 700; text-transform: uppercase; color: ${MUTED}; }
      #note { font-family: ${FONT}; color: ${MUTED}; }
      span:empty { display: none; }`;
  }

  class RestPort extends Port {
    static observedAttributes = ['method', 'path', 'note'];
    static html = '<span id="method"></span><span id="path"></span><span id="note"></span>';
    static css = `${Port.css}
      :host([method="GET" i]) #method { color: light-dark(#1761b0, #7db8f5); }
      :host([method="POST" i]) #method { color: light-dark(#1b7340, #71cf98); }
      :host(:is([method="PUT" i], [method="PATCH" i])) #method { color: light-dark(#7a4fb5, #c3a3f0); }
      :host([method="DELETE" i]) #method { color: light-dark(#b8283a, #f58d99); }`;
  }

  class KafkaPort extends Port {
    static observedAttributes = ['note'];
    static html = '<span id="type">Kafka</span><span id="note"></span>';
    static css = `${Port.css}
      :host { border-color: ${KAFKA}; }
      #type { color: ${KAFKA}; }`;
  }

  class OtherPort extends Port {
    static observedAttributes = ['type', 'name', 'note'];
    static html = '<span id="type"></span><span id="name"></span><span id="note"></span>';
  }

  class ServicePart extends ShadowElement {
    static observedAttributes = ['name', 'note'];
    static html = '<div id="head"><div id="name"></div><div id="note"></div></div><slot></slot>';
    static css = `
      :host { display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; min-width: 110px;
              width: max-content; overflow: hidden; font-family: ${FONT}; color: ${TEXT}; background: ${PART};
              border: 1.5px solid ${BORDER}; border-radius: 6px; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: 2px; }
      #head { padding: 8px 12px; }
      ::slotted(*) { transition: opacity .15s; }
      ::slotted([data-dimmed]) { opacity: .22; }
      @media (prefers-reduced-motion: reduce) { ::slotted(*) { transition: none; } }
      #name { font-size: 13.5px; font-weight: 600; line-height: 1.35; }
      #note { font-size: 12px; line-height: 1.4; color: ${MUTED}; }
      #note:empty { display: none; }`;
  }

  /** A row inside a part with lines of its own, for example a method. */
  class PartSection extends ShadowElement {
    static observedAttributes = ['name', 'note'];
    static html = '<span id="name"></span><span id="note"></span>';
    static css = `
      :host { display: flex; align-items: center; gap: 8px; box-sizing: border-box; padding: 3px 12px; cursor: default;
              font: 12.5px/1.5 ${FONT}; white-space: nowrap; color: ${TEXT}; background: ${BOX}; border-top: 1px solid ${BORDER}; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: -3px; }
      #note { font-size: 12px; color: ${MUTED}; }
      #note:empty { display: none; }`;
  }

  /** A scheduled job outside the microservice that calls its inbound ports. */
  class CronJob extends ShadowElement {
    static observedAttributes = ['name', 'schedule'];
    static html = '<div><span id="type">Cron</span> <span id="name"></span></div><div id="schedule"></div>';
    static css = `
      :host { display: flex; flex-direction: column; justify-content: center; box-sizing: border-box; width: max-content;
              padding: 4px 12px; font: 13px/1.4 ${FONT}; white-space: nowrap; color: ${TEXT}; background: ${PAGE};
              border: 1.5px dashed ${BORDER}; border-radius: 6px; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: 2px; }
      #type { margin-right: 4px; font: 700 12px/1.4 ${MONO}; text-transform: uppercase; color: ${MUTED}; }
      #schedule { font: 12px/1.4 ${MONO}; color: ${MUTED}; }
      #schedule:empty { display: none; }`;
  }

  class MicroserviceWhitebox extends ShadowElement {
    static observedAttributes = ['name', 'note'];
    static html = `
      <ul id="problems" hidden></ul>
      <div id="frame"><div id="stage">
        <div id="box"><header><div id="name"></div><div id="note"></div></header></div>
        <svg aria-hidden="true">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="9" markerHeight="9"
                    markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0.5L10 5L0 9.5z"/></marker>
            <marker id="kafka-arrow" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="9" markerHeight="9"
                    markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0.5L10 5L0 9.5z"/></marker>
          </defs>
          <g id="lines"></g>
        </svg>
        <div id="outside"></div>
        <slot></slot>
      </div></div>`;
    static css = `
      :host { display: block; overflow: auto; padding: 24px; background: ${PAGE}; }
      #frame { margin-inline: auto; }
      #stage { position: relative; transform-origin: 0 0; }
      #box { position: absolute; box-sizing: border-box; font-family: ${FONT}; color: ${TEXT}; background: ${BOX};
             border: 2px solid ${BORDER}; border-radius: 12px; }
      header { width: max-content; padding: 12px 20px 16px; }
      #name { font-size: 17px; font-weight: 650; line-height: 1.3; }
      #note { font-size: 12.5px; color: ${MUTED}; }
      #note:empty { display: none; }
      svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
      #arrow { fill: ${LINE}; }
      #kafka-arrow { fill: ${KAFKA}; }
      ::slotted(*) { position: absolute; cursor: default; transition: opacity .15s; }
      .outside { position: absolute; box-sizing: border-box; display: flex; align-items: center; width: max-content;
                 white-space: nowrap; cursor: default; transition: opacity .15s; }
      .outside:focus-visible { outline: 3px solid ${KAFKA}; outline-offset: 2px; }
      .topic { padding: 3px 10px; font: 12px/1.5 ${MONO}; color: ${KAFKA}; background: ${PAGE};
               border: 1.5px solid ${KAFKA}; border-radius: 4px; }
      .system { padding: 5px 12px; font: 13px/1.4 ${FONT}; color: ${TEXT}; background: ${PAGE};
                border: 1.5px dashed ${BORDER}; border-radius: 6px; }
      .halo { fill: none; stroke: ${BOX}; stroke-width: 6; pointer-events: stroke; }
      .halo.crosses-page { stroke: ${PAGE}; }
      .line { fill: none; stroke: ${LINE}; stroke-width: 1.6; marker-end: url(#arrow); transition: opacity .15s; }
      .line.kafka { stroke: ${KAFKA}; marker-end: url(#kafka-arrow); }
      ::slotted([data-dimmed]), .outside[data-dimmed] { opacity: .22; }
      .line.dimmed { opacity: .12; }
      .line.active { stroke-width: 2.5; }
      #problems { margin: 0 0 16px; padding: 8px 12px 8px 28px; font: 13px/1.5 ${FONT};
                  color: light-dark(#9c1c2c, #ff9aa5); border: 1.5px solid currentColor; border-radius: 6px; }
      #problems[hidden] { display: none; }
      @media (prefers-reduced-motion: reduce) { ::slotted(*), .outside, .line { transition: none; } }`;

    #frame = 0;
    #items = [];
    #edges = [];
    #sizes = new ResizeObserver(() => this.#schedule());
    #changes = new MutationObserver(() => this.#schedule());

    constructor() {
      super();
      this.addEventListener('pointerover', e => this.#highlight(e));
      this.addEventListener('pointerleave', () => this.#highlight());
      this.addEventListener('focusin', e => this.#highlight(e));
      this.addEventListener('focusout', () => this.#highlight());
    }

    connectedCallback() {
      this.#changes.observe(this, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['id', 'name', 'note', 'to', 'method', 'path', 'topic', 'type', 'system', 'schedule', 'fit'],
      });
      this.#sizes.observe(this);
      this.#schedule();
    }

    disconnectedCallback() {
      this.#changes.disconnect();
      this.#sizes.disconnect();
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
    }

    #schedule() { this.#frame ||= requestAnimationFrame(() => { this.#frame = 0; this.#render(); }); }

    #render() {
      const { nodes, items, links, problems } = this.#read();
      this.$('#problems').replaceChildren(...problems.map(text => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      }));
      this.$('#problems').hidden = !problems.length;

      const title = this.$('header');
      const result = layout(nodes, links, { w: title.offsetWidth + 5, h: title.offsetHeight + 4 });
      const position = (el, { x, y, w, h }) => { el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; };
      position(this.$('#box'), result.box);
      for (const { id, el } of nodes) {
        position(el, result.nodes.get(id));
        if (el.parentElement === this) this.#sizes.observe(el);
      }
      for (const { el } of items) el.tabIndex = 0;
      this.#items = items;
      this.#draw(result.edges);

      const available = this.clientWidth - parseFloat(getComputedStyle(this).paddingLeft) * 2;
      const scale = this.hasAttribute('fit') ? Math.min(1, available / result.width) : 1;
      this.$('#stage').style.cssText = `width:${result.width}px;height:${result.height}px;transform:scale(${scale})`;
      this.$('#frame').style.cssText = `width:${result.width * scale}px;height:${result.height * scale}px`;
    }

    /** Read the light DOM. Mistakes are reported in the diagram, not silently dropped. */
    #read() {
      // nodes are the boxes; items also include the sections of parts
      const problems = [], nodes = [], items = [], links = [], byId = new Map();
      const add = item => {
        const { el } = item;
        el.style.cssText = '';
        items.push(item);
        if (el.id && byId.has(el.id)) problems.push(`The id "${el.id}" is used twice.`);
        else if (el.id) byId.set(el.id, item);
      };
      const reject = (el, text) => { problems.push(text); el.style.visibility = 'hidden'; };
      const describe = el => {
        const label = ['name', 'topic', 'path', 'id'].map(a => el.getAttribute(a)).find(Boolean);
        const part = el.localName === 'part-section' && el.parentElement.getAttribute('name');
        return `<${el.localName}>${label ? ` "${label}"` : ''}${part ? ` of "${part}"` : ''}`;
      };
      for (const el of this.children) {
        const kind = kindOf(el);
        if (!kind) { reject(el, `<${el.localName}> is not a port, part or cron job.`); continue; }
        const node = { id: `n${nodes.length}`, el, kind, sections: [] };
        nodes.push(node);
        add(node);
        if (kind === 'part') for (const child of el.children) {
          if (child.localName !== 'part-section') { reject(child, `${describe(el)}: <${child.localName}> is not a section.`); continue; }
          const section = { id: `${node.id}.${node.sections.length}`, el: child, kind: 'section', part: node };
          node.sections.push(section);
          add(section);
        }
      }

      for (const item of items) {
        const refs = new Set((item.el.getAttribute('to') ?? '').split(/[\s,]+/).filter(Boolean));
        if (item.kind === 'out') {
          if (refs.size) problems.push(`${describe(item.el)}: outbound ports have no "to"; name the port in the "to" of a part.`);
          continue;
        }
        for (const id of refs) {
          const target = byId.get(id);
          const reason = target === item ? 'is the element itself'
            : target && (target.part ?? target) === (item.part ?? item) ? 'is in the same part'
            : LEADS_TO[item.kind].includes(target?.kind) ? null
            : `is not the id of ${item.kind === 'source' ? 'an inbound port' : 'a part, section or outbound port'}`;
          if (reason) problems.push(`${describe(item.el)}: to="${id}" ${reason}.`);
          else links.push({ from: item.id, to: target.id, isOutside: item.kind === 'source' });
        }
      }
      for (const { id, el, kind } of nodes) {
        if (kind !== 'part' && !links.some(l => (kind === 'out' ? l.to : l.from) === id)) problems.push(`${describe(el)} is not connected.`);
      }

      // Topics and systems outside the microservice. Ports on the same side share one.
      const outside = new Map();
      for (const port of nodes.filter(n => n.kind === 'in' || n.kind === 'out')) {
        const isKafka = port.el.localName.endsWith('-kafka');
        const label = port.el.getAttribute(isKafka ? 'topic' : 'system');
        if (!label) {
          if (isKafka) problems.push(`${describe(port.el)} has no topic.`);
          continue;
        }
        const kind = port.kind === 'in' ? 'source' : 'target';
        const key = JSON.stringify([kind, isKafka, label]);
        if (!outside.has(key)) {
          const el = document.createElement('div');
          el.className = `outside ${isKafka ? 'topic' : 'system'}`;
          el.textContent = label;
          outside.set(key, { id: `o${outside.size}`, el, kind });
        }
        const { id } = outside.get(key);
        links.push(kind === 'source' ? { from: id, to: port.id, isKafka, isOutside: true }
          : { from: port.id, to: id, isKafka, isOutside: true });
      }
      this.$('#outside').replaceChildren(...[...outside.values()].map(n => n.el));
      nodes.push(...outside.values());
      items.push(...outside.values());

      // Lines that name a part with sections attach to its title and count for all of its sections.
      for (const item of items) item.linesOf = [item.id, ...(item.part ? [item.part.id] : (item.sections ?? []).map(s => s.id))];

      const heightFor = id => { // room for the arrowheads
        const count = end => links.filter(l => l[end] === id).length;
        return 10 + Math.max(count('from'), count('to')) * 11;
      };
      for (const { el, part, id } of items) if (part) el.style.minHeight = `${heightFor(id)}px`;
      for (const n of nodes) {
        const head = n.sections?.length ? n.el.$('#head') : null;
        if (head) head.style.minHeight = `${heightFor(n.id)}px`;
        else if (n.kind === 'part') n.el.$('#head').style.minHeight = '';
        n.w = n.el.offsetWidth + 1; // offsetWidth rounds down
        n.h = head ? n.el.offsetHeight : Math.max(n.el.offsetHeight, heightFor(n.id));
        if (head) {
          const row = (rowId, { offsetTop, offsetHeight }) => ({ id: rowId, y: offsetTop, h: offsetHeight });
          n.rows = [row(n.id, head), ...n.sections.map(s => row(s.id, s.el))];
        }
      }
      this.#edges = links;
      return { nodes, items, links, problems };
    }

    #draw(edges) {
      const links = this.#edges;
      const path = (d, className, i) => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', className);
        p.dataset.edge = i;
        return p;
      };
      this.#edges = edges.map(({ from, to, d }, i) => ({
        from, to,
        halo: path(d, `halo${links[i].isOutside ? ' crosses-page' : ''}`, i),
        line: path(d, `line${links[i].isKafka ? ' kafka' : ''}`, i),
      }));
      // Source by source, halos first: a line crossing a line from elsewhere visibly passes over it.
      this.$('#lines').replaceChildren(...[...Map.groupBy(this.#edges, e => e.from).values()]
        .flatMap(group => [...group.map(e => e.halo), ...group.map(e => e.line)]));
    }

    /**
     * The whole way of the data: everything that leads to the target and everything it leads to.
     * Within a part, the way stays in the section it arrives at.
     */
    #highlight(event) {
      const path = event?.composedPath() ?? [];
      const byElement = new Map(this.#items.map(n => [n.el, n])), byId = new Map(this.#items.map(n => [n.id, n]));
      const item = byElement.get(path.find(el => byElement.has(el))); // a section comes before its part
      const edge = this.#edges[path.find(n => n.dataset?.edge)?.dataset.edge];
      const lit = new Set(), active = new Set(edge ? [edge] : []);
      const follow = (start, here, there) => {
        const seen = new Set([start]);
        for (const id of seen) {
          const { linesOf } = byId.get(id);
          for (const own of linesOf) lit.add(own);
          for (const e of this.#edges) if (linesOf.includes(e[here])) { active.add(e); seen.add(e[there]); }
        }
      };
      const on = Boolean(item || edge);
      if (on) {
        follow(item?.id ?? edge.from, 'to', 'from');
        follow(item?.id ?? edge.to, 'from', 'to');
      }
      const dimmed = n => on && !lit.has(n.id);
      // Sections of a dimmed part are dimmed with it.
      for (const n of this.#items) n.el.toggleAttribute('data-dimmed', dimmed(n) && !(n.part && dimmed(n.part)));
      for (const e of this.#edges) {
        e.line.classList.toggle('active', on && active.has(e));
        e.line.classList.toggle('dimmed', on && !active.has(e));
      }
    }
  }

  // An element class can be registered only once, hence the subclasses.
  customElements.define('inbound-rest', class extends RestPort {});
  customElements.define('outbound-rest', class extends RestPort {});
  customElements.define('inbound-kafka', class extends KafkaPort {});
  customElements.define('outbound-kafka', class extends KafkaPort {});
  customElements.define('inbound-port', class extends OtherPort {});
  customElements.define('outbound-port', class extends OtherPort {});
  customElements.define('service-part', ServicePart);
  customElements.define('part-section', PartSection);
  customElements.define('cron-job', CronJob);
  customElements.define('microservice-whitebox', MicroserviceWhitebox);
})();
