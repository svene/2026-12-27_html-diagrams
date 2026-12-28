/*
 * <microservice-landscape>: microservices, their REST endpoints, and the Kafka topics and REST calls between them.
 *
 *   <microservice-landscape>
 *     <micro-service id="order" name="Order">
 *       <rest-endpoint method="POST" path="/orders"></rest-endpoint>
 *     </micro-service>
 *     <micro-service id="payment" name="Payment" href="payment-whitebox.html"></micro-service>
 *     <kafka-topic name="order.created" from="order" to="payment"></kafka-topic>
 *     <rest-call method="GET" path="/orders/{id}" from="payment" to="order"></rest-call>
 *   </microservice-landscape>
 *
 * Classic script on purpose: pages also work when opened directly from disk (file://).
 */
(() => {
  'use strict';

  // ───────────────────────────── Layout (pure, no DOM) ─────────────────────────────
  //
  // Layered graph layout. Services sit in even layers, connectors (Kafka topics and
  // REST calls) in the odd layers between them. An edge that has to cross a layer gets a "lane" node there, which takes up space
  // like any other node. That is what keeps lines from running through boxes.

  const PORT_SPACING = 16;
  const sum = xs => xs.reduce((a, b) => a + b, 0);

  /**
   * services: [{id, w, h, col?}]   connectors: [{id, w, h, from: [serviceId], to: [serviceId]}]
   * Returns {width, height, nodes: Map(id → {x, y, w, h}), edges: [{connector, service, role, d}]}
   */
  function layout(services, connectors) {
    const layerOf = assignServiceLayers(services, connectors);
    const nodes = new Map();
    for (const s of services) nodes.set(s.id, { ...s, kind: 'service', layer: 2 * layerOf.get(s.id) });
    for (const t of connectors) nodes.set(t.id, { ...t, kind: 'connector', layer: connectorLayer(t, nodes) });

    const lowest = Math.min(...[...nodes.values()].map(n => n.layer));
    const layers = [];
    const place = n => {
      (layers[n.layer] ??= []).push(n);
      n.segments = [];
    };
    for (const n of nodes.values()) { n.layer -= lowest; place(n); }

    const edges = [], segments = [];
    const connect = (connector, service, role) => {
      const source = role === 'produces' ? service : connector;
      const target = role === 'produces' ? connector : service;
      const dir = Math.sign(target.layer - source.layer);
      const chain = [source];
      for (let l = source.layer + dir; l !== target.layer; l += dir) {
        const lane = { kind: 'lane', layer: l, w: 0, h: 4 };
        place(lane);
        chain.push(lane);
      }
      chain.push(target);
      const steps = [];
      for (let i = 1; i < chain.length; i++) {
        const [left, right] = dir > 0 ? [chain[i - 1], chain[i]] : [chain[i], chain[i - 1]];
        const seg = { left, right, dir, leftPort: 0, rightPort: 0 };
        segments.push(seg);
        steps.push(seg);
        left.segments.push(seg);
        right.segments.push(seg);
      }
      edges.push({ connector, service, role, chain, steps, dir });
    };
    for (const t of connectors) {
      for (const id of t.from) connect(nodes.get(t.id), nodes.get(id), 'produces');
      for (const id of t.to) connect(nodes.get(t.id), nodes.get(id), 'consumes');
    }
    for (let i = 0; i < layers.length; i++) layers[i] ??= [];

    orderLayers(layers, segments);
    assignPorts(nodes.values());
    const height = assignY(layers);
    const width = assignX(layers, segments);

    return {
      width, height,
      nodes: new Map([...nodes].map(([id, n]) => [id, { x: n.x, y: n.y - n.h / 2, w: n.w, h: n.h }])),
      edges: edges.map(e => ({
        connector: e.connector.id, service: e.service.id, role: e.role, d: edgePath(e, layers),
      })),
    };
  }

  /** Longest path from the left. Edges that close a cycle are ignored, so they run backwards. */
  function assignServiceLayers(services, connectors) {
    const next = new Map(services.map(s => [s.id, new Set()]));
    for (const t of connectors) for (const p of t.from) for (const c of t.to) if (p !== c) next.get(p).add(c);

    const state = new Map(), order = [];
    const visit = id => {
      state.set(id, 'open');
      for (const c of [...next.get(id)]) {
        if (state.get(c) === 'open') next.get(id).delete(c);
        else if (!state.has(c)) visit(c);
      }
      state.set(id, 'done');
      order.unshift(id);
    };
    for (const s of services) if (!state.has(s.id)) visit(s.id);

    const fixed = new Map(services.filter(s => s.col > 0).map(s => [s.id, s.col - 1]));
    const layer = new Map(services.map(s => [s.id, fixed.get(s.id) ?? 0]));
    const hasInput = new Set();
    for (const id of order) for (const c of next.get(id)) {
      hasInput.add(c);
      if (!fixed.has(c)) layer.set(c, Math.max(layer.get(c), layer.get(id) + 1));
    }
    // A pure producer moves next to its first consumer instead of staying at the far left.
    for (const id of order) {
      if (hasInput.has(id) || fixed.has(id) || !next.get(id).size) continue;
      layer.set(id, Math.max(0, Math.min(...[...next.get(id)].map(c => layer.get(c))) - 1));
    }
    return layer;
  }

  /** The gap between service columns that keeps the connector's lines short, preferably right of its producers. */
  function connectorLayer(connector, nodes) {
    const from = connector.from.map(id => nodes.get(id).layer), to = connector.to.map(id => nodes.get(id).layer);
    if (!from.length) return Math.min(...to) - 1;
    const all = [...from, ...to];
    const cost = l =>
      sum(all.map(x => Math.abs(x - l))) +
      0.1 * sum(from.map(x => Math.abs(x - l))) +
      0.01 * from.filter(x => x > l).length;
    let best = Math.min(...all) - 1;
    for (let l = best; l <= Math.max(...all) + 1; l += 2) if (cost(l) < cost(best)) best = l;
    return best;
  }

  /** Reorder nodes within their layers to reduce line crossings. */
  function orderLayers(layers, segments) {
    const index = () => layers.forEach(layer => layer.forEach((n, i) => { n.order = i; }));
    const gaps = layers.map((_, l) => segments.filter(s => s.left.layer === l));
    const crossingsIn = segs => {
      let count = 0;
      for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i], b = segs[j];
        if ((a.left.order - b.left.order) * (a.right.order - b.right.order) < 0) count++;
      }
      return count;
    };
    const crossingsAt = l => crossingsIn(gaps[l]) + (l ? crossingsIn(gaps[l - 1]) : 0);
    const total = () => sum(gaps.map(crossingsIn));

    index();
    let best = total(), snapshot = layers.map(l => [...l]);
    for (let sweep = 0; sweep < 12 && best > 0; sweep++) {
      const leftToRight = sweep % 2 === 0;
      for (const layer of leftToRight ? layers : [...layers].reverse()) {
        for (const n of layer) {
          const others = n.segments.map(s => (leftToRight ? s.left : s.right)).filter(o => o !== n);
          n.rank = others.length ? sum(others.map(o => o.order)) / others.length : n.order;
        }
        layer.sort((a, b) => a.rank - b.rank || a.order - b.order);
        layer.forEach((n, i) => { n.order = i; });
      }
      for (let l = 0; l < layers.length; l++) for (let i = 1; i < layers[l].length; i++) {
        const layer = layers[l], before = crossingsAt(l);
        const swap = () => {
          [layer[i - 1], layer[i]] = [layer[i], layer[i - 1]];
          layer[i - 1].order = i - 1;
          layer[i].order = i;
        };
        swap();
        if (crossingsAt(l) >= before) swap();
      }
      if (total() < best) { best = total(); snapshot = layers.map(l => [...l]); }
    }
    snapshot.forEach((l, i) => { layers[i] = l; });
    index();
  }

  /** Spread the lines along the sides of a box, in the order of what they lead to. */
  function assignPorts(nodes) {
    for (const n of nodes) for (const side of ['left', 'right']) {
      const other = side, own = side === 'left' ? 'rightPort' : 'leftPort';
      const segs = n.segments.filter(s => s[other] !== n);
      if (n.kind === 'connector') {
        // All lines of one direction share a point, so it reads as one line that fans out.
        const isIn = s => (side === 'left') === (s.dir > 0);
        const ins = segs.filter(isIn), outs = segs.filter(s => !isIn(s));
        if (!ins.length || !outs.length) continue;
        const mean = xs => sum(xs.map(s => s[other].order)) / xs.length;
        const inOffset = mean(ins) <= mean(outs) ? -5 : 5;
        for (const s of segs) s[own] = isIn(s) ? inOffset : -inOffset;
      } else {
        segs.sort((a, b) => a[other].order - b[other].order);
        const spacing = Math.min(PORT_SPACING, (n.h - 12) / segs.length);
        segs.forEach((s, i) => { s[own] = (i - (segs.length - 1) / 2) * spacing; });
      }
    }
  }

  /** Pull every node level with its neighbours, as far as order and minimum gaps allow. */
  function assignY(layers) {
    const gap = (a, b) => (a.kind === 'service' && b.kind === 'service' ? 28 : 14);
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
    const all = layers.flat();
    const top = Math.min(...all.map(n => n.y - n.h / 2));
    for (const n of all) n.y = Math.round(n.y - n.h / 2 - top) + n.h / 2;
    return Math.ceil(Math.max(...all.map(n => n.y + n.h / 2)));
  }

  function assignX(layers, segments) {
    let x = 0;
    layers.forEach((layer, l) => {
      layer.w = Math.max(0, ...layer.map(n => n.w));
      if (l && layer.length) {
        // Steep lines need a wider gap to stay readable.
        const rise = Math.max(0, ...segments.filter(s => s.right.layer === l)
          .map(s => Math.abs(s.left.y + s.leftPort - s.right.y - s.rightPort)));
        x += Math.round(Math.min(90, Math.max(36, rise * 0.3)));
      }
      layer.x = x;
      for (const n of layer) {
        if (n.kind === 'service') n.w = layer.w;
        n.x = Math.round(x + (layer.w - n.w) / 2);
      }
      x += layer.w;
    });
    return Math.ceil(x);
  }

  /** Curves only in the gaps between layers; straight and level while crossing a layer. */
  function edgePath({ chain, steps, dir }, layers) {
    const leaving = l => (dir > 0 ? layers[l].x + layers[l].w : layers[l].x);
    const entering = l => (dir > 0 ? layers[l].x : layers[l].x + layers[l].w);
    const first = chain[0], last = chain.at(-1);
    let d = '';
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i];
      const seg = steps[i - 1];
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

  const FONT = 'var(--ml-font, system-ui, sans-serif)';
  const MONO = 'var(--ml-mono, ui-monospace, "Cascadia Code", Menlo, Consolas, monospace)';
  const TEXT = 'var(--ml-text, light-dark(#1b2430, #e3e8ef))';
  const MUTED = 'var(--ml-muted, light-dark(#5a6675, #9aa6b5))';
  const BOX = 'var(--ml-box, light-dark(#ffffff, #1f252e))';
  const BORDER = 'var(--ml-border, light-dark(#b3bcc8, #4b5665))';
  const PAGE = 'var(--ml-background, light-dark(#f6f7f9, #14181e))';
  const KAFKA = 'var(--ml-kafka, light-dark(#a8480a, #f2a765))';
  const REST = 'var(--ml-rest, light-dark(#1761b0, #7db8f5))';

  class ShadowElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${this.constructor.css}</style>${this.constructor.html}`;
    }
    $(selector) { return this.shadowRoot.querySelector(selector); }
    /** Every observed attribute is shown in the shadow element with that id. */
    attributeChangedCallback(name, _, value) { this.$(`#${name}`).textContent = value ?? ''; }
  }

  class RestEndpoint extends ShadowElement {
    static observedAttributes = ['method', 'path'];
    static html = '<span id="method"></span><span id="path"></span>';
    static css = `
      :host { display: var(--_endpoint-display, grid); grid-template-columns: 3.6em 1fr; gap: 8px;
              padding: 4px 12px; font: 12px/1.5 ${MONO}; }
      :host(:first-of-type) { border-top: 1px solid ${BORDER}; padding-top: 8px; }
      :host(:last-of-type) { padding-bottom: 8px; }
      #path { white-space: nowrap; }
      #method { font-weight: 700; text-transform: uppercase; color: ${MUTED}; }
      :host([method="GET" i]) #method { color: light-dark(#1761b0, #7db8f5); }
      :host([method="POST" i]) #method { color: light-dark(#1b7340, #71cf98); }
      :host(:is([method="PUT" i], [method="PATCH" i])) #method { color: light-dark(#7a4fb5, #c3a3f0); }
      :host([method="DELETE" i]) #method { color: light-dark(#b8283a, #f58d99); }`;
  }

  class MicroService extends ShadowElement {
    static observedAttributes = ['name', 'note', 'href'];
    // With href, the link covers the whole box, so opening in a new tab, the keyboard etc. work as for any link.
    static html = `<header><a id="name"></a><div id="note"></div></header><slot></slot>
      <svg id="icon" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1h12v12h-12zM4 5h2.5v4h-2.5zM8.5 5h2.5v4h-2.5z"/></svg>`;
    static css = `
      :host { display: block; box-sizing: border-box; min-width: 150px; width: max-content; font-family: ${FONT};
              color: ${TEXT}; background: ${BOX}; border: 1.5px solid ${BORDER}; border-radius: 8px; }
      :host([external]) { border-style: dashed; background: transparent; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: 2px; }
      header { padding: 9px 12px; }
      #name { display: block; font-size: 15px; font-weight: 650; line-height: 1.3; color: inherit; text-decoration: none; }
      #name[href]::after { content: ""; position: absolute; inset: 0; border-radius: 7px; }
      #name:focus-visible { outline: none; }
      #name:focus-visible::after { outline: 3px solid ${KAFKA}; outline-offset: 3px; }
      :host([href]:hover) { border-color: ${TEXT}; }
      :host([href]:hover) #name { text-decoration: underline; }
      :host([href]) header { padding-right: 34px; }
      #icon { display: none; position: absolute; top: 12px; right: 11px; width: 14px; height: 14px;
              fill: none; stroke: ${MUTED}; stroke-width: 1.3; }
      :host([href]) #icon { display: block; }
      #note { font-size: 12px; color: ${MUTED}; }
      #note:empty { display: none; }`;

    attributeChangedCallback(name, old, value) {
      if (name !== 'href') super.attributeChangedCallback(name, old, value);
      else if (value === null) this.$('#name').removeAttribute('href');
      else this.$('#name').setAttribute('href', value);
    }
  }

  class KafkaTopic extends ShadowElement {
    static observedAttributes = ['name'];
    static html = '<span id="name"></span>';
    static css = `
      :host { display: block; box-sizing: border-box; width: max-content; padding: 1px 8px; border-radius: 99px;
              font: 12px/1.5 ${MONO}; color: ${KAFKA}; background: ${PAGE}; border: 1.5px solid ${KAFKA}; }
      :host(:focus-visible) { outline: 3px solid ${KAFKA}; outline-offset: 2px; }`;
  }

  class RestCall extends ShadowElement {
    static observedAttributes = ['method', 'path'];
    static html = '<span id="method"></span> <span id="path"></span>';
    static css = `
      :host { display: block; box-sizing: border-box; width: max-content; padding: 1px 8px; border-radius: 4px;
              font: 12px/1.5 ${MONO}; color: ${REST}; background: ${PAGE}; border: 1.5px dashed ${REST}; }
      :host(:focus-visible) { outline: 3px solid ${REST}; outline-offset: 2px; }
      #method { font-weight: 700; text-transform: uppercase; }
      :host(:not([method], [path])) #method::before { content: "REST"; }`;
  }

  const CONNECTORS = ':scope > :is(kafka-topic, rest-call)';

  class MicroserviceLandscape extends ShadowElement {
    static html = `
      <ul id="problems" hidden></ul>
      <div id="frame"><div id="stage">
        <svg aria-hidden="true">
          <defs>
            ${['kafka', 'rest'].map(type => `
            <marker id="${type}-arrow" class="${type}" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="10" markerHeight="10"
                    markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0.5L10 5L0 9.5z"/></marker>
            <marker id="${type}-dot" class="${type}" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8"
                    markerUnits="userSpaceOnUse"><circle cx="4" cy="4" r="3.5"/></marker>`).join('')}
          </defs>
          <g id="lines"></g>
        </svg>
        <slot></slot>
      </div></div>`;
    static css = `
      :host { display: block; overflow: auto; padding: 24px; background: ${PAGE}; }
      :host([compact]) { --_endpoint-display: none; }
      #frame { margin-inline: auto; }
      #stage { position: relative; transform-origin: 0 0; }
      svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
      marker.kafka { fill: ${KAFKA}; }
      marker.rest { fill: ${REST}; }
      ::slotted(*) { position: absolute; transition: opacity .15s; }
      ::slotted(:is(kafka-topic, rest-call)) { cursor: default; }
      .halo { fill: none; stroke: ${PAGE}; stroke-width: 7; pointer-events: stroke; }
      .line { fill: none; stroke: ${KAFKA}; stroke-width: 1.75; transition: opacity .15s; }
      .line.rest { stroke: ${REST}; stroke-dasharray: 6 4; }
      .kafka.produces { marker-start: url(#kafka-dot); }
      .kafka.consumes { marker-end: url(#kafka-arrow); }
      .rest.produces { marker-start: url(#rest-dot); }
      .rest.consumes { marker-end: url(#rest-arrow); }
      ::slotted([data-dimmed]) { opacity: .22; }
      .line.dimmed { opacity: .12; }
      .line.active { stroke-width: 2.75; }
      #problems { margin: 0 0 16px; padding: 8px 12px 8px 28px; font: 13px/1.5 ${FONT};
                  color: light-dark(#9c1c2c, #ff9aa5); border: 1.5px solid currentColor; border-radius: 6px; }
      #problems[hidden] { display: none; }
      @media (prefers-reduced-motion: reduce) { ::slotted(*), .line { transition: none; } }`;

    #frame = 0;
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
        childList: true, subtree: true,
        attributeFilter: ['id', 'name', 'href', 'method', 'path', 'from', 'to', 'col', 'fit', 'compact', 'external'],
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
      const { services, connectors, problems } = this.#read();
      this.$('#problems').replaceChildren(...problems.map(text => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      }));
      this.$('#problems').hidden = !problems.length;
      for (const child of this.children) child.style.visibility = 'hidden';
      this.$('#lines').replaceChildren();
      this.#edges = [];
      if (!services.length) return;

      const result = layout(services, connectors);
      for (const { id, el } of [...services, ...connectors]) {
        const box = result.nodes.get(id);
        el.style.cssText = `left:${box.x}px;top:${box.y}px` + (el.localName === 'micro-service' ? `;width:${box.w}px` : '');
        if (el.localName === 'micro-service' && el.hasAttribute('href')) el.removeAttribute('tabindex'); // its link takes the focus
        else el.tabIndex = 0;
        this.#sizes.observe(el);
      }
      this.#draw(result.edges, new Map([...services, ...connectors].map(n => [n.id, n])));

      const available = this.clientWidth - parseFloat(getComputedStyle(this).paddingLeft) * 2;
      const scale = this.hasAttribute('fit') ? Math.min(1, available / result.width) : 1;
      const stage = this.$('#stage'), frame = this.$('#frame');
      stage.style.cssText = `width:${result.width}px;height:${result.height}px;transform:scale(${scale})`;
      frame.style.cssText = `width:${result.width * scale}px;height:${result.height * scale}px`;
    }

    /** Read the light DOM. Mistakes are reported in the diagram, not silently dropped. */
    #read() {
      const problems = [], services = [], known = new Set();
      for (const el of this.querySelectorAll(':scope > micro-service')) {
        if (!el.id) { problems.push(`<micro-service name="${el.getAttribute('name') ?? ''}"> has no id.`); continue; }
        if (known.has(el.id)) { problems.push(`Two services have the id "${el.id}".`); continue; }
        known.add(el.id);
        el.style.width = '';
        services.push({ id: el.id, el, col: Number(el.getAttribute('col')) });
      }
      const connectors = [...this.querySelectorAll(CONNECTORS)].map((el, i) => {
        const type = el.localName === 'rest-call' ? 'rest' : 'kafka';
        const text = attr => el.getAttribute(attr) ?? '';
        const label = type === 'kafka' ? `Topic "${text('name')}"` : `REST call "${`${text('method')} ${text('path')}`.trim()}"`;
        const refs = attr => [...new Set(text(attr).split(/[\s,]+/).filter(Boolean))].filter(id => {
          if (!known.has(id)) problems.push(`${label}: ${attr}="${id}" is not the id of a service.`);
          return known.has(id);
        });
        return { id: `connector ${i}`, el, type, label, from: refs('from'), to: refs('to') };
      }).filter(({ type, label, from, to }) => {
        // A topic may have producers or consumers outside the diagram; a call needs both ends.
        const ok = type === 'kafka' ? from.length || to.length : from.length && to.length;
        if (!ok) problems.push(type === 'kafka' ? `${label} is not connected to any service.` : `${label} needs a caller (from) and a called service (to).`);
        return ok;
      });
      for (const n of [...services, ...connectors]) { n.w = n.el.offsetWidth + 1; /* offsetWidth rounds down */ n.h = n.el.offsetHeight; }
      return { services, connectors, problems };
    }

    #draw(edges, byId) {
      const path = (edge, className) => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', edge.d);
        p.setAttribute('class', className);
        p.dataset.connector = edge.connector;
        return p;
      };
      // Connector by connector, halos first: a line crossing another connector's line visibly passes over it.
      for (const group of Map.groupBy(edges, e => e.connector).values()) {
        const halos = group.map(e => path(e, 'halo'));
        const lines = group.map(e => path(e, `line ${byId.get(e.connector).type} ${e.role}`));
        this.$('#lines').append(...halos, ...lines);
        group.forEach((e, i) => this.#edges.push({
          key: e.connector, role: e.role, line: lines[i], connector: byId.get(e.connector).el, service: byId.get(e.service).el,
        }));
      }
    }

    /** Service: what it sends and to whom, what it receives and from whom. Topic or call: everyone on it. */
    #highlight(event) {
      const path = event?.composedPath() ?? [];
      const target = path.find(n => n.parentElement === this && ['micro-service', 'kafka-topic', 'rest-call'].includes(n.localName));
      const key = path.find(n => n.dataset?.connector)?.dataset.connector;
      const onConnector = e => e.connector === target || e.key === key;
      const own = this.#edges.filter(e => e.service === target);
      const active = new Set(this.#edges.filter(e =>
        onConnector(e) || e.service === target || own.some(o => o.key === e.key && o.role !== e.role)));
      const on = target || key;
      const lit = new Set([target, ...[...active].flatMap(e => [e.connector, e.service])]);
      for (const el of this.children) el.toggleAttribute('data-dimmed', Boolean(on) && !lit.has(el));
      for (const e of this.#edges) {
        e.line.classList.toggle('active', Boolean(on) && active.has(e));
        e.line.classList.toggle('dimmed', Boolean(on) && !active.has(e));
      }
    }
  }

  customElements.define('rest-endpoint', RestEndpoint);
  customElements.define('micro-service', MicroService);
  customElements.define('kafka-topic', KafkaTopic);
  customElements.define('rest-call', RestCall);
  customElements.define('microservice-landscape', MicroserviceLandscape);
})();
