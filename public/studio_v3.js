/* Algo Studio v2.4 Frontend Module (StudioV3)
 * Implements:
 * 1. Richer Python Tutor Visualisations (2D Matrix / DP Grid, Binary Tree SVG, Graph Adjacency SVG)
 * 2. Per-Problem Collapsible Visual Whiteboard Scratchpad (Pen, Arrow, Node Box, Eraser, Undo, Synced Vectors)
 * 3. Empirical Big-O Scaling Visualiser (4-point step-counted SVG curve vs O(N), O(N log N), O(N^2))
 * 4. 30-Second Pattern Recognition Flash Drills (Tab 2 4th mode, 120-day pool, hidden titles/tags)
 * 5. Think-Aloud Interview Mode (Web Speech API mic + live 4-pillar checklist + Communication Score)
 * 6. Cross-Device Private GitHub Gist Sync Modal (3-way non-destructive merge across devices)
 */
(function () {
  'use strict';

  const B = () => window.AlgoStudioBridge;

  const v3State = {
    initialized: false,
    autoVisualOn: true,
    lastFrame: null,
    lastPrevFrame: null,
    /* Whiteboard state */
    wbOpen: false,
    wbTool: 'pen', /* 'pen' | 'arrow' | 'box' | 'eraser' */
    wbColor: 'ink', /* 'ink' | 'accent' | 'green' */
    wbDrawing: false,
    wbStrokes: [],
    wbActiveStroke: null,
    wbSaveTimer: null,
    wbProbKey: '',
    /* Big-O benchmark state */
    bigOLoading: false,
    bigOResult: null,
    /* 30-Second Pattern Flash Drill state */
    flash: {
      scope: 'all', /* 'all' | 'weak' | 'due' | 'phase1' | 'phase2' */
      active: false,
      revealed: false,
      currentProb: null,
      correctTag: '',
      choices: [],
      chosenTag: '',
      timeLeft: 30,
      timerId: null,
      streak: 0,
      sessionAttempted: 0,
      sessionCorrect: 0,
      recentDays: [],
    },
    /* Think-Aloud Interview state */
    thinkAloud: {
      problemId: '',
      recording: false,
      recognition: null,
      transcript: '',
      interimText: '',
      grade: null,
      grading: false,
      autoGraded: false,
    },
    /* Gist sync state */
    gist: {
      configured: false,
      gistId: '',
      masked: '',
      lastSyncedAt: '',
      busy: false,
      message: '',
      isError: false,
    },
  };

  function esc(str) {
    return B() ? B().escapeHtml(str) : String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function rich(str) {
    return B()?.formatRichText ? B().formatRichText(str) : esc(str);
  }

  /* ==========================================================================
     SCOPED STYLES (100% theme-adaptive using :root CSS tokens)
     ========================================================================== */
  function injectStyles() {
    if (document.getElementById('studio-v3-styles')) return;
    const style = document.createElement('style');
    style.id = 'studio-v3-styles';
    style.textContent = `
      /* 1. Richer Python Tutor Visual Overlay Strip */
      .pt-rich-visual-strip {
        display: none;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        margin-bottom: 6px;
        border: 1px solid var(--border-col);
        border-radius: var(--radius-sm);
        background: var(--surface-2);
        min-width: 0;
        max-width: 100%;
        box-sizing: border-box;
        overflow: hidden;
        overflow-anchor: none;
      }
      .pt-rich-visual-strip.visible { display: flex; }
      .pt-rich-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px 10px;
        flex-wrap: wrap;
        min-width: 0;
        max-width: 100%;
      }
      .pt-rich-meta-pills {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
        min-width: 0;
        max-width: 100%;
      }
      .pt-rich-title {
        font-size: 11.5px;
        font-weight: 650;
        color: var(--fg);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .pt-rich-canvas-scroll {
        overflow-x: auto;
        padding: 4px 2px;
      }
      .pt-grid-table {
        border-collapse: separate;
        border-spacing: 3px;
        font-family: var(--font-mono);
        font-size: 11.5px;
        font-variant-numeric: tabular-nums;
      }
      .pt-grid-idx {
        color: var(--fg-muted);
        font-size: 10px;
        text-align: center;
        padding: 2px 5px;
        user-select: none;
      }
      .pt-grid-cell {
        min-width: 34px;
        height: 30px;
        padding: 2px 6px;
        text-align: center;
        border-radius: 5px;
        border: 1px solid var(--border-col);
        background: var(--surface);
        color: var(--fg);
        position: relative;
        transition: background-color 180ms var(--ease-out), border-color 180ms var(--ease-out);
      }
      .pt-grid-cell.is-mutated {
        border-color: var(--success);
        background: color-mix(in srgb, var(--success) 18%, var(--surface));
        font-weight: 700;
      }
      .pt-grid-cell.is-cursor {
        border-color: var(--accent);
        box-shadow: inset 0 0 0 1.5px var(--accent);
        font-weight: 700;
      }
      .pt-grid-cell.is-bound {
        border-style: dashed;
        border-color: var(--warn);
      }
      .pt-grid-cell-ptr {
        display: block;
        font-size: 9px;
        line-height: 1;
        color: var(--accent);
        font-weight: 700;
        margin-top: 1px;
      }
      .pt-svg-stage {
        display: block;
        width: 100%;
        min-width: 320px;
        max-height: 220px;
        height: auto;
      }

      /* 6. Problem Statement & Example SVG Diagrams */
      .prob-example-diagram {
        margin: 4px 0 6px;
        padding: 10px 10px 8px;
        border: 1px solid var(--border-col);
        border-radius: var(--radius-sm);
        background: var(--surface);
        max-width: 100%;
        overflow-x: auto;
        box-sizing: border-box;
      }
      .prob-diagram-svg {
        display: block;
        width: 100%;
        max-width: 440px;
        height: auto;
        margin: 0 auto;
        font-family: var(--font-sans);
      }
      .prob-diagram-svg text {
        font-variant-numeric: tabular-nums;
      }
      .prob-diagram-caption {
        margin-top: 6px;
        font-family: var(--font-sans);
        font-size: 11px;
        color: var(--fg-secondary);
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
      .prob-diagram-pair {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .prob-diagram-pair-col {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      .prob-diagram-pair-label {
        font-family: var(--font-sans);
        font-size: 10.5px;
        font-weight: 650;
        color: var(--fg-secondary);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .prob-diagram-pair-arrow {
        font-size: 16px;
        color: var(--fg-muted);
        user-select: none;
      }

      /* 2. Per-Problem Collapsible Visual Whiteboard Scratchpad */
      .whiteboard-card {
        display: none;
        flex-direction: column;
        gap: 6px;
        padding: 8px 10px;
        border: 1px solid var(--border-col);
        border-radius: var(--radius-sm);
        background: var(--surface-2);
      }
      .whiteboard-card.open { display: flex; }
      .whiteboard-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-wrap: wrap;
      }
      .whiteboard-tool-group {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }
      .wb-tool-btn {
        padding: 3px 8px;
        font-size: 11px;
        border-radius: 5px;
      }
      .wb-tool-btn.active {
        background: color-mix(in srgb, var(--accent) 14%, var(--surface));
        border-color: var(--accent);
        color: var(--accent);
        font-weight: 650;
      }
      .wb-swatch {
        width: 18px;
        height: 18px;
        border-radius: 999px;
        padding: 0;
        border: 2px solid var(--border-col);
        cursor: pointer;
        transition: transform 150ms var(--ease-out), border-color 150ms var(--ease-out);
      }
      .wb-swatch.active {
        border-color: var(--fg);
        transform: scale(1.12);
      }
      .whiteboard-canvas-wrap {
        position: relative;
        width: 100%;
        height: 210px;
        border-radius: 6px;
        border: 1px solid var(--border-col);
        background-color: var(--surface);
        background-image: radial-gradient(color-mix(in srgb, var(--fg-muted) 28%, transparent) 1px, transparent 1px);
        background-size: 16px 16px;
        overflow: hidden;
      }
      #whiteboard-canvas {
        width: 100%;
        height: 100%;
        display: block;
        touch-action: none;
        cursor: crosshair;
      }

      /* 3. Empirical Big-O Scaling Visualiser Card */
      .bigo-card {
        display: none;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border: 1px solid var(--border-col);
        border-radius: var(--radius-sm);
        background: var(--surface);
      }
      .bigo-card.open { display: flex; }
      .bigo-grid {
        display: grid;
        grid-template-columns: minmax(260px, 1.35fr) minmax(190px, 1fr);
        gap: 10px;
        align-items: center;
      }
      @media (max-width: 780px) {
        .bigo-grid { grid-template-columns: 1fr; }
      }
      .bigo-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 11.5px;
        font-variant-numeric: tabular-nums;
      }
      .bigo-table th, .bigo-table td {
        padding: 4px 6px;
        text-align: right;
        border-bottom: 1px solid var(--border-col);
      }
      .bigo-table th:first-child, .bigo-table td:first-child { text-align: left; }
      .bigo-table th {
        font-size: 10.5px;
        color: var(--fg-muted);
        font-weight: 600;
      }

      /* 4. 30-Second Pattern Flash Drill */
      .flash-shell {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(240px, 0.9fr);
        gap: 12px;
        align-items: start;
      }
      @media (max-width: 860px) {
        .flash-shell { grid-template-columns: 1fr; }
      }
      .flash-choice-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      @media (max-width: 600px) {
        .flash-choice-grid { grid-template-columns: 1fr; }
      }
      .flash-choice-btn {
        text-align: left;
        padding: 11px 12px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-col);
        background: var(--surface);
        color: var(--fg);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        transition: border-color 150ms var(--ease-out), background-color 150ms var(--ease-out), transform 120ms var(--ease-out);
      }
      .flash-choice-btn:hover:not(:disabled) {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 8%, var(--surface));
      }
      .flash-choice-btn:active:not(:disabled) { transform: scale(0.985); }
      .flash-choice-btn.is-correct {
        border-color: var(--success);
        background: var(--success-bg);
        color: var(--success);
      }
      .flash-choice-btn.is-wrong {
        border-color: var(--danger);
        background: var(--danger-bg);
        color: var(--danger);
      }
      .flash-key-badge {
        font-family: var(--font-mono);
        font-size: 10.5px;
        padding: 1px 6px;
        border-radius: 4px;
        border: 1px solid var(--border-col);
        background: var(--surface-2);
        color: var(--fg-secondary);
        flex-shrink: 0;
      }

      /* 5. Think-Aloud Interview Bar */
      .think-aloud-box {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 10px 11px;
        border: 1px solid var(--border-col);
        border-radius: var(--radius-sm);
        background: var(--surface-2);
      }
      .think-aloud-mic-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: var(--fg-muted);
        margin-right: 5px;
      }
      .think-aloud-mic-dot.live {
        background: var(--danger);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 28%, transparent);
      }
      .pillar-pill {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid var(--border-col);
        background: var(--surface);
        color: var(--fg-secondary);
        font-weight: 550;
      }
      .pillar-pill.met {
        border-color: color-mix(in srgb, var(--success) 50%, var(--border-col));
        background: var(--success-bg);
        color: var(--success);
      }

      /* 6. GitHub Gist Sync Modal */
      .gist-sync-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.48);
        backdrop-filter: blur(2px);
        z-index: 96;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .gist-sync-backdrop.open { display: flex; }
      .gist-sync-dialog {
        width: 100%;
        max-width: 520px;
        background: var(--surface);
        border: 1px solid var(--border-col);
        border-radius: var(--radius);
        padding: 16px 18px;
        box-shadow: 0 22px 54px rgba(15, 23, 42, 0.28);
        display: flex;
        flex-direction: column;
        gap: 12px;
        transform: scale(0.95);
        opacity: 0;
        transition: transform 180ms var(--ease-out), opacity 180ms var(--ease-out);
      }
      .gist-sync-backdrop.open .gist-sync-dialog {
        transform: scale(1);
        opacity: 1;
      }
      .gist-sync-dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: var(--fg-muted);
        margin-right: 5px;
      }
      .gist-sync-dot.connected { background: var(--success); }
    `;
    document.head.appendChild(style);
  }

  /* ==========================================================================
     1. RICHER PYTHON TUTOR VISUALISATIONS (2D GRID, BINARY TREE SVG, GRAPH SVG)
     ========================================================================== */
  function extractPrimitivesMap(frame) {
    const map = {};
    for (const v of frame?.frameVars || []) {
      if (v && v.kind === 'primitive') {
        map[v.name] = v.value;
      }
    }
    return map;
  }

  function buildRefLabelsMap(frame) {
    const map = new Map();
    for (const v of frame?.frameVars || []) {
      if (v && v.kind === 'ref' && v.refId) {
        if (!map.has(v.refId)) map.set(v.refId, []);
        map.get(v.refId).push(v.name);
      }
    }
    return map;
  }

  function detectBinaryTree(frame) {
    const objs = frame?.heapObjects || [];
    const byId = new Map(objs.map((o) => [o.id, o]));
    const treeObjs = objs.filter((o) => {
      if (o.type !== 'instance') return false;
      if (o.className === 'TreeNode') return true;
      const names = new Set((o.fields || []).map((f) => f.name));
      return names.has('val') && (names.has('left') || names.has('right'));
    });
    if (!treeObjs.length) return null;

    const childIds = new Set();
    for (const t of treeObjs) {
      for (const f of t.fields || []) {
        if ((f.name === 'left' || f.name === 'right') && f.kind === 'ref' && f.refId) {
          childIds.add(f.refId);
        }
      }
    }
    const refLabels = buildRefLabelsMap(frame);
    let rootId = null;
    for (const v of frame?.frameVars || []) {
      if (v.kind === 'ref' && byId.get(v.refId) && treeObjs.some((t) => t.id === v.refId)) {
        if (['root', 'tree'].includes(v.name)) {
          rootId = v.refId;
          break;
        }
      }
    }
    if (!rootId) {
      const top = treeObjs.find((t) => !childIds.has(t.id));
      rootId = top ? top.id : treeObjs[0].id;
    }

    // BFS layout up to 5 levels (max 31 nodes)
    const nodes = [];
    const edges = [];
    const visited = new Set();
    const queue = [{ id: rootId, depth: 0, slot: 0 }];
    let maxDepth = 0;

    while (queue.length && nodes.length < 31) {
      const cur = queue.shift();
      if (!cur.id || visited.has(cur.id) || cur.depth > 5) continue;
      const obj = byId.get(cur.id);
      if (!obj || obj.type !== 'instance') continue;
      visited.add(cur.id);
      maxDepth = Math.max(maxDepth, cur.depth);
      const valField = (obj.fields || []).find((f) => f.name === 'val');
      const leftField = (obj.fields || []).find((f) => f.name === 'left');
      const rightField = (obj.fields || []).find((f) => f.name === 'right');
      const valStr = valField ? String(valField.value ?? '') : '?';
      nodes.push({
        id: cur.id,
        val: valStr,
        depth: cur.depth,
        slot: cur.slot,
        labels: refLabels.get(cur.id) || [],
      });
      if (leftField && leftField.kind === 'ref' && leftField.refId && byId.has(leftField.refId) && cur.depth < 5) {
        edges.push({ from: cur.id, to: leftField.refId });
        queue.push({ id: leftField.refId, depth: cur.depth + 1, slot: cur.slot * 2 });
      }
      if (rightField && rightField.kind === 'ref' && rightField.refId && byId.has(rightField.refId) && cur.depth < 5) {
        edges.push({ from: cur.id, to: rightField.refId });
        queue.push({ id: rightField.refId, depth: cur.depth + 1, slot: cur.slot * 2 + 1 });
      }
    }
    return nodes.length ? { kind: 'tree', nodes, edges, maxDepth } : null;
  }

  function detectMatrix2D(frame) {
    const objs = frame?.heapObjects || [];
    const byId = new Map(objs.map((o) => [o.id, o]));
    const refLabels = buildRefLabelsMap(frame);
    const preferredOrder = ['dp', 'grid', 'matrix', 'board', 'memo', 'mat', 'heights', 'res'];
    const candidates = [];

    for (const o of objs) {
      if (o.type !== 'list' || !Array.isArray(o.elements)) continue;
      const rows = o.elements;
      if (rows.length < 2 || rows.length > 14) continue;
      if (!rows.every((r) => Array.isArray(r) && r.length >= 2 && r.length <= 14)) continue;
      const firstLen = rows[0].length;
      if (!rows.every((r) => r.length === firstLen)) continue;
      if (!rows.every((r) => r.every((c) => c === null || typeof c === 'number' || typeof c === 'string' || typeof c === 'boolean'))) continue;
      const labels = refLabels.get(o.id) || [];
      // Avoid mistaking 2-col edge/interval lists (e.g. [[1,2],[2,3],[3,4]]) unless named grid/matrix/dp
      const namedMatrix = labels.some((nm) => preferredOrder.includes(nm.toLowerCase()));
      if (firstLen === 2 && rows.length >= 3 && !namedMatrix) continue;
      const prio = namedMatrix ? 10 : 1;
      candidates.push({ obj: o, name: labels[0] || 'matrix', rows, prio });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.prio - a.prio);
    return { kind: 'matrix', ...candidates[0] };
  }

  function detectGraphAdjacency(frame) {
    const objs = frame?.heapObjects || [];
    const refLabels = buildRefLabelsMap(frame);
    const graphNames = new Set(['graph', 'adj', 'adj_list', 'adjlist', 'g', 'edges', 'neighbors', 'neighbours']);

    for (const o of objs) {
      const labels = refLabels.get(o.id) || [];
      const isNamedGraph = labels.some((nm) => graphNames.has(nm.toLowerCase()));
      if (o.type === 'dict' && Array.isArray(o.entries) && o.entries.length >= 2 && o.entries.length <= 14) {
        const listVals = o.entries.filter((e) => Array.isArray(e[1]));
        if (listVals.length < 2) continue;
        if (!isNamedGraph) {
          // Require companion traversal variable to avoid rendering arbitrary dict-of-lists as a graph
          const varNames = new Set((frame?.frameVars || []).map((v) => String(v.name || '').toLowerCase()));
          const hasGraphVar = ['visited', 'seen', 'queue', 'q', 'dist', 'indegree', 'color', 'colour'].some((k) => varNames.has(k));
          if (!hasGraphVar) continue;
        }
        const nodeSet = new Set();
        const edgeList = [];
        for (const [k, nbrs] of o.entries) {
          const u = String(k);
          nodeSet.add(u);
          if (!Array.isArray(nbrs)) continue;
          for (const item of nbrs.slice(0, 10)) {
            if (Array.isArray(item) && item.length >= 2) {
              const v = String(item[0]);
              nodeSet.add(v);
              edgeList.push({ u, v, w: String(item[1]) });
            } else if (typeof item === 'string' || typeof item === 'number') {
              const v = String(item);
              nodeSet.add(v);
              edgeList.push({ u, v, w: '' });
            }
          }
        }
        const nodes = Array.from(nodeSet).slice(0, 14);
        if (nodes.length >= 2) {
          return { kind: 'graph', name: labels[0] || 'graph', nodes, edges: edgeList };
        }
      }
    }
    return null;
  }

  function renderTreeVisualHtml(tree) {
    const W = 520;
    const levelH = 44;
    const H = Math.max(104, (tree.maxDepth + 1) * levelH + 34);
    const pos = new Map();
    for (const n of tree.nodes) {
      const slots = Math.pow(2, n.depth);
      const x = ((n.slot + 0.5) / slots) * (W - 44) + 22;
      const y = 26 + n.depth * levelH;
      pos.set(n.id, { x, y });
    }

    const edgesSvg = tree.edges
      .map((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return '';
        return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="var(--border-col)" stroke-width="1.6"></line>`;
      })
      .join('');

    const nodesSvg = tree.nodes
      .map((n) => {
        const pt = pos.get(n.id);
        const isActive = n.labels.length > 0;
        const fill = isActive ? 'color-mix(in srgb, var(--accent) 16%, var(--surface))' : 'var(--surface)';
        const stroke = isActive ? 'var(--accent)' : 'var(--border-col)';
        const lbl = n.labels.length
          ? `<text x="${pt.x.toFixed(1)}" y="${(pt.y - 18).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(n.labels.join(','))}</text>`
          : '';
        return (
          `<g>` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="14" fill="${fill}" stroke="${stroke}" stroke-width="${isActive ? 2 : 1.4}"></circle>` +
          `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="650" fill="var(--fg)" font-family="var(--font-mono)">${esc(n.val)}</text>` +
          lbl +
          `</g>`
        );
      })
      .join('');

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Binary Tree Visualiser <span class="stat-pill tabular">${tree.nodes.length} nodes</span></span>` +
      `<span class="muted" style="font-size:10.5px;">Highlighted nodes show active pointer variables in the current stack frame</span>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-svg-stage" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live binary tree state">${edgesSvg}${nodesSvg}</svg>` +
      `</div>`
    );
  }

  function renderMatrixVisualHtml(mat, frame, prevFrame) {
    const prims = extractPrimitivesMap(frame);
    const rows = mat.rows;
    const R = rows.length;
    const C = rows[0].length;

    // Locate previous matrix by variable reference name first (stable across heap_N shifts), then by id
    let prevRows = null;
    if (prevFrame) {
      const prevRefs = buildRefLabelsMap(prevFrame);
      const prevObjs = prevFrame.heapObjects || [];
      let prevObj = null;
      if (mat.name) {
        prevObj = prevObjs.find((o) => Array.isArray(o.elements) && (prevRefs.get(o.id) || []).includes(mat.name)) || null;
      }
      if (!prevObj) {
        prevObj = prevObjs.find((o) => o.id === mat.obj.id && Array.isArray(o.elements)) || null;
      }
      if (prevObj) prevRows = prevObj.elements;
    }

    // Detect numeric range for subtle DP heatmap shading
    const nums = [];
    for (const row of rows) {
      for (const v of row) {
        if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
      }
    }
    const minVal = nums.length ? Math.min(...nums) : 0;
    const maxVal = nums.length ? Math.max(...nums) : 0;
    const hasHeatmap = nums.length === R * C && maxVal > minVal;

    // Active cursor pairs
    const cursors = [];
    const pairs = [['r', 'c'], ['row', 'col'], ['i', 'j'], ['nr', 'nc'], ['x', 'y']];
    for (const [rk, ck] of pairs) {
      if (Number.isInteger(prims[rk]) && Number.isInteger(prims[ck])) {
        cursors.push({ r: prims[rk], c: prims[ck], label: `${rk},${ck}` });
      }
    }
    const topB = Number.isInteger(prims.top) ? prims.top : null;
    const botB = Number.isInteger(prims.bottom) ? prims.bottom : null;
    const leftB = Number.isInteger(prims.left) ? prims.left : null;
    const rightB = Number.isInteger(prims.right) ? prims.right : null;

    let thead = '<tr><th class="pt-grid-idx"></th>';
    for (let c = 0; c < C; c++) thead += `<th class="pt-grid-idx">c${c}</th>`;
    thead += '</tr>';

    let tbody = '';
    for (let r = 0; r < R; r++) {
      tbody += `<tr><td class="pt-grid-idx">r${r}</td>`;
      for (let c = 0; c < C; c++) {
        const val = rows[r][c];
        const prevVal = prevRows && prevRows[r] ? prevRows[r][c] : val;
        const mutated = prevRows !== null && JSON.stringify(val) !== JSON.stringify(prevVal);
        const hitCursors = cursors.filter((k) => k.r === r && k.c === c);
        const onBound = (topB !== null && r === topB) || (botB !== null && r === botB) || (leftB !== null && c === leftB) || (rightB !== null && c === rightB);
        let bgStyle = '';
        if (!mutated && hasHeatmap && typeof val === 'number') {
          const pct = Math.round(((val - minVal) / (maxVal - minVal)) * 22);
          if (pct > 0) bgStyle = `background:color-mix(in srgb, var(--accent) ${pct}%, var(--surface));`;
        } else if (!mutated && (val === '1' || val === '#')) {
          bgStyle = `background:color-mix(in srgb, var(--success) 16%, var(--surface));`;
        }
        const cls = ['pt-grid-cell', mutated ? 'is-mutated' : '', hitCursors.length ? 'is-cursor' : '', onBound ? 'is-bound' : ''].filter(Boolean).join(' ');
        const valDisp = val === null ? 'None' : String(val);
        const ptrHtml = hitCursors.length ? `<span class="pt-grid-cell-ptr">${esc(hitCursors.map((k) => k.label).join(' '))}</span>` : '';
        tbody += `<td class="${cls}" style="${bgStyle}">${esc(valDisp)}${ptrHtml}</td>`;
      }
      tbody += '</tr>';
    }

    const boundParts = [
      topB !== null ? `top=${topB}` : '',
      botB !== null ? `bottom=${botB}` : '',
      leftB !== null ? `left=${leftB}` : '',
      rightB !== null ? `right=${rightB}` : '',
    ].filter(Boolean);
    const metaHtml = boundParts.length
      ? `<div class="pt-rich-meta-pills">${boundParts.map((b) => `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${esc(b)}</span>`).join('')}</div>`
      : `<span class="muted tabular" style="font-size:10.5px;">Green cells mutated on this step; outlined cells match active (r, c) or (i, j) cursors</span>`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">2D Grid / DP Matrix: <code>${esc(mat.name)}</code> <span class="stat-pill tabular">${R} x ${C}</span></span>` +
      metaHtml +
      `</div>` +
      `<div class="pt-rich-canvas-scroll"><table class="pt-grid-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`
    );
  }

  function renderGraphVisualHtml(graph, frame) {
    const objs = frame?.heapObjects || [];
    const byId = new Map(objs.map((o) => [o.id, o]));
    const visitedSet = new Set();
    const frontierSet = new Set();
    const activeNodes = new Set();

    for (const v of frame?.frameVars || []) {
      const nm = String(v.name || '').toLowerCase();
      if (v.kind === 'ref' && v.refId) {
        const obj = byId.get(v.refId);
        if (!obj) continue;
        const elems = Array.isArray(obj.elements)
          ? obj.elements
          : (Array.isArray(obj.entries) ? obj.entries.map((e) => e[0]) : []);
        if (['visited', 'seen', 'done', 'dist'].includes(nm)) {
          elems.forEach((x) => visitedSet.add(String(Array.isArray(x) ? x[0] : x)));
        } else if (['queue', 'q', 'stack', 'heap', 'pq', 'frontier'].includes(nm)) {
          elems.forEach((x) => frontierSet.add(String(Array.isArray(x) ? x[x.length - 1] : x)));
        }
      } else if (v.kind === 'primitive' && ['u', 'v', 'node', 'curr', 'cur', 'src', 'nei'].includes(nm)) {
        activeNodes.add(String(v.value));
      }
    }

    const W = 500;
    const H = 196;
    const cx = W / 2;
    const cy = H / 2;
    const rad = Math.min(W, H) * 0.36;
    const pos = new Map();
    graph.nodes.forEach((id, idx) => {
      const angle = (2 * Math.PI * idx) / graph.nodes.length - Math.PI / 2;
      pos.set(id, { x: cx + rad * Math.cos(angle), y: cy + rad * Math.sin(angle) });
    });

    const edgesSvg = graph.edges.slice(0, 48).map((e) => {
      const a = pos.get(e.u);
      const b = pos.get(e.v);
      if (!a || !b || e.u === e.v) return '';
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const wTxt = e.w
        ? `<text x="${mx.toFixed(1)}" y="${(my - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="var(--fg-secondary)" font-family="var(--font-mono)">${esc(e.w)}</text>`
        : '';
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="var(--border-col)" stroke-width="1.4" marker-end="url(#pt-graph-arr)"></line>${wTxt}`;
    }).join('');

    const nodesSvg = graph.nodes.map((id) => {
      const pt = pos.get(id);
      let fill = 'var(--surface)';
      let stroke = 'var(--border-col)';
      let sw = 1.4;
      if (activeNodes.has(id)) {
        fill = 'color-mix(in srgb, var(--accent) 20%, var(--surface))';
        stroke = 'var(--accent)';
        sw = 2.2;
      } else if (frontierSet.has(id)) {
        fill = 'color-mix(in srgb, var(--warn) 18%, var(--surface))';
        stroke = 'var(--warn)';
        sw = 1.9;
      } else if (visitedSet.has(id)) {
        fill = 'color-mix(in srgb, var(--success) 18%, var(--surface))';
        stroke = 'var(--success)';
        sw = 1.8;
      }
      const shortLbl = id.length > 5 ? id.slice(0, 4) + '..' : id;
      return (
        `<g>` +
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="15" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"></circle>` +
        `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="650" fill="var(--fg)" font-family="var(--font-mono)">${esc(shortLbl)}</text>` +
        `</g>`
      );
    }).join('');

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Graph State Visualiser: <code>${esc(graph.name)}</code> <span class="stat-pill tabular">${graph.nodes.length} nodes</span></span>` +
      `<span class="muted" style="font-size:10.5px;">Accent = active, Amber = queue/frontier, Green = visited</span>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-svg-stage" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live graph traversal state">` +
      `<defs><marker id="pt-graph-arr" viewBox="0 0 10 10" refX="19" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-muted)"></path></marker></defs>` +
      `${edgesSvg}${nodesSvg}</svg>` +
      `</div>`
    );
  }

  function onVisualiserFrame(frame, prevFrame) {
    v3State.lastFrame = frame || null;
    v3State.lastPrevFrame = prevFrame || null;
    const strip = document.getElementById('pt-rich-visual-strip');
    if (!strip) return;
    if (!v3State.autoVisualOn || !frame) {
      strip.classList.remove('visible');
      return;
    }
    const prevScrollEl = strip.querySelector('.pt-rich-canvas-scroll');
    const savedScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
    const savedScrollLeft = prevScrollEl ? prevScrollEl.scrollLeft : 0;
    const renderRichContent = (html) => {
      strip.innerHTML = html;
      strip.classList.add('visible');
      const nextScrollEl = strip.querySelector('.pt-rich-canvas-scroll');
      if (nextScrollEl) {
        nextScrollEl.scrollTop = savedScrollTop;
        nextScrollEl.scrollLeft = savedScrollLeft;
      }
    };
    const tree = detectBinaryTree(frame);
    if (tree) {
      renderRichContent(renderTreeVisualHtml(tree));
      return;
    }
    const mat = detectMatrix2D(frame);
    if (mat) {
      renderRichContent(renderMatrixVisualHtml(mat, frame, prevFrame));
      return;
    }
    const graph = detectGraphAdjacency(frame);
    if (graph) {
      renderRichContent(renderGraphVisualHtml(graph, frame));
      return;
    }
    strip.classList.remove('visible');
  }

  function mountVisualOverlayControls() {
    const visCard = document.getElementById('live-visualiser-card');
    if (!visCard || document.getElementById('pt-rich-visual-strip')) return;

    const split = document.getElementById('pt-workspace-split');
    const strip = document.createElement('div');
    strip.id = 'pt-rich-visual-strip';
    strip.className = 'pt-rich-visual-strip';
    strip.setAttribute('aria-label', 'Automatic Grid, Tree, and Graph visualiser');
    if (split && split.parentNode) {
      split.parentNode.insertBefore(strip, split);
    }

    const toggleCodeBtn = document.getElementById('pt-toggle-code-btn');
    if (toggleCodeBtn && toggleCodeBtn.parentNode && !document.getElementById('pt-visual-overlay-toggle')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'pt-visual-overlay-toggle';
      btn.className = 'btn-subtle-accent';
      btn.style.cssText = 'padding:3px 8px; font-size:11.5px;';
      btn.title = 'Automatically render 2D matrices, binary trees, and graphs above the Python Tutor heap';
      btn.textContent = 'Auto Visual: On';
      btn.addEventListener('click', () => {
        v3State.autoVisualOn = !v3State.autoVisualOn;
        btn.textContent = v3State.autoVisualOn ? 'Auto Visual: On' : 'Auto Visual: Off';
        btn.className = v3State.autoVisualOn ? 'btn-subtle-accent' : '';
        onVisualiserFrame(v3State.lastFrame, v3State.lastPrevFrame);
      });
      toggleCodeBtn.parentNode.insertBefore(btn, toggleCodeBtn);
    }
  }

  /* ==========================================================================
     2. PER-PROBLEM COLLAPSIBLE VISUAL WHITEBOARD SCRATCHPAD
     ========================================================================== */
  function resolveInkColor(token) {
    const cs = getComputedStyle(document.documentElement);
    if (token === 'accent') return cs.getPropertyValue('--accent').trim() || '#2563eb';
    if (token === 'green') return cs.getPropertyValue('--success').trim() || '#16a34a';
    return cs.getPropertyValue('--fg').trim() || '#111827';
  }

  function resizeAndDrawWhiteboard() {
    const canvas = document.getElementById('whiteboard-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawList = v3State.wbActiveStroke ? [...v3State.wbStrokes, v3State.wbActiveStroke] : v3State.wbStrokes;
    let boxCounter = 0;

    for (const s of drawList) {
      if (!s || !Array.isArray(s.pts) || !s.pts.length) continue;
      const color = resolveInkColor(s.c || 'ink');
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = s.t === 'pen' ? 2.1 : 1.8;

      if (s.t === 'pen') {
        ctx.beginPath();
        const p0 = s.pts[0];
        ctx.moveTo(p0[0] * rect.width, p0[1] * rect.height);
        for (let i = 1; i < s.pts.length; i++) {
          ctx.lineTo(s.pts[i][0] * rect.width, s.pts[i][1] * rect.height);
        }
        ctx.stroke();
      } else if (s.t === 'arrow' && s.pts.length >= 2) {
        const a = s.pts[0];
        const b = s.pts[s.pts.length - 1];
        const x1 = a[0] * rect.width;
        const y1 = a[1] * rect.height;
        const x2 = b[0] * rect.width;
        const y2 = b[1] * rect.height;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = 9;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang - 0.48), y2 - head * Math.sin(ang - 0.48));
        ctx.lineTo(x2 - head * Math.cos(ang + 0.48), y2 - head * Math.sin(ang + 0.48));
        ctx.closePath();
        ctx.fill();
      } else if (s.t === 'box' && s.pts.length >= 2) {
        boxCounter++;
        const a = s.pts[0];
        const b = s.pts[s.pts.length - 1];
        const x = Math.min(a[0], b[0]) * rect.width;
        const y = Math.min(a[1], b[1]) * rect.height;
        const w = Math.max(24, Math.abs(b[0] - a[0]) * rect.width);
        const h = Math.max(22, Math.abs(b[1] - a[1]) * rect.height);
        const r = Math.min(7, w / 4, h / 4);
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
        ctx.stroke();
        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(s.lbl || boxCounter), x + w / 2, y + h / 2);
      }
    }

    const cntEl = document.getElementById('wb-stroke-count');
    if (cntEl) cntEl.textContent = `${v3State.wbStrokes.length} ${v3State.wbStrokes.length === 1 ? 'stroke' : 'strokes'}`;
  }

  function flushWhiteboardSave() {
    if (!v3State.wbSaveTimer) return;
    clearTimeout(v3State.wbSaveTimer);
    v3State.wbSaveTimer = null;
    const bridge = B();
    const key = v3State.wbProbKey;
    if (!key || !bridge?.apiPost) return;
    const payloadStrokes = v3State.wbStrokes.slice(0, 120);
    bridge.apiPost('/api/progress', {
      whiteboardKey: key,
      whiteboardStrokes: payloadStrokes,
    }, { keepalive: true }).catch(() => {});
  }

  function scheduleWhiteboardSave() {
    const bridge = B();
    const key = v3State.wbProbKey || bridge?.activeProblemKey?.() || '';
    if (!key) return;
    const payloadStrokes = v3State.wbStrokes.slice(0, 120);
    if (bridge?.state?.progress) {
      bridge.state.progress.whiteboards = bridge.state.progress.whiteboards || {};
      bridge.state.progress.whiteboards[key] = payloadStrokes;
    }
    if (v3State.wbSaveTimer) clearTimeout(v3State.wbSaveTimer);
    v3State.wbSaveTimer = setTimeout(() => {
      v3State.wbSaveTimer = null;
      bridge?.apiPost?.('/api/progress', {
        whiteboardKey: key,
        whiteboardStrokes: payloadStrokes,
      }).catch(() => {});
    }, 350);
  }

  function loadWhiteboardForProblem(p) {
    flushWhiteboardSave();
    const bridge = B();
    const key = bridge?.activeProblemKey?.(p) || (p ? (p.isCurated ? String(p.id) : `day-${p.day}`) : '');
    v3State.wbProbKey = key;
    const saved = bridge?.state?.progress?.whiteboards?.[key];
    v3State.wbStrokes = Array.isArray(saved) ? JSON.parse(JSON.stringify(saved)) : [];
    v3State.wbActiveStroke = null;
    if (v3State.wbOpen) {
      requestAnimationFrame(resizeAndDrawWhiteboard);
    }
    const btn = document.getElementById('scratchpad-toggle-btn');
    if (btn) {
      btn.textContent = v3State.wbStrokes.length ? `Scratchpad (${v3State.wbStrokes.length})` : 'Scratchpad';
    }
  }

  function mountWhiteboard() {
    const stressBtn = document.getElementById('stress-test-btn');
    if (stressBtn && stressBtn.parentNode && !document.getElementById('scratchpad-toggle-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'scratchpad-toggle-btn';
      btn.title = 'Open per-problem visual whiteboard scratchpad to sketch trees, pointers, and DP grids';
      btn.textContent = 'Scratchpad';
      btn.addEventListener('click', () => {
        v3State.wbOpen = !v3State.wbOpen;
        const card = document.getElementById('whiteboard-card');
        if (card) card.classList.toggle('open', v3State.wbOpen);
        btn.classList.toggle('btn-subtle-accent', v3State.wbOpen);
        if (v3State.wbOpen) requestAnimationFrame(resizeAndDrawWhiteboard);
      });
      stressBtn.parentNode.insertBefore(btn, stressBtn);
    }

    const editorFrame = document.getElementById('editor-frame');
    if (!editorFrame || !editorFrame.parentNode || document.getElementById('whiteboard-card')) return;

    const card = document.createElement('div');
    card.id = 'whiteboard-card';
    card.className = 'whiteboard-card';
    card.setAttribute('aria-label', 'Visual algorithm whiteboard scratchpad');
    card.innerHTML =
      `<div class="whiteboard-toolbar">` +
      `<div class="whiteboard-tool-group">` +
      `<span style="font-size:11.5px; font-weight:650; color:var(--fg); margin-right:4px;">Scratchpad</span>` +
      `<button type="button" class="wb-tool-btn active" data-wb-tool="pen">Pen</button>` +
      `<button type="button" class="wb-tool-btn" data-wb-tool="arrow">Arrow</button>` +
      `<button type="button" class="wb-tool-btn" data-wb-tool="box">Node Box</button>` +
      `<button type="button" class="wb-tool-btn" data-wb-tool="eraser">Eraser</button>` +
      `<span style="width:1px; height:14px; background:var(--border-col); margin:0 3px;"></span>` +
      `<button type="button" class="wb-swatch active" data-wb-color="ink" style="background:var(--fg);" title="Ink colour" aria-label="Ink colour"></button>` +
      `<button type="button" class="wb-swatch" data-wb-color="accent" style="background:var(--accent);" title="Accent colour" aria-label="Accent colour"></button>` +
      `<button type="button" class="wb-swatch" data-wb-color="green" style="background:var(--success);" title="Green colour" aria-label="Green colour"></button>` +
      `</div>` +
      `<div class="whiteboard-tool-group">` +
      `<span id="wb-stroke-count" class="muted tabular" style="font-size:10.5px; margin-right:4px;">0 strokes</span>` +
      `<button type="button" id="wb-undo-btn" class="wb-tool-btn">Undo</button>` +
      `<button type="button" id="wb-clear-btn" class="wb-tool-btn">Clear</button>` +
      `<button type="button" id="wb-close-btn" class="wb-tool-btn">Close</button>` +
      `</div>` +
      `</div>` +
      `<div class="whiteboard-canvas-wrap"><canvas id="whiteboard-canvas"></canvas></div>`;
    editorFrame.parentNode.insertBefore(card, editorFrame);

    card.querySelectorAll('[data-wb-tool]').forEach((b) => {
      b.addEventListener('click', () => {
        v3State.wbTool = b.getAttribute('data-wb-tool');
        card.querySelectorAll('[data-wb-tool]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });
    card.querySelectorAll('[data-wb-color]').forEach((b) => {
      b.addEventListener('click', () => {
        v3State.wbColor = b.getAttribute('data-wb-color');
        card.querySelectorAll('[data-wb-color]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });
    document.getElementById('wb-undo-btn')?.addEventListener('click', () => {
      v3State.wbStrokes.pop();
      resizeAndDrawWhiteboard();
      scheduleWhiteboardSave();
    });
    document.getElementById('wb-clear-btn')?.addEventListener('click', () => {
      v3State.wbStrokes = [];
      resizeAndDrawWhiteboard();
      scheduleWhiteboardSave();
    });
    document.getElementById('wb-close-btn')?.addEventListener('click', () => {
      v3State.wbOpen = false;
      card.classList.remove('open');
      document.getElementById('scratchpad-toggle-btn')?.classList.remove('btn-subtle-accent');
    });

    const canvas = document.getElementById('whiteboard-canvas');
    const normPoint = (ev) => {
      const r = canvas.getBoundingClientRect();
      return [
        Math.max(0, Math.min(1, Number(((ev.clientX - r.left) / Math.max(1, r.width)).toFixed(4)))),
        Math.max(0, Math.min(1, Number(((ev.clientY - r.top) / Math.max(1, r.height)).toFixed(4)))),
      ];
    };

    const eraseNear = (pt) => {
      const before = v3State.wbStrokes.length;
      v3State.wbStrokes = v3State.wbStrokes.filter((s) => {
        return !(s.pts || []).some((p) => Math.hypot(p[0] - pt[0], p[1] - pt[1]) < 0.035);
      });
      if (v3State.wbStrokes.length !== before) {
        resizeAndDrawWhiteboard();
        scheduleWhiteboardSave();
      }
    };

    canvas.addEventListener('pointerdown', (ev) => {
      canvas.setPointerCapture?.(ev.pointerId);
      const pt = normPoint(ev);
      if (v3State.wbTool === 'eraser') {
        v3State.wbDrawing = true;
        eraseNear(pt);
        return;
      }
      v3State.wbDrawing = true;
      const boxCount = v3State.wbStrokes.filter((s) => s.t === 'box').length + 1;
      v3State.wbActiveStroke = {
        t: v3State.wbTool,
        c: v3State.wbColor,
        pts: [pt],
        ...(v3State.wbTool === 'box' ? { lbl: String(boxCount) } : {}),
      };
      resizeAndDrawWhiteboard();
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (!v3State.wbDrawing) return;
      const pt = normPoint(ev);
      if (v3State.wbTool === 'eraser') {
        eraseNear(pt);
        return;
      }
      if (!v3State.wbActiveStroke) return;
      if (v3State.wbTool === 'pen') {
        const last = v3State.wbActiveStroke.pts[v3State.wbActiveStroke.pts.length - 1];
        if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.004 && v3State.wbActiveStroke.pts.length < 180) {
          v3State.wbActiveStroke.pts.push(pt);
        }
      } else {
        v3State.wbActiveStroke.pts = [v3State.wbActiveStroke.pts[0], pt];
      }
      resizeAndDrawWhiteboard();
    });

    const finishStroke = () => {
      if (!v3State.wbDrawing) return;
      v3State.wbDrawing = false;
      if (v3State.wbActiveStroke) {
        if (v3State.wbActiveStroke.pts.length === 1 && v3State.wbActiveStroke.t === 'box') {
          const p0 = v3State.wbActiveStroke.pts[0];
          v3State.wbActiveStroke.pts.push([Math.min(0.98, p0[0] + 0.08), Math.min(0.96, p0[1] + 0.16)]);
        }
        v3State.wbStrokes.push(v3State.wbActiveStroke);
        if (v3State.wbStrokes.length > 120) v3State.wbStrokes = v3State.wbStrokes.slice(-120);
        v3State.wbActiveStroke = null;
        resizeAndDrawWhiteboard();
        scheduleWhiteboardSave();
        const btn = document.getElementById('scratchpad-toggle-btn');
        if (btn) btn.textContent = `Scratchpad (${v3State.wbStrokes.length})`;
      }
    };
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    // Redraw cleanly on Light/Dark theme switch or panel resize
    document.getElementById('theme-btn')?.addEventListener('click', () => {
      setTimeout(() => {
        if (v3State.wbOpen) resizeAndDrawWhiteboard();
      }, 40);
    });
    const wbWrap = card.querySelector('.whiteboard-canvas-wrap');
    if (wbWrap && typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        if (v3State.wbOpen) resizeAndDrawWhiteboard();
      });
      ro.observe(wbWrap);
    }
  }

  /* ==========================================================================
     3. EMPIRICAL BIG-O SCALING VISUALISER
     ========================================================================== */
  function buildBigOSvgChart(res) {
    const pts = res.points || [];
    const ref = res.referenceCurves || {};
    const W = 460;
    const H = 180;
    const pad = { l: 48, r: 16, t: 18, b: 30 };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;

    const maxN = Math.max(...pts.map((p) => Number(p.n) || 1));
    const minN = Math.min(...pts.map((p) => Number(p.n) || 1));
    const measuredMax = Math.max(...pts.map((p) => Number(p.ops) || 1));
    // Clamp vertical ceiling so O(N^2) reference does not crush an O(N) user curve flat
    const yCeiling = Math.max(measuredMax * 1.25, 10);

    const xOf = (n) => pad.l + ((n - minN) / Math.max(1, maxN - minN)) * plotW;
    const yOf = (ops) => pad.t + plotH - Math.min(1.06, Math.max(0, ops / yCeiling)) * plotH;

    let gridSvg = '';
    for (let i = 0; i <= 3; i++) {
      const val = Math.round((yCeiling * i) / 3);
      const y = pad.t + plotH - (plotH * i) / 3;
      gridSvg += `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-dasharray="2 3" stroke-width="1"></line>`;
      gridSvg += `<text x="${pad.l - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${val}</text>`;
    }

    const refMeta = [
      { key: 'O(N)', color: 'var(--success)', dash: '4 3' },
      { key: 'O(N log N)', color: 'var(--warn)', dash: '5 3' },
      { key: 'O(N^2)', color: 'var(--danger)', dash: '2 3' },
    ];
    let refSvg = '';
    for (const rm of refMeta) {
      const vals = ref[rm.key];
      if (!Array.isArray(vals) || vals.length !== pts.length) continue;
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.n).toFixed(1)} ${yOf(vals[idx]).toFixed(1)}`).join(' ');
      refSvg += `<path d="${d}" fill="none" stroke="${rm.color}" stroke-width="1.4" stroke-dasharray="${rm.dash}" opacity="0.72"></path>`;
    }

    const userD = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.n).toFixed(1)} ${yOf(p.ops).toFixed(1)}`).join(' ');
    const dotsSvg = pts.map((p) => {
      const cx = xOf(p.n);
      const cy = yOf(p.ops);
      return (
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.5"></circle>` +
        `<text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="var(--fg-secondary)" font-family="var(--font-mono)">N=${Number(p.n) || 0}</text>`
      );
    }).join('');

    return (
      `<svg viewBox="0 0 ${W} ${H}" width="100%" style="height:auto; display:block;" role="img" aria-label="Empirical Big-O step count scaling chart">` +
      gridSvg +
      `<line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + plotH}" stroke="var(--border-col)" stroke-width="1.2"></line>` +
      `<line x1="${pad.l}" y1="${pad.t + plotH}" x2="${W - pad.r}" y2="${pad.t + plotH}" stroke="var(--border-col)" stroke-width="1.2"></line>` +
      refSvg +
      `<path d="${userD}" fill="none" stroke="var(--accent)" stroke-width="2.4"></path>` +
      dotsSvg +
      `</svg>`
    );
  }

  function renderBigOCard(res, errMsg = '') {
    const card = document.getElementById('bigo-bench-card');
    if (!card) return;
    card.classList.add('open');
    if (errMsg || !res?.ok) {
      card.innerHTML =
        `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">` +
        `<span style="font-size:12px; font-weight:650; color:var(--danger);">Empirical Big-O Scaling Plotter</span>` +
        `<button type="button" id="bigo-close-btn" style="padding:2px 8px; font-size:11px;">Close</button>` +
        `</div>` +
        `<div class="muted" style="font-size:12px;">${esc(errMsg || res?.error || 'Could not run complexity benchmark.')}</div>`;
      document.getElementById('bigo-close-btn')?.addEventListener('click', () => card.classList.remove('open'));
      return;
    }

    const pts = res.points || [];
    const okTone = res.status === 'optimal' ? 'var(--success)' : 'var(--warn)';
    const rowsHtml = pts.map((pt, idx) => {
      const ratio = idx > 0 && pts[idx - 1].ops > 0 ? `${(pt.ops / pts[idx - 1].ops).toFixed(2)}x` : 'base';
      return `<tr><td>N = ${Number(pt.n)}</td><td>${Number(pt.ops).toLocaleString()}</td><td>${Number(pt.ms).toFixed(2)} ms</td><td>${ratio}</td></tr>`;
    }).join('');

    card.innerHTML =
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">` +
      `<span style="font-size:12px; font-weight:650; color:var(--fg);">Empirical Big-O Scaling Plot</span>` +
      `<span class="stat-pill tabular" style="color:${okTone}; border-color:${okTone};">Detected: ${esc(res.detectedClass)}</span>` +
      `<span class="stat-pill tabular">Target: ${esc(res.targetOptimal)}</span>` +
      `</div>` +
      `<button type="button" id="bigo-close-btn" style="padding:2px 8px; font-size:11px;">Close</button>` +
      `</div>` +
      `<div style="font-size:12px; color:var(--fg-secondary);">${esc(res.verdict || '')}</div>` +
      `<div class="bigo-grid">` +
      `<div>${buildBigOSvgChart(res)}` +
      `<div style="display:flex; gap:10px; flex-wrap:wrap; font-size:10.5px; color:var(--fg-muted); padding-left:8px;">` +
      `<span><span style="color:var(--accent); font-weight:700;">Solid</span> Your Code Ops</span>` +
      `<span><span style="color:var(--success);">Dashed</span> O(N)</span>` +
      `<span><span style="color:var(--warn);">Dashed</span> O(N log N)</span>` +
      `<span><span style="color:var(--danger);">Dashed</span> O(N^2)</span>` +
      `</div></div>` +
      `<div><table class="bigo-table"><thead><tr><th>Size</th><th>Step Ops</th><th>Time</th><th>Growth</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>` +
      `</div>`;
    document.getElementById('bigo-close-btn')?.addEventListener('click', () => card.classList.remove('open'));
  }

  async function runBigOBenchmark() {
    if (v3State.bigOLoading) return;
    const bridge = B();
    const btn = document.getElementById('bigo-bench-btn');
    const code = document.getElementById('code-editor')?.value || '';
    v3State.bigOLoading = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Plotting...';
    }
    try {
      const payload = {
        ...bridge.activeProblemIdPayload(),
        language: bridge.state.activeLang || 'python',
        code,
      };
      const res = await bridge.apiPost('/api/complexity-bench', payload);
      v3State.bigOResult = res;
      renderBigOCard(res);
      document.getElementById('bigo-bench-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      renderBigOCard(null, err?.message || String(err));
    } finally {
      v3State.bigOLoading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Big-O Plot';
      }
    }
  }

  function mountBigOPlotter() {
    const stressBtn = document.getElementById('stress-test-btn');
    if (stressBtn && stressBtn.parentNode && !document.getElementById('bigo-bench-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'bigo-bench-btn';
      btn.title = 'Run your Python code across 4 scaled input sizes and plot measured operations against O(N), O(N log N), and O(N^2)';
      btn.textContent = 'Big-O Plot';
      btn.addEventListener('click', runBigOBenchmark);
      stressBtn.insertAdjacentElement('afterend', btn);
    }

    const consoleBox = document.getElementById('test-console-box');
    const resultsEl = document.getElementById('test-results-container');
    if (consoleBox && resultsEl && !document.getElementById('bigo-bench-card')) {
      const card = document.createElement('div');
      card.id = 'bigo-bench-card';
      card.className = 'bigo-card';
      consoleBox.insertBefore(card, resultsEl);
    }
  }

  /* ==========================================================================
     4. 30-SECOND PATTERN RECOGNITION FLASH DRILLS (TAB 2 4TH MODE)
     ========================================================================== */
  function stopFlashTimer() {
    if (v3State.flash.timerId) {
      clearInterval(v3State.flash.timerId);
      v3State.flash.timerId = null;
    }
  }

  function sanitiseFlashStatement(prob) {
    let text = String(prob?.statement || '').trim();
    const title = String(prob?.title || '').trim();
    if (title.length >= 4) {
      const escTitle = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escTitle, 'gi'), '[problem target]');
    }
    text = text.replace(/LC\s*\d+/gi, '[masked]');
    return text.length > 360 ? text.slice(0, 357) + '...' : text;
  }

  function pickFlashPool() {
    const bridge = B();
    const all = (bridge?.state?.problems || []).filter((p) => !p.isSql && Array.isArray(p.tags) && p.tags.length > 0);
    const scope = v3State.flash.scope;
    if (scope === 'weak') {
      const weakNames = new Set((bridge?.state?.spacedRepetition?.weakTopics || []).map((w) => w.name));
      const matched = all.filter((p) => p.tags.some((t) => weakNames.has(t)));
      return matched.length >= 4 ? matched : all;
    }
    if (scope === 'due') {
      const dueDays = new Set((bridge?.state?.spacedRepetition?.dueReview || []).map((d) => Number(d.day)));
      const matched = all.filter((p) => dueDays.has(Number(p.day)));
      return matched.length >= 4 ? matched : all;
    }
    if (scope === 'phase1') return all.filter((p) => Number(p.phase) <= 6);
    if (scope === 'phase2') return all.filter((p) => Number(p.phase) >= 7);
    return all;
  }

  function fisherYatesShuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function startNextFlashCard() {
    stopFlashTimer();
    const pool = pickFlashPool();
    if (!pool.length) return;
    const fresh = pool.filter((p) => !v3State.flash.recentDays.includes(p.day));
    const bucket = fresh.length ? fresh : pool;
    const chosen = bucket[Math.floor(Math.random() * bucket.length)];
    v3State.flash.recentDays.push(chosen.day);
    if (v3State.flash.recentDays.length > 25) v3State.flash.recentDays.shift();

    const correctTag = chosen.tags[0];
    const allTags = Array.from(new Set((B()?.state?.problems || []).map((p) => p.tags?.[0]).filter(Boolean)));
    const distractors = fisherYatesShuffle(allTags.filter((t) => t !== correctTag && !chosen.tags.includes(t))).slice(0, 3);
    const choices = fisherYatesShuffle([correctTag, ...distractors]);

    v3State.flash.active = true;
    v3State.flash.revealed = false;
    v3State.flash.currentProb = chosen;
    v3State.flash.correctTag = correctTag;
    v3State.flash.choices = choices;
    v3State.flash.chosenTag = '';
    v3State.flash.timeLeft = 30;

    v3State.flash.timerId = setInterval(() => {
      if (!v3State.flash.active || v3State.flash.revealed) return;
      const coachOpen = document.getElementById('pane-coach')?.classList.contains('active');
      const flashOpen = document.getElementById('coach-panel-flash')?.style.display !== 'none';
      if (!coachOpen || !flashOpen) return;
      v3State.flash.timeLeft = Math.max(0, v3State.flash.timeLeft - 1);
      updateFlashRing();
      if (v3State.flash.timeLeft <= 0) {
        submitFlashAnswer('__timeout__');
      }
    }, 1000);

    renderFlashPanel();
  }

  function updateFlashRing() {
    const txt = document.getElementById('flash-timer-text');
    const arc = document.getElementById('flash-timer-arc');
    if (txt) txt.textContent = `${v3State.flash.timeLeft}s`;
    if (arc) {
      const circ = 2 * Math.PI * 22;
      const offset = circ * (1 - v3State.flash.timeLeft / 30);
      arc.setAttribute('stroke-dashoffset', offset.toFixed(1));
      arc.setAttribute('stroke', v3State.flash.timeLeft <= 8 ? 'var(--danger)' : 'var(--accent)');
    }
  }

  function submitFlashAnswer(tag) {
    if (!v3State.flash.active || v3State.flash.revealed) return;
    stopFlashTimer();
    v3State.flash.revealed = true;
    v3State.flash.chosenTag = tag;
    const correct = tag === v3State.flash.correctTag;
    v3State.flash.sessionAttempted++;
    if (correct) {
      v3State.flash.sessionCorrect++;
      v3State.flash.streak++;
    } else {
      v3State.flash.streak = 0;
    }

    const bridge = B();
    const prev = bridge?.state?.progress?.flashDrillStats || { attempted: 0, correct: 0, bestStreak: 0 };
    const nextStats = {
      attempted: Number(prev.attempted || 0) + 1,
      correct: Number(prev.correct || 0) + (correct ? 1 : 0),
      bestStreak: Math.max(Number(prev.bestStreak || 0), v3State.flash.streak),
    };
    if (bridge?.state?.progress) {
      bridge.state.progress.flashDrillStats = nextStats;
    }
    bridge?.apiPost?.('/api/progress', { saveFlashDrillStats: nextStats }).catch(() => {});
    renderFlashPanel();
  }

  function renderFlashPanel() {
    const panel = document.getElementById('coach-panel-flash');
    if (!panel) return;
    const bridge = B();
    const fl = v3State.flash;
    const stats = bridge?.state?.progress?.flashDrillStats || { attempted: 0, correct: 0, bestStreak: 0 };
    const accPct = stats.attempted ? Math.round((stats.correct / stats.attempted) * 100) : 0;

    const scopes = [
      ['all', 'All 120 Days'],
      ['weak', 'Weak Topics'],
      ['due', 'Due Review'],
      ['phase1', 'Foundations (Days 1 to 50)'],
      ['phase2', 'Graphs, DP & Systems (Days 51 to 120)'],
    ];
    const scopeBtns = scopes.map(([id, lbl]) =>
      `<button type="button" data-flash-scope="${id}" class="${fl.scope === id ? 'btn-subtle-accent' : ''}" style="padding:3px 9px; font-size:11.5px;">${esc(lbl)}</button>`
    ).join('');

    const headerCard =
      `<div class="card">` +
      `<div class="card-header">` +
      `<div>` +
      `<h2 class="card-title">30-Second Pattern Recognition Flash Drills</h2>` +
      `<span class="muted">Titles and tags are hidden. Read the constraints and problem essence, then name the optimal pattern before the 30-second clock expires.</span>` +
      `</div>` +
      `<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">` +
      `<span class="stat-pill tabular">Accuracy: ${accPct}% (${stats.correct}/${stats.attempted})</span>` +
      `<span class="stat-pill tabular">Best Streak: ${stats.bestStreak}</span>` +
      `</div>` +
      `</div>` +
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<div style="display:flex; gap:5px; flex-wrap:wrap;">${scopeBtns}</div>` +
      `<button type="button" id="flash-start-btn" class="btn-primary">${fl.active ? 'Draw New Card' : 'Start 30s Flash Drill'}</button>` +
      `</div>` +
      `</div>`;

    let bodyHtml = '';
    if (!fl.active || !fl.currentProb) {
      bodyHtml =
        `<div class="card"><div class="inner-box muted" style="font-size:12.5px; line-height:1.55;">` +
        `Click Start 30s Flash Drill above. You can answer with keyboard keys 1 to 4 and press Enter for the next problem.` +
        `</div></div>`;
    } else {
      const p = fl.currentProb;
      const circ = (2 * Math.PI * 22).toFixed(1);
      const offset = (2 * Math.PI * 22 * (1 - fl.timeLeft / 30)).toFixed(1);
      const isRight = fl.revealed && fl.chosenTag === fl.correctTag;
      const constraintsHtml = (p.constraints || []).slice(0, 4).map((c) => `<li>${rich(c)}</li>`).join('');
      const triggerCue = p.mentalModel?.triggerSignal || 'Spot the constraint bottleneck and recurring state transition.';

      const choicesHtml = fl.choices.map((tag, idx) => {
        let cls = 'flash-choice-btn';
        if (fl.revealed) {
          if (tag === fl.correctTag) cls += ' is-correct';
          else if (tag === fl.chosenTag) cls += ' is-wrong';
        }
        return (
          `<button type="button" class="${cls}" data-flash-choice="${esc(tag)}"${fl.revealed ? ' disabled' : ''}>` +
          `<span class="flash-key-badge">${idx + 1}</span>` +
          `<span>${esc(tag)}</span>` +
          `</button>`
        );
      }).join('');

      const revealHtml = fl.revealed
        ? `<div class="inner-box" style="border-left:3px solid ${isRight ? 'var(--success)' : 'var(--danger)'}; display:flex; flex-direction:column; gap:8px;">` +
          `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
          `<span style="font-weight:650; font-size:13px; color:${isRight ? 'var(--success)' : 'var(--danger)'};">` +
          `${isRight ? 'Correct Pattern Recognised' : (fl.chosenTag === '__timeout__' ? 'Time Expired' : 'Missed Pattern')}: Day ${p.day} (${esc(p.leetcodeId)}: ${esc(p.title)})` +
          `</span>` +
          `<div style="display:flex; gap:6px;">` +
          `<button type="button" id="flash-open-prob-btn" style="padding:3px 9px; font-size:11.5px;">Open in Workbench</button>` +
          `<button type="button" id="flash-next-btn" class="btn-primary" style="padding:3px 10px; font-size:11.5px;">Next Card →</button>` +
          `</div>` +
          `</div>` +
          `<div class="vs-contrast-grid">` +
          `<div class="vs-contrast-box trap"><span class="vs-contrast-tag">Instinctive Trap:</span>${rich(p.mentalModel?.instinctiveTrap || 'Brute-force rescanning.')}</div>` +
          `<div class="vs-contrast-box pivot"><span class="vs-contrast-tag">Optimal Pivot:</span>${rich(p.mentalModel?.optimalPivot || '')}</div>` +
          `</div>` +
          `</div>`
        : '';

      bodyHtml =
        `<div class="card">` +
        `<div class="flash-shell">` +
        `<div style="display:flex; flex-direction:column; gap:10px;">` +
        `<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">` +
        `<span class="diff-badge ${p.difficulty.includes('Easy') ? 'diff-Easy' : p.difficulty.includes('Medium') ? 'diff-Medium' : 'diff-Hard'}">${esc(p.difficulty)}</span>` +
        `<span class="stat-pill">Title &amp; Tags Hidden</span>` +
        `<span class="stat-pill tabular">Session Streak: ${fl.streak}</span>` +
        `</div>` +
        `<div class="inner-box" style="font-size:13px; line-height:1.55;">${rich(sanitiseFlashStatement(p))}</div>` +
        (constraintsHtml ? `<div class="inner-box"><div style="font-size:11.5px; font-weight:650; margin-bottom:4px;">Constraints</div><ul style="margin:0; padding-left:18px; font-size:12px; color:var(--fg-secondary);">${constraintsHtml}</ul></div>` : '') +
        `<div class="inner-box" style="font-size:12px; color:var(--fg-secondary);"><span style="font-weight:650; color:var(--fg);">Trigger Cue: </span>${rich(triggerCue)}</div>` +
        `</div>` +
        `<div style="display:flex; flex-direction:column; align-items:center; gap:10px; padding:12px; border:1px solid var(--border-col); border-radius:var(--radius-sm); background:var(--surface-2);">` +
        `<svg width="62" height="62" viewBox="0 0 54 54" aria-label="30 second countdown timer">` +
        `<circle cx="27" cy="27" r="22" fill="none" stroke="var(--border-col)" stroke-width="4"></circle>` +
        `<circle id="flash-timer-arc" cx="27" cy="27" r="22" fill="none" stroke="${fl.timeLeft <= 8 ? 'var(--danger)' : 'var(--accent)'}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" transform="rotate(-90 27 27)"></circle>` +
        `<text id="flash-timer-text" x="27" y="31" text-anchor="middle" font-size="13" font-weight="700" fill="var(--fg)" font-family="var(--font-mono)">${fl.timeLeft}s</text>` +
        `</svg>` +
        `<div style="font-size:12px; font-weight:650; text-align:center;">Which primary pattern solves this optimally?</div>` +
        `<div class="flash-choice-grid" style="width:100%;">${choicesHtml}</div>` +
        `</div>` +
        `</div>` +
        revealHtml +
        `</div>`;
    }

    panel.innerHTML = headerCard + bodyHtml;

    panel.querySelectorAll('[data-flash-scope]').forEach((b) => {
      b.addEventListener('click', () => {
        v3State.flash.scope = b.getAttribute('data-flash-scope');
        if (v3State.flash.active) startNextFlashCard();
        else renderFlashPanel();
      });
    });
    document.getElementById('flash-start-btn')?.addEventListener('click', startNextFlashCard);
    panel.querySelectorAll('[data-flash-choice]').forEach((b) => {
      b.addEventListener('click', () => submitFlashAnswer(b.getAttribute('data-flash-choice')));
    });
    document.getElementById('flash-next-btn')?.addEventListener('click', startNextFlashCard);
    document.getElementById('flash-open-prob-btn')?.addEventListener('click', () => {
      const p = v3State.flash.currentProb;
      if (!p) return;
      stopFlashTimer();
      bridge.switchCourse('schedule-120', { day: p.day });
      bridge.switchTab('workbench');
    });
  }

  function mountFlashDrillMode() {
    const modeBar = document.getElementById('coach-mode-bar');
    const examPanel = document.getElementById('coach-panel-exam');
    if (!modeBar || !examPanel || document.getElementById('coach-mode-flash-btn')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'coach-mode-flash-btn';
    btn.className = 'coach-mode-btn';
    btn.setAttribute('data-coach-mode', 'flash');
    btn.textContent = 'Pattern Flash (30s)';
    btn.addEventListener('click', () => window.StudioV2?.switchCoachMode?.('flash'));
    modeBar.appendChild(btn);

    const flashPanel = document.createElement('div');
    flashPanel.id = 'coach-panel-flash';
    flashPanel.style.cssText = 'display:none; flex-direction:column; gap:12px;';
    examPanel.insertAdjacentElement('afterend', flashPanel);

    // Keyboard shortcuts 1-4 and Enter when Flash Drill panel is visible
    document.addEventListener('keydown', (e) => {
      const coachOpen = document.getElementById('pane-coach')?.classList.contains('active');
      const flashOpen = flashPanel.style.display !== 'none';
      if (!coachOpen || !flashOpen || !v3State.flash.active) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (!v3State.flash.revealed && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (v3State.flash.choices[idx]) {
          e.preventDefault();
          submitFlashAnswer(v3State.flash.choices[idx]);
        }
      } else if (v3State.flash.revealed && e.key === 'Enter') {
        e.preventDefault();
        startNextFlashCard();
      }
    });
  }

  function onCoachModeChanged(mode) {
    const flashPanel = document.getElementById('coach-panel-flash');
    if (flashPanel) {
      flashPanel.style.display = mode === 'flash' ? 'flex' : 'none';
    }
    if (mode === 'flash') {
      renderFlashPanel();
    } else {
      stopFlashTimer();
    }
  }

  /* ==========================================================================
     5. THINK-ALOUD INTERVIEW MODE (WEB SPEECH API + LIVE 4-PILLAR CHECKLIST)
     ========================================================================== */
  function evalLivePillars(text) {
    const low = String(text || '').toLowerCase();
    return {
      constraints: /(empty|null|none|duplicate|negative|bound|constraint|size|length|sorted|assume|clarify)/.test(low),
      bigO: /(\bo\s*\([^)]{1,18}\)|time complexity|space complexity|linear|constant|logarithmic|quadratic|big o)/.test(low),
      tradeoff: /(brute|naive|instead|trade|optimis|optimiz|invariant|hash|map|heap|stack|queue|pointer|window|dp|binary search|bfs|dfs|trie)/.test(low),
      dryrun: /(example|trace|walk through|dry run|step|edge case|base case|index|return)/.test(low),
    };
  }

  function stopThinkAloudMic() {
    if (v3State.thinkAloud.recognition) {
      try { v3State.thinkAloud.recognition.stop(); } catch (_) {}
      v3State.thinkAloud.recognition = null;
    }
    v3State.thinkAloud.recording = false;
    v3State.thinkAloud.interimText = '';
  }

  function toggleThinkAloudMic(stageLabel) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (v3State.thinkAloud.recording) {
      stopThinkAloudMic();
      updateThinkAloudUi(stageLabel);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    v3State.thinkAloud.recognition = rec;
    v3State.thinkAloud.recording = true;

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const seg = ev.results[i][0]?.transcript || '';
        if (ev.results[i].isFinal) {
          const clean = seg.trim();
          if (clean) {
            const prefix = `[${stageLabel}] `;
            v3State.thinkAloud.transcript = (v3State.thinkAloud.transcript ? v3State.thinkAloud.transcript + '\n' : '') + prefix + clean;
          }
        } else {
          interim += seg;
        }
      }
      v3State.thinkAloud.interimText = interim;
      const ta = document.getElementById('mock-think-aloud-input');
      if (ta) ta.value = v3State.thinkAloud.transcript;
      updateThinkAloudUi(stageLabel);
    };
    rec.onerror = () => {
      stopThinkAloudMic();
      updateThinkAloudUi(stageLabel);
    };
    rec.onend = () => {
      v3State.thinkAloud.recording = false;
      v3State.thinkAloud.interimText = '';
      updateThinkAloudUi(stageLabel);
    };
    try {
      rec.start();
    } catch (_) {
      stopThinkAloudMic();
    }
    updateThinkAloudUi(stageLabel);
  }

  function updateThinkAloudUi(stageLabel) {
    const flags = evalLivePillars(v3State.thinkAloud.transcript);
    const map = [
      ['ta-pill-constraints', flags.constraints],
      ['ta-pill-bigo', flags.bigO],
      ['ta-pill-tradeoff', flags.tradeoff],
      ['ta-pill-dryrun', flags.dryrun],
    ];
    for (const [id, ok] of map) {
      document.getElementById(id)?.classList.toggle('met', Boolean(ok));
    }
    const dot = document.getElementById('ta-mic-dot');
    const lbl = document.getElementById('ta-mic-label');
    if (dot) dot.classList.toggle('live', v3State.thinkAloud.recording);
    if (lbl) lbl.textContent = v3State.thinkAloud.recording ? `Listening (${stageLabel})... Stop` : 'Start Think-Aloud Mic';
    const interimEl = document.getElementById('ta-interim-caption');
    if (interimEl) interimEl.textContent = v3State.thinkAloud.interimText ? `Hearing: "${v3State.thinkAloud.interimText}"` : '';
  }

  async function gradeThinkAloud(prob) {
    if (!prob || v3State.thinkAloud.grading) return;
    v3State.thinkAloud.grading = true;
    const btn = document.getElementById('ta-grade-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Scoring...';
    }
    try {
      const bridge = B();
      const idPayload = prob.isCurated ? { problemId: prob.id } : { day: prob.day };
      const res = await bridge.apiPost('/api/grade-think-aloud', {
        ...idPayload,
        transcript: v3State.thinkAloud.transcript,
      });
      if (res && res.ok) {
        v3State.thinkAloud.grade = res;
        renderThinkAloudGradeCard();
      }
    } catch (_) {
      // Surface failure non-intrusively without breaking UI state or triggering infinite retries
    } finally {
      v3State.thinkAloud.grading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Score Narration';
      }
    }
  }

  function renderThinkAloudGradeCard() {
    const out = document.getElementById('ta-grade-output');
    const g = v3State.thinkAloud.grade;
    if (!out || !g) return;
    const score = Number(g.communicationScore ?? 0);
    const pills = (g.pillars || []).map((pl) =>
      `<span class="pillar-pill${pl.met ? ' met' : ''} tabular">${esc(pl.name)}: ${Number(pl.score)}/${Number(pl.max)}</span>`
    ).join('');
    const tips = (g.missingPrompts || []).length
      ? `<ul style="margin:4px 0 0; padding-left:18px; font-size:11.5px; color:var(--fg-secondary);">${g.missingPrompts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      : '';
    out.style.display = 'flex';
    out.innerHTML =
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<span style="font-weight:650; font-size:12px;">Think-Aloud Communication Debrief</span>` +
      `<span class="stat-pill tabular" style="color:${score >= 75 ? 'var(--success)' : 'var(--warn)'};">Communication: ${score} / 100</span>` +
      `</div>` +
      `<div style="font-size:12px; color:var(--fg-secondary);">${esc(g.summary || '')}</div>` +
      `<div style="display:flex; gap:5px; flex-wrap:wrap;">${pills}</div>` +
      tips;
  }

  function onExamRendered(examState, panelEl) {
    if (!examState || !panelEl) return;
    if (!examState.mockActive || examState.subMode !== 'mock' || !examState.mockProblem) {
      stopThinkAloudMic();
      return;
    }
    const prob = examState.mockProblem;
    const pid = prob.isCurated ? String(prob.id) : `day-${prob.day}`;
    if (v3State.thinkAloud.problemId !== pid) {
      stopThinkAloudMic();
      v3State.thinkAloud.problemId = pid;
      v3State.thinkAloud.transcript = '';
      v3State.thinkAloud.grade = null;
      v3State.thinkAloud.autoGraded = false;
    }

    const stageLabels = { 1: 'Clarify', 2: 'Plan & Big-O', 3: 'Code', 4: 'Edge Cases' };
    const curStage = stageLabels[examState.mockStage] || 'Interview';
    const hasSpeech = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    const flags = evalLivePillars(v3State.thinkAloud.transcript);

    const cards = panelEl.querySelectorAll('.card');
    const mockCard = cards[cards.length - 1];
    if (!mockCard || mockCard.querySelector('#exam-think-aloud-bar')) return;

    const bar = document.createElement('div');
    bar.id = 'exam-think-aloud-bar';
    bar.className = 'think-aloud-box';
    bar.innerHTML =
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">` +
      `<span style="font-size:12px; font-weight:650; color:var(--fg);">Think-Aloud Interview Narration</span>` +
      `<span class="stat-pill">Stage: ${esc(curStage)}</span>` +
      `</div>` +
      `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">` +
      (hasSpeech
        ? `<button type="button" id="ta-mic-btn" class="btn-subtle-accent" style="padding:3px 9px; font-size:11.5px;"><span id="ta-mic-dot" class="think-aloud-mic-dot${v3State.thinkAloud.recording ? ' live' : ''}"></span><span id="ta-mic-label">${v3State.thinkAloud.recording ? `Listening (${esc(curStage)})... Stop` : 'Start Think-Aloud Mic'}</span></button>`
        : `<span class="muted" style="font-size:11px;">Voice capture unsupported in this browser; type your narration below</span>`) +
      `<button type="button" id="ta-grade-btn" style="padding:3px 9px; font-size:11.5px;">Score Narration</button>` +
      `</div>` +
      `</div>` +
      `<div style="display:flex; gap:5px; flex-wrap:wrap;">` +
      `<span id="ta-pill-constraints" class="pillar-pill${flags.constraints ? ' met' : ''}">Constraints</span>` +
      `<span id="ta-pill-bigo" class="pillar-pill${flags.bigO ? ' met' : ''}">Big-O</span>` +
      `<span id="ta-pill-tradeoff" class="pillar-pill${flags.tradeoff ? ' met' : ''}">Trade-off</span>` +
      `<span id="ta-pill-dryrun" class="pillar-pill${flags.dryrun ? ' met' : ''}">Dry-Run</span>` +
      `</div>` +
      `<textarea id="mock-think-aloud-input" class="exam-textarea" style="min-height:66px; font-family:var(--font-sans); font-size:12px;" placeholder="Speak aloud with the mic or jot your verbal cues (constraints, brute-vs-optimal trade-off, Big-O, example trace)...">${esc(v3State.thinkAloud.transcript)}</textarea>` +
      `<div id="ta-interim-caption" class="muted" style="font-size:11px;"></div>` +
      `<div id="ta-grade-output" class="inner-box" style="display:none; flex-direction:column; gap:6px;"></div>`;
    mockCard.appendChild(bar);

    document.getElementById('ta-mic-btn')?.addEventListener('click', () => toggleThinkAloudMic(curStage));
    document.getElementById('ta-grade-btn')?.addEventListener('click', () => gradeThinkAloud(prob));
    document.getElementById('mock-think-aloud-input')?.addEventListener('input', (e) => {
      v3State.thinkAloud.transcript = e.target.value;
      updateThinkAloudUi(curStage);
    });
    if (v3State.thinkAloud.grade) {
      renderThinkAloudGradeCard();
    } else if (examState.mockFinalGrade && v3State.thinkAloud.transcript.trim() && !v3State.thinkAloud.autoGraded) {
      v3State.thinkAloud.autoGraded = true;
      gradeThinkAloud(prob);
    }
  }

  /* ==========================================================================
     6. CROSS-DEVICE PRIVATE GITHUB GIST SYNC
     ========================================================================== */
  async function refreshGistStatus() {
    try {
      const res = await B()?.apiGet?.('/api/gist-sync/status');
      if (res && res.ok) {
        v3State.gist.configured = Boolean(res.configured);
        v3State.gist.gistId = String(res.gistId || '');
        v3State.gist.masked = String(res.masked || '');
        v3State.gist.lastSyncedAt = String(res.lastSyncedAt || '');
        updateGistToolbarDot();
      }
    } catch (_) {}
  }

  function updateGistToolbarDot() {
    const dot = document.getElementById('gist-sync-dot');
    if (dot) dot.classList.toggle('connected', v3State.gist.configured);
  }

  function renderGistModalContent() {
    const body = document.getElementById('gist-sync-modal-body');
    if (!body) return;
    const g = v3State.gist;
    const statusText = g.configured
      ? `Connected (${g.masked || 'token saved'})${g.lastSyncedAt ? ' | Last synced ' + g.lastSyncedAt : ''}`
      : 'Not connected yet';

    body.innerHTML =
      `<div class="inner-box" style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<span style="font-size:12px; font-weight:600; color:${g.configured ? 'var(--success)' : 'var(--fg-secondary)'};">${esc(statusText)}</span>` +
      (g.gistId
        ? `<a href="https://gist.github.com/${encodeURIComponent(g.gistId)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:11.5px;">Open Private Gist ↗</a>`
        : '') +
      `</div>` +
      `<div style="font-size:12px; color:var(--fg-secondary); line-height:1.5;">` +
      `Keep solved problems, accepted submissions, notes, whiteboards, and flash drill streaks synchronised across desktop, Chromebook, and mobile using your own private GitHub Gist. ` +
      `<a href="https://github.com/settings/tokens/new?scopes=gist&description=AlgoStudioSync" target="_blank" rel="noopener noreferrer" class="ext-link">Create a gist-only token ↗</a>` +
      `</div>` +
      `<div style="display:flex; flex-direction:column; gap:8px;">` +
      `<label style="font-size:11.5px; font-weight:600;">GitHub Personal Access Token (gist scope only)` +
      `<input type="password" id="gist-token-input" class="compact-text-input" style="width:100%; margin-top:4px;" placeholder="${g.configured ? 'Saved locally (leave blank to reuse existing token)' : 'ghp_... or github_pat_...'}" autocomplete="off">` +
      `</label>` +
      `<label style="font-size:11.5px; font-weight:600;">Private Gist ID` +
      `<div style="display:flex; gap:6px; margin-top:4px;">` +
      `<input type="text" id="gist-id-input" class="compact-mono-input" style="flex:1;" value="${esc(g.gistId)}" placeholder="Leave blank on first device to create a new private Gist">` +
      (g.gistId ? `<button type="button" id="gist-copy-id-btn" style="padding:4px 9px; font-size:11.5px;">Copy ID</button>` : '') +
      `</div>` +
      `</label>` +
      `</div>` +
      (g.message
        ? `<div class="inner-box" style="border-left:3px solid ${g.isError ? 'var(--danger)' : 'var(--success)'}; font-size:12px; color:${g.isError ? 'var(--danger)' : 'var(--fg)'};">${esc(g.message)}</div>`
        : '') +
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
      `<div style="display:flex; gap:6px; flex-wrap:wrap;">` +
      `<button type="button" id="gist-push-btn" class="btn-primary"${g.busy ? ' disabled' : ''}>${g.busy ? 'Syncing...' : 'Push & Merge'}</button>` +
      `<button type="button" id="gist-pull-btn" class="btn-subtle-accent"${g.busy ? ' disabled' : ''}>Pull & Merge</button>` +
      `</div>` +
      (g.configured ? `<button type="button" id="gist-disconnect-btn" style="color:var(--danger);"${g.busy ? ' disabled' : ''}>Disconnect</button>` : '') +
      `</div>`;

    document.getElementById('gist-push-btn')?.addEventListener('click', () => runGistAction('push'));
    document.getElementById('gist-pull-btn')?.addEventListener('click', () => runGistAction('pull'));
    document.getElementById('gist-disconnect-btn')?.addEventListener('click', () => runGistAction('disconnect'));
    document.getElementById('gist-copy-id-btn')?.addEventListener('click', () => {
      const idVal = document.getElementById('gist-id-input')?.value || v3State.gist.gistId;
      if (!idVal) return;
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(idVal).catch(() => B()?.copyTextFallback?.(idVal));
      else B()?.copyTextFallback?.(idVal);
      const b = document.getElementById('gist-copy-id-btn');
      if (b) { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy ID'; }, 1400); }
    });
  }

  async function runGistAction(action) {
    if (v3State.gist.busy) return;
    const token = document.getElementById('gist-token-input')?.value?.trim() || '';
    const gistId = document.getElementById('gist-id-input')?.value?.trim() || '';
    v3State.gist.busy = true;
    v3State.gist.message = '';
    v3State.gist.isError = false;
    renderGistModalContent();

    try {
      const bridge = B();
      const res = await bridge.apiPost('/api/gist-sync', { action, token, gistId });
      if (!res || !res.ok) {
        v3State.gist.isError = true;
        v3State.gist.message = res?.error || 'GitHub Gist sync failed.';
      } else {
        v3State.gist.configured = Boolean(res.configured);
        v3State.gist.gistId = String(res.gistId || '');
        v3State.gist.masked = String(res.masked || '');
        v3State.gist.lastSyncedAt = String(res.lastSyncedAt || '');
        v3State.gist.isError = false;
        v3State.gist.message = res.summary || (action === 'disconnect' ? 'Disconnected GitHub Gist sync.' : 'Progress synchronised.');
        if (res.progress) {
          bridge.state.progress = res.progress;
          if (res.tags) bridge.state.tags = res.tags;
          if (res.spacedRepetition) bridge.state.spacedRepetition = res.spacedRepetition;
          bridge.renderHeaderStats();
          bridge.populateSelectors();
          bridge.renderRoadmapAndTags();
          bridge.updateSolvedIndicatorsForActiveDay();
          window.StudioV2?.onProgressUpdated?.();
          loadWhiteboardForProblem(bridge.currentProblem());
        }
        updateGistToolbarDot();
      }
    } catch (err) {
      v3State.gist.isError = true;
      v3State.gist.message = err?.message || String(err);
    } finally {
      v3State.gist.busy = false;
      renderGistModalContent();
    }
  }

  function openGistSyncModal() {
    const modal = document.getElementById('gist-sync-modal');
    if (!modal) return;
    modal.classList.add('open');
    renderGistModalContent();
    refreshGistStatus().then(renderGistModalContent);
  }

  function closeGistSyncModal() {
    document.getElementById('gist-sync-modal')?.classList.remove('open');
  }

  function mountGistSync() {
    const shortcutsBtn = document.getElementById('shortcuts-palette-btn');
    if (shortcutsBtn && shortcutsBtn.parentNode && !document.getElementById('gist-sync-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'icon-btn';
      btn.id = 'gist-sync-btn';
      btn.title = 'Synchronise progress across devices via your own private GitHub Gist';
      btn.innerHTML = `<span id="gist-sync-dot" class="gist-sync-dot"></span>Sync`;
      btn.addEventListener('click', openGistSyncModal);
      shortcutsBtn.parentNode.insertBefore(btn, shortcutsBtn);
    }

    if (!document.getElementById('gist-sync-modal')) {
      const backdrop = document.createElement('div');
      backdrop.id = 'gist-sync-modal';
      backdrop.className = 'gist-sync-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'gist-sync-modal-title');
      backdrop.innerHTML =
        `<div class="gist-sync-dialog">` +
        `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">` +
        `<h2 id="gist-sync-modal-title" style="margin:0; font-size:15px; font-weight:650;">Cross-Device Private GitHub Gist Sync</h2>` +
        `<button type="button" id="gist-sync-close-btn" style="padding:3px 9px; font-size:11.5px;">Close</button>` +
        `</div>` +
        `<div id="gist-sync-modal-body" style="display:flex; flex-direction:column; gap:10px;"></div>` +
        `</div>`;
      document.body.appendChild(backdrop);

      document.getElementById('gist-sync-close-btn')?.addEventListener('click', closeGistSyncModal);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeGistSyncModal();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('open')) {
          closeGistSyncModal();
        }
      });
    }
  }

  /* ==========================================================================
     6. PROBLEM STATEMENT & EXAMPLE SVG DIAGRAM ENGINE
     Offline-first, theme-aware vector diagrams for LeetCode examples (LC 11
     Container With Most Water, LC 42 Trapping Rain Water, LC 84 Histogram,
     2D grids & transforms, Binary Trees, Linked Lists, Graphs, Intervals,
     Stock Charts, Triangle, N-Queens, and MST Coordinates).
     ========================================================================== */
  function extractProblemLcNum(p) {
    if (!p) return null;
    if (Number.isInteger(p.lcNum)) return p.lcNum;
    const m = String(p.leetcodeId || p.id || '').match(/(\d+)/);
    return m ? Number(m[1]) : null;
  }

  function safeParseLiteral(raw) {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      try {
        const normalized = trimmed
          .replace(/\bNone\b/g, 'null')
          .replace(/\bTrue\b/g, 'true')
          .replace(/\bFalse\b/g, 'false')
          .replace(/'([^'\\]*(\\.[^'\\]*)*)'/g, '"$1"');
        return JSON.parse(normalized);
      } catch (_2) {
        return undefined;
      }
    }
  }

  function parseNamedAssignments(inputStr) {
    const out = Object.create(null);
    const s = String(inputStr || '');
    let i = 0;
    const n = s.length;
    while (i < n) {
      while (i < n && (s[i] === ' ' || s[i] === '\n' || s[i] === '\r' || s[i] === '\t' || s[i] === ',')) i++;
      const startKey = i;
      while (i < n && /[A-Za-z0-9_]/.test(s[i])) i++;
      const key = s.slice(startKey, i);
      while (i < n && /\s/.test(s[i])) i++;
      if (!key || s[i] !== '=') {
        while (i < n && s[i] !== ',') i++;
        continue;
      }
      i++; // skip '='
      while (i < n && /\s/.test(s[i])) i++;
      const valStart = i;
      let depth = 0;
      let inStr = false;
      let strCh = '';
      while (i < n) {
        const ch = s[i];
        if (inStr) {
          if (ch === '\\') { i += 2; continue; }
          if (ch === strCh) inStr = false;
        } else {
          if (ch === '"' || ch === "'") { inStr = true; strCh = ch; }
          else if (ch === '[' || ch === '{' || ch === '(') depth++;
          else if (ch === ']' || ch === '}' || ch === ')') depth = Math.max(0, depth - 1);
          else if (ch === ',' && depth === 0) break;
        }
        i++;
      }
      const valStr = s.slice(valStart, i).trim();
      const parsed = safeParseLiteral(valStr);
      if (parsed !== undefined && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
        out[key] = parsed;
      }
    }
    return out;
  }

  function isNumArray(v) {
    return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  }

  function isMatrix2DVal(v) {
    return (
      Array.isArray(v) &&
      v.length >= 2 &&
      v.length <= 9 &&
      Array.isArray(v[0]) &&
      v[0].length >= 2 &&
      v[0].length <= 9 &&
      v.every((r) => Array.isArray(r) && r.length === v[0].length)
    );
  }

  function renderContainerWaterSvg(heights) {
    if (!isNumArray(heights) || heights.length < 2 || heights.length > 24) return '';
    const n = heights.length;
    const maxH = Math.max(1, ...heights);
    let bestL = 0;
    let bestR = n - 1;
    let bestArea = 0;
    let l = 0;
    let r = n - 1;
    while (l < r) {
      const h = Math.min(heights[l], heights[r]);
      const area = h * (r - l);
      if (area > bestArea) {
        bestArea = area;
        bestL = l;
        bestR = r;
      }
      if (heights[l] < heights[r]) l++;
      else r--;
    }
    const waterH = Math.min(heights[bestL], heights[bestR]);
    const W = 388;
    const H = 194;
    const padL = 34;
    const padR = 20;
    const padT = 22;
    const padB = 30;
    const innerPadL = 16;
    const plotW = W - padL - innerPadL - padR;
    const plotH = H - padT - padB;
    const xOf = (idx) => padL + innerPadL + (n === 1 ? plotW / 2 : (idx / (n - 1)) * plotW);
    const yOf = (val) => padT + plotH - (val / maxH) * plotH;
    const baseY = yOf(0);

    const stepTick = maxH <= 8 ? 1 : maxH <= 16 ? 2 : Math.ceil(maxH / 5);
    let gridSvg = '';
    for (let v = 0; v <= maxH; v += stepTick) {
      const y = yOf(v);
      gridSvg +=
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-width="1" opacity="0.65"></line>` +
        `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--fg-muted)" font-family="var(--font-mono)">${v}</text>`;
    }

    const wx1 = xOf(bestL);
    const wx2 = xOf(bestR);
    const wyTop = yOf(waterH);
    const waterRect =
      `<rect x="${wx1.toFixed(1)}" y="${wyTop.toFixed(1)}" width="${Math.max(0, wx2 - wx1).toFixed(1)}" height="${Math.max(0, baseY - wyTop).toFixed(1)}" fill="rgba(2, 132, 199, 0.24)" rx="2"></rect>` +
      `<line x1="${wx1.toFixed(1)}" y1="${wyTop.toFixed(1)}" x2="${wx2.toFixed(1)}" y2="${wyTop.toFixed(1)}" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="4 3"></line>`;

    let barsSvg = '';
    for (let i = 0; i < n; i++) {
      const x = xOf(i);
      const y = yOf(heights[i]);
      const isWall = i === bestL || i === bestR;
      const stroke = isWall ? 'var(--danger, #dc2626)' : 'var(--fg)';
      const sw = isWall ? '4.5' : '3';
      const op = isWall ? '1' : '0.72';
      barsSvg +=
        `<line x1="${x.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" opacity="${op}"></line>` +
        `<text x="${x.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isWall ? '700' : '500'}" fill="${isWall ? 'var(--danger, #dc2626)' : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${heights[i]}</text>` +
        `<text x="${x.toFixed(1)}" y="${(baseY + 14).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isWall ? '700' : '400'}" fill="${isWall ? 'var(--danger, #dc2626)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${i}</text>`;
    }

    const badgeW = 132;
    const rawMidX = (wx1 + wx2) / 2;
    const badgeX = Math.max(padL + 4, Math.min(W - padR - badgeW - 4, rawMidX - badgeW / 2));
    const badgeCenterX = badgeX + badgeW / 2;
    const midY = Math.min(baseY - 12, Math.max(padT + 14, (wyTop + baseY) / 2 + 4));
    const areaBadge =
      `<rect x="${badgeX.toFixed(1)}" y="${(midY - 13).toFixed(1)}" width="${badgeW}" height="20" rx="5" fill="var(--surface)" fill-opacity="0.92" stroke="var(--accent)" stroke-width="1"></rect>` +
      `<text x="${badgeCenterX.toFixed(1)}" y="${midY.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="650" fill="var(--accent)" font-family="var(--font-mono)">${bestR - bestL} x ${waterH} = ${bestArea}</text>`;

    return (
      `<div class="prob-example-diagram" data-diagram-kind="container-water">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Container With Most Water diagram showing vertical walls and maximum water area ${bestArea}">` +
      gridSvg +
      waterRect +
      `<line x1="${padL}" y1="${padT - 4}" x2="${padL}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.3"></line>` +
      `<line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR + 4}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.3"></line>` +
      barsSvg +
      areaBadge +
      `</svg>` +
      `<div class="prob-diagram-caption">Optimal walls at index ${bestL} (height ${heights[bestL]}) and index ${bestR} (height ${heights[bestR]}), max area = ${bestArea}</div>` +
      `</div>`
    );
  }

  function renderTrappingRainSvg(heights) {
    if (!isNumArray(heights) || heights.length < 3 || heights.length > 24) return '';
    const n = heights.length;
    const maxH = Math.max(1, ...heights);
    const leftMax = new Array(n).fill(0);
    const rightMax = new Array(n).fill(0);
    leftMax[0] = heights[0];
    for (let i = 1; i < n; i++) leftMax[i] = Math.max(leftMax[i - 1], heights[i]);
    rightMax[n - 1] = heights[n - 1];
    for (let i = n - 2; i >= 0; i--) rightMax[i] = Math.max(rightMax[i + 1], heights[i]);
    const water = heights.map((h, i) => Math.max(0, Math.min(leftMax[i], rightMax[i]) - h));
    const totalWater = water.reduce((a, b) => a + b, 0);

    const cell = Math.min(26, Math.floor(320 / n));
    const padL = 32;
    const padT = 16;
    const padB = 26;
    const W = padL + n * cell + 16;
    const H = padT + maxH * cell + padB;
    const baseY = padT + maxH * cell;

    let cellsSvg = '';
    for (let r = 0; r <= maxH; r++) {
      const y = baseY - r * cell;
      cellsSvg +=
        `<line x1="${padL}" y1="${y}" x2="${padL + n * cell}" y2="${y}" stroke="var(--border-col)" stroke-width="0.8" opacity="0.55"></line>` +
        `<text x="${padL - 7}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${r}</text>`;
    }
    for (let i = 0; i < n; i++) {
      const x = padL + i * cell;
      const barH = heights[i] * cell;
      if (barH > 0) {
        cellsSvg += `<rect x="${x + 1}" y="${baseY - barH}" width="${cell - 2}" height="${barH}" fill="var(--fg)" opacity="0.78" rx="1.5"></rect>`;
      }
      if (water[i] > 0) {
        const wH = water[i] * cell;
        cellsSvg += `<rect x="${x + 1}" y="${baseY - barH - wH}" width="${cell - 2}" height="${wH}" fill="rgba(2, 132, 199, 0.36)" stroke="var(--accent)" stroke-width="1" rx="1.5"></rect>`;
      }
      cellsSvg += `<text x="${x + cell / 2}" y="${baseY + 14}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${i}</text>`;
    }

    return (
      `<div class="prob-example-diagram" data-diagram-kind="trapping-rain">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 400)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trapping Rain Water elevation map trapping ${totalWater} units">` +
      cellsSvg +
      `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${baseY}" x2="${padL + n * cell}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `</svg>` +
      `<div class="prob-diagram-caption">Dark bars = elevation height, blue blocks = ${totalWater} units of trapped rain water</div>` +
      `</div>`
    );
  }

  function renderHistogramSvg(heights) {
    if (!isNumArray(heights) || heights.length < 2 || heights.length > 20) return '';
    const n = heights.length;
    const maxH = Math.max(1, ...heights);
    let bestArea = 0;
    let bestL = 0;
    let bestR = 0;
    let bestH = 0;
    for (let i = 0; i < n; i++) {
      let minH = heights[i];
      for (let j = i; j < n; j++) {
        minH = Math.min(minH, heights[j]);
        const area = minH * (j - i + 1);
        if (area > bestArea) {
          bestArea = area;
          bestL = i;
          bestR = j;
          bestH = minH;
        }
      }
    }
    const barW = Math.min(40, Math.floor(300 / n));
    const padL = 34;
    const padT = 20;
    const padB = 26;
    const plotH = 120;
    const W = padL + n * barW + 18;
    const H = padT + plotH + padB;
    const baseY = padT + plotH;
    const hPx = (v) => (v / maxH) * plotH;

    let svg = '';
    for (let i = 0; i < n; i++) {
      const x = padL + i * barW;
      const bh = hPx(heights[i]);
      svg +=
        `<rect x="${x + 2}" y="${(baseY - bh).toFixed(1)}" width="${barW - 4}" height="${bh.toFixed(1)}" fill="var(--surface-2)" stroke="var(--border-col)" stroke-width="1.2" rx="2"></rect>` +
        `<text x="${(x + barW / 2).toFixed(1)}" y="${(baseY - bh - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--fg-secondary)" font-family="var(--font-mono)">${heights[i]}</text>` +
        `<text x="${(x + barW / 2).toFixed(1)}" y="${baseY + 14}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${i}</text>`;
    }
    const rx = padL + bestL * barW + 2;
    const rw = (bestR - bestL + 1) * barW - 4;
    const rh = hPx(bestH);
    const ry = baseY - rh;
    svg +=
      `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" fill="rgba(2, 132, 199, 0.26)" stroke="var(--accent)" stroke-width="2" rx="2"></rect>` +
      `<text x="${(rx + rw / 2).toFixed(1)}" y="${(ry + rh / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${bestArea}</text>` +
      `<line x1="${padL}" y1="${baseY}" x2="${padL + n * barW}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;

    return (
      `<div class="prob-example-diagram" data-diagram-kind="histogram">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 400)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Largest rectangle in histogram with max area ${bestArea}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Largest rectangle spans indices ${bestL}..${bestR} (width ${bestR - bestL + 1} x height ${bestH} = ${bestArea})</div>` +
      `</div>`
    );
  }

  function renderMatrixSvgCore(grid, opts = {}) {
    const R = grid.length;
    const C = grid[0].length;
    const cell = opts.cellSize || (Math.max(R, C) >= 7 ? 24 : Math.max(R, C) >= 5 ? 30 : 36);
    const padX = opts.padX || 12;
    const padY = opts.padY || 12;
    const W = padX * 2 + C * cell;
    const H = padY * 2 + R * cell;
    let body = '';

    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const x = padX + c * cell;
        const y = padY + r * cell;
        const val = grid[r][c];
        const sVal = String(val);
        let fill = 'var(--surface-2)';
        let stroke = 'var(--border-col)';
        let txtCol = 'var(--fg)';
        let fw = '500';

        if (opts.mode === 'islands') {
          if (sVal === '1') {
            fill = 'rgba(21, 128, 61, 0.22)';
            stroke = 'var(--success)';
            txtCol = 'var(--success)';
            fw = '700';
          } else {
            fill = 'rgba(2, 132, 199, 0.08)';
            txtCol = 'var(--fg-muted)';
          }
        } else if (opts.mode === 'oranges') {
          if (sVal === '2') {
            fill = 'rgba(220, 38, 38, 0.22)';
            stroke = 'var(--danger, #dc2626)';
            txtCol = 'var(--danger, #dc2626)';
            fw = '700';
          } else if (sVal === '1') {
            fill = 'rgba(217, 119, 6, 0.22)';
            stroke = 'var(--warn, #d97706)';
            txtCol = 'var(--warn, #b45309)';
            fw = '700';
          } else {
            txtCol = 'var(--fg-muted)';
          }
        } else if (opts.mode === 'obstacle') {
          if (sVal === '1') {
            fill = 'var(--fg)';
            txtCol = 'var(--surface)';
            fw = '700';
          }
        } else if (opts.mode === 'zeroes' && sVal === '0') {
          fill = 'rgba(220, 38, 38, 0.16)';
          stroke = 'var(--danger, #dc2626)';
          txtCol = 'var(--danger, #dc2626)';
          fw = '700';
        } else if (opts.mode === 'queens') {
          fill = (r + c) % 2 === 0 ? 'var(--surface)' : 'var(--surface-2)';
          if (sVal === 'Q') {
            fill = 'rgba(2, 132, 199, 0.20)';
            stroke = 'var(--accent)';
            txtCol = 'var(--accent)';
            fw = '700';
          }
        } else if (opts.mode === 'flood' && opts.accentVal !== undefined && sVal === String(opts.accentVal)) {
          fill = 'rgba(2, 132, 199, 0.20)';
          stroke = 'var(--accent)';
          txtCol = 'var(--accent)';
          fw = '700';
        }

        if (opts.highlightSet && opts.highlightSet.has(`${r},${c}`)) {
          fill = 'rgba(2, 132, 199, 0.22)';
          stroke = 'var(--accent)';
          txtCol = 'var(--accent)';
          fw = '700';
        }

        body +=
          `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${fill}" stroke="${stroke}" stroke-width="1" rx="3"></rect>` +
          `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" font-size="${cell <= 24 ? 10 : 12}" font-weight="${fw}" fill="${txtCol}" font-family="var(--font-mono)">${esc(sVal === '.' && opts.mode === 'queens' ? '' : sVal)}</text>`;
      }
    }

    if (opts.mode === 'sudoku' && R === 9 && C === 9) {
      for (let k = 0; k <= 9; k += 3) {
        const px = padX + k * cell;
        const py = padY + k * cell;
        body +=
          `<line x1="${px}" y1="${padY}" x2="${px}" y2="${padY + 9 * cell}" stroke="var(--fg)" stroke-width="1.8"></line>` +
          `<line x1="${padX}" y1="${py}" x2="${padX + 9 * cell}" y2="${py}" stroke="var(--fg)" stroke-width="1.8"></line>`;
      }
    }

    if (opts.spiralOverlay) {
      const pts = [];
      let top = 0, bottom = R - 1, left = 0, right = C - 1;
      while (top <= bottom && left <= right) {
        for (let c = left; c <= right; c++) pts.push([top, c]);
        top++;
        for (let r = top; r <= bottom; r++) pts.push([r, right]);
        right--;
        if (top <= bottom) {
          for (let c = right; c >= left; c--) pts.push([bottom, c]);
          bottom--;
        }
        if (left <= right) {
          for (let r = bottom; r >= top; r--) pts.push([r, left]);
          left++;
        }
      }
      const d = pts.map(([r, c], idx) => `${idx === 0 ? 'M' : 'L'} ${(padX + c * cell + cell / 2).toFixed(1)} ${(padY + r * cell + cell / 2).toFixed(1)}`).join(' ');
      const spiralMarkerId = `prob-spiral-arr-${R}x${C}-${pts.length}`;
      body +=
        `<defs><marker id="${spiralMarkerId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>` +
        `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-opacity="0.72" marker-end="url(#${spiralMarkerId})"></path>`;
    }

    if (opts.pacificLabels) {
      body +=
        `<text x="${W / 2}" y="9" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--accent)">Pacific Ocean</text>` +
        `<text x="${W / 2}" y="${H - 3}" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--success)">Atlantic Ocean</text>`;
    }

    const maxW = Math.min(W, opts.maxWidth || 320);
    return `<svg class="prob-diagram-svg" style="max-width:${maxW}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || '2D grid diagram')}">${body}</svg>`;
  }

  function renderMatrixDiagramHtml(lcNum, vars, parsedOut) {
    if (lcNum === 62 && typeof vars.m === 'number' && typeof vars.n === 'number') {
      const R = Math.min(6, Math.max(2, vars.m));
      const C = Math.min(8, Math.max(2, vars.n));
      const grid = Array.from({ length: R }, (_, r) =>
        Array.from({ length: C }, (_, c) => (r === 0 && c === 0 ? 'S' : r === R - 1 && c === C - 1 ? 'E' : ''))
      );
      const hi = new Set(['0,0', `${R - 1},${C - 1}`]);
      return (
        `<div class="prob-example-diagram" data-diagram-kind="grid">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, aria: `${R} by ${C} Unique Paths grid` }) +
        `<div class="prob-diagram-caption">${R} x ${C} grid from Start (S) to Finish (E), moving only right or down</div>` +
        `</div>`
      );
    }

    if (lcNum === 51 && typeof vars.n === 'number') {
      const N = Math.min(6, Math.max(4, vars.n));
      let board = null;
      if (Array.isArray(parsedOut) && Array.isArray(parsedOut[0]) && parsedOut[0].length === N) {
        board = parsedOut[0].map((row) => String(row).split(''));
      } else if (N === 4) {
        board = ['..Q.', 'Q...', '...Q', '.Q..'].map((r) => r.split(''));
      }
      if (!board) return '';
      return (
        `<div class="prob-example-diagram" data-diagram-kind="n-queens">` +
        renderMatrixSvgCore(board, { mode: 'queens', aria: `${N}-Queens valid board layout` }) +
        `<div class="prob-diagram-caption">One valid ${N}-Queens placement with no attacking rows, columns, or diagonals</div>` +
        `</div>`
      );
    }

    const grid = vars.matrix || vars.grid || vars.board || vars.obstacleGrid || vars.heights || vars.image;
    if (!isMatrix2DVal(grid)) return '';

    if (lcNum === 54) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="spiral-matrix">` +
        renderMatrixSvgCore(grid, { spiralOverlay: true, aria: 'Spiral Matrix traversal path' }) +
        `<div class="prob-diagram-caption">Clockwise spiral traversal order through all ${grid.length * grid[0].length} cells</div>` +
        `</div>`
      );
    }

    if ((lcNum === 48 || lcNum === 73 || lcNum === 733 || lcNum === 289) && isMatrix2DVal(parsedOut)) {
      const mode = lcNum === 73 ? 'zeroes' : lcNum === 733 ? 'flood' : '';
      const accentVal = lcNum === 733 ? vars.color : undefined;
      const caption = lcNum === 48
        ? '90-degree clockwise in-place rotation'
        : lcNum === 73
        ? 'Rows and columns containing a 0 are set to 0'
        : lcNum === 733
        ? `Flood fill from (${vars.sr ?? 0}, ${vars.sc ?? 0}) to colour ${vars.color ?? 2}`
        : 'Next generation state update';
      return (
        `<div class="prob-example-diagram" data-diagram-kind="matrix-transform">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Before</span>${renderMatrixSvgCore(grid, { mode, cellSize: 30, maxWidth: 160 })}</div>` +
        `<span class="prob-diagram-pair-arrow" aria-hidden="true">&#8594;</span>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">After</span>${renderMatrixSvgCore(parsedOut, { mode, accentVal, cellSize: 30, maxWidth: 160 })}</div>` +
        `</div>` +
        `<div class="prob-diagram-caption">${caption}</div>` +
        `</div>`
      );
    }

    if (lcNum === 64) {
      const R = grid.length;
      const C = grid[0].length;
      const dp = Array.from({ length: R }, () => new Array(C).fill(0));
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          const v = Number(grid[r][c]) || 0;
          if (r === 0 && c === 0) dp[r][c] = v;
          else if (r === 0) dp[r][c] = dp[r][c - 1] + v;
          else if (c === 0) dp[r][c] = dp[r - 1][c] + v;
          else dp[r][c] = Math.min(dp[r - 1][c], dp[r][c - 1]) + v;
        }
      }
      const hi = new Set();
      let r = R - 1, c = C - 1;
      hi.add(`${r},${c}`);
      while (r > 0 || c > 0) {
        if (r === 0) c--;
        else if (c === 0) r--;
        else if (dp[r - 1][c] <= dp[r][c - 1]) r--;
        else c--;
        hi.add(`${r},${c}`);
      }
      return (
        `<div class="prob-example-diagram" data-diagram-kind="min-path-grid">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, aria: 'Minimum Path Sum grid' }) +
        `<div class="prob-diagram-caption">Highlighted path achieves minimum sum = ${dp[R - 1][C - 1]}</div>` +
        `</div>`
      );
    }

    if (lcNum === 417) {
      const hi = new Set();
      if (Array.isArray(parsedOut)) {
        for (const pair of parsedOut) {
          if (Array.isArray(pair) && pair.length === 2) hi.add(`${pair[0]},${pair[1]}`);
        }
      }
      return (
        `<div class="prob-example-diagram" data-diagram-kind="pacific-atlantic">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, pacificLabels: true, padY: 16, aria: 'Pacific Atlantic Water Flow heights grid' }) +
        `<div class="prob-diagram-caption">Highlighted cells can drain to both Pacific (top/left) and Atlantic (bottom/right)</div>` +
        `</div>`
      );
    }

    const mode = lcNum === 200 || lcNum === 695
      ? 'islands'
      : lcNum === 994
      ? 'oranges'
      : lcNum === 63
      ? 'obstacle'
      : lcNum === 36
      ? 'sudoku'
      : '';
    const caption = mode === 'islands'
      ? 'Green = land ("1"), muted = water ("0")'
      : mode === 'oranges'
      ? 'Red = rotten (2), amber = fresh (1), empty = 0'
      : mode === 'obstacle'
      ? 'Dark cell = obstacle (1)'
      : `${grid.length} x ${grid[0].length} input grid`;

    return (
      `<div class="prob-example-diagram" data-diagram-kind="grid">` +
      renderMatrixSvgCore(grid, { mode, aria: `${grid.length} by ${grid[0].length} matrix diagram` }) +
      `<div class="prob-diagram-caption">${caption}</div>` +
      `</div>`
    );
  }

  function renderTriangleSvg(rows) {
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > 7) return '';
    if (!rows.every((r, i) => Array.isArray(r) && r.length === i + 1)) return '';
    const n = rows.length;
    const dp = rows.map((r) => r.map((v) => Number(v) || 0));
    const choice = Array.from({ length: n }, (_, i) => new Array(i + 1).fill(0));
    for (let r = n - 2; r >= 0; r--) {
      for (let c = 0; c <= r; c++) {
        if (dp[r + 1][c] <= dp[r + 1][c + 1]) {
          dp[r][c] += dp[r + 1][c];
          choice[r][c] = c;
        } else {
          dp[r][c] += dp[r + 1][c + 1];
          choice[r][c] = c + 1;
        }
      }
    }
    const pathSet = new Set(['0,0']);
    let col = 0;
    for (let r = 0; r < n - 1; r++) {
      col = choice[r][col];
      pathSet.add(`${r + 1},${col}`);
    }
    const gapX = 42;
    const gapY = 38;
    const W = Math.max(220, n * gapX + 44);
    const H = n * gapY + 24;
    let svg = '';
    for (let r = 0; r < n; r++) {
      const rowW = (r + 1) * gapX;
      const startX = (W - rowW) / 2 + gapX / 2;
      const y = 24 + r * gapY;
      for (let c = 0; c <= r; c++) {
        const x = startX + c * gapX;
        const onPath = pathSet.has(`${r},${c}`);
        svg +=
          `<rect x="${(x - 15).toFixed(1)}" y="${(y - 13).toFixed(1)}" width="30" height="26" rx="6" fill="${onPath ? 'rgba(2, 132, 199, 0.22)' : 'var(--surface-2)'}" stroke="${onPath ? 'var(--accent)' : 'var(--border-col)'}" stroke-width="${onPath ? '1.8' : '1.1'}"></rect>` +
          `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="${onPath ? '700' : '500'}" fill="${onPath ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(rows[r][c])}</text>`;
      }
    }
    return (
      `<div class="prob-example-diagram" data-diagram-kind="triangle">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Triangle minimum path sum ${dp[0][0]}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Minimum top-to-bottom path sum = ${dp[0][0]}</div>` +
      `</div>`
    );
  }

  function buildLeetCodeTreeFromLevelOrder(arr) {
    if (!Array.isArray(arr) || !arr.length || arr[0] === null || arr[0] === undefined) return null;
    let nextId = 1;
    const root = { id: nextId++, val: arr[0], left: null, right: null };
    const queue = [root];
    let i = 1;
    while (queue.length && i < arr.length && nextId <= 31) {
      const cur = queue.shift();
      if (i < arr.length) {
        if (arr[i] !== null && arr[i] !== undefined) {
          cur.left = { id: nextId++, val: arr[i], left: null, right: null };
          queue.push(cur.left);
        }
        i++;
      }
      if (i < arr.length) {
        if (arr[i] !== null && arr[i] !== undefined) {
          cur.right = { id: nextId++, val: arr[i], left: null, right: null };
          queue.push(cur.right);
        }
        i++;
      }
    }
    return root;
  }

  function renderSingleTreeSvg(arr, opts = {}) {
    const root = buildLeetCodeTreeFromLevelOrder(arr);
    if (!root) return '';
    const nodes = [];
    const edges = [];
    let maxDepth = 0;
    let slot = 0;
    function assign(node, depth, maxSoFar) {
      if (!node) return;
      maxDepth = Math.max(maxDepth, depth);
      const isGood = opts.markGood && Number(node.val) >= maxSoFar;
      const nextMax = Math.max(maxSoFar, Number(node.val));
      assign(node.left, depth + 1, nextMax);
      const entry = { node, depth, slot: slot++, isGood };
      nodes.push(entry);
      if (node.left) edges.push([node, node.left]);
      if (node.right) edges.push([node, node.right]);
      assign(node.right, depth + 1, nextMax);
    }
    assign(root, 0, -Infinity);

    const posById = new Map();
    const stepX = Math.max(28, Math.min(44, Math.floor(280 / Math.max(1, nodes.length))));
    const stepY = 46;
    const padX = 24;
    const padY = 22;
    const W = Math.max(150, (nodes.length - 1) * stepX + padX * 2);
    const H = maxDepth * stepY + padY * 2 + 6;
    nodes.forEach((e) => {
      posById.set(e.node.id, { x: padX + e.slot * stepX, y: padY + e.depth * stepY });
    });

    const hiVals = opts.highlightVals || new Set();
    let edgesSvg = '';
    edges.forEach(([a, b]) => {
      const p1 = posById.get(a.id);
      const p2 = posById.get(b.id);
      if (p1 && p2) {
        edgesSvg += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.4" opacity="0.72"></line>`;
      }
    });

    let nodesSvg = '';
    nodes.forEach((e) => {
      const pt = posById.get(e.node.id);
      const isHi = e.isGood || hiVals.has(e.node.val);
      nodesSvg +=
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="${isHi ? 'rgba(2, 132, 199, 0.20)' : 'var(--surface)'}" stroke="${isHi ? 'var(--accent)' : 'var(--fg-muted)'}" stroke-width="${isHi ? '2' : '1.4'}"></circle>` +
        `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="${isHi ? '700' : '600'}" fill="${isHi ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(e.node.val)}</text>`;
    });

    const maxW = Math.min(W, opts.maxWidth || 340);
    return `<svg class="prob-diagram-svg" style="max-width:${maxW}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || 'Binary tree diagram')}">${edgesSvg}${nodesSvg}</svg>`;
  }

  function renderTreeDiagramHtml(lcNum, vars, parsedOut) {
    if (lcNum === 100 && Array.isArray(vars.p) && Array.isArray(vars.q)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-pair">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Tree p</span>${renderSingleTreeSvg(vars.p, { maxWidth: 165 })}</div>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Tree q</span>${renderSingleTreeSvg(vars.q, { maxWidth: 165 })}</div>` +
        `</div>` +
        `</div>`
      );
    }
    if (lcNum === 572 && Array.isArray(vars.root) && Array.isArray(vars.subRoot)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-pair">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">root</span>${renderSingleTreeSvg(vars.root, { maxWidth: 185 })}</div>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">subRoot</span>${renderSingleTreeSvg(vars.subRoot, { maxWidth: 140 })}</div>` +
        `</div>` +
        `</div>`
      );
    }
    const rootArr = vars.root;
    if (!Array.isArray(rootArr) || !rootArr.length || rootArr.length > 31) return '';

    if (lcNum === 226 && Array.isArray(parsedOut) && parsedOut.length) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-transform">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Before</span>${renderSingleTreeSvg(rootArr, { maxWidth: 170 })}</div>` +
        `<span class="prob-diagram-pair-arrow" aria-hidden="true">&#8594;</span>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Inverted</span>${renderSingleTreeSvg(parsedOut, { maxWidth: 170 })}</div>` +
        `</div>` +
        `</div>`
      );
    }

    const highlightVals = new Set();
    if ((lcNum === 235 || lcNum === 236) && vars.p !== undefined && vars.q !== undefined) {
      highlightVals.add(vars.p);
      highlightVals.add(vars.q);
    }
    const markGood = lcNum === 1448;
    const caption = markGood
      ? 'Highlighted nodes are good nodes (no ancestor has a greater value)'
      : highlightVals.size
      ? `Highlighted target nodes: p = ${vars.p}, q = ${vars.q}`
      : '';

    return (
      `<div class="prob-example-diagram" data-diagram-kind="tree">` +
      renderSingleTreeSvg(rootArr, { highlightVals, markGood, aria: 'Binary tree example diagram' }) +
      (caption ? `<div class="prob-diagram-caption">${esc(caption)}</div>` : '') +
      `</div>`
    );
  }

  function renderSingleLinkedListSvg(vals, opts = {}) {
    if (!Array.isArray(vals) || !vals.length || vals.length > 12) return '';
    const n = vals.length;
    const boxW = 36;
    const boxH = 26;
    const gap = 22;
    const padX = 14;
    const padY = 14;
    const hasCycle = Number.isInteger(opts.cyclePos) && opts.cyclePos >= 0 && opts.cyclePos < n;
    const tailExtra = hasCycle ? 22 : 42;
    const W = padX * 2 + n * boxW + (n - 1) * gap + tailExtra;
    const H = hasCycle ? 80 : 54;
    const y = padY;
    const midY = y + boxH / 2;
    const markerId = `prob-ll-arr-${Math.abs(opts.uid || 1)}`;

    let svg =
      `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-muted)"></path></marker></defs>`;

    for (let i = 0; i < n; i++) {
      const x = padX + i * (boxW + gap);
      const isCycleTarget = hasCycle && i === opts.cyclePos;
      const isRemoved = Number.isInteger(opts.removeIdx) && i === opts.removeIdx;
      const fill = isRemoved
        ? 'rgba(220, 38, 38, 0.16)'
        : isCycleTarget
        ? 'rgba(2, 132, 199, 0.18)'
        : 'var(--surface-2)';
      const stroke = isRemoved ? 'var(--danger, #dc2626)' : isCycleTarget ? 'var(--accent)' : 'var(--border-col)';
      const txtCol = isRemoved ? 'var(--danger, #dc2626)' : isCycleTarget ? 'var(--accent)' : 'var(--fg)';

      svg +=
        `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${isCycleTarget || isRemoved ? '1.8' : '1.2'}"></rect>` +
        `<text x="${x + boxW / 2}" y="${midY + 4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${txtCol}" font-family="var(--font-mono)">${esc(vals[i])}</text>`;
      if (i < n - 1) {
        svg += `<line x1="${x + boxW}" y1="${midY}" x2="${x + boxW + gap - 2}" y2="${midY}" stroke="var(--fg-muted)" stroke-width="1.3" marker-end="url(#${markerId})"></line>`;
      }
    }

    const lastX = padX + (n - 1) * (boxW + gap) + boxW;
    if (hasCycle) {
      const targetX = padX + opts.cyclePos * (boxW + gap) + boxW / 2;
      const loopY = y + boxH + 26;
      svg +=
        `<defs><marker id="${markerId}-cyc" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>` +
        `<path d="M ${lastX} ${midY} L ${lastX + 10} ${midY} Q ${lastX + 14} ${loopY}, ${lastX - 2} ${loopY} L ${targetX + 8} ${loopY} Q ${targetX} ${loopY}, ${targetX} ${y + boxH + 2}" fill="none" stroke="var(--accent)" stroke-width="1.6" marker-end="url(#${markerId}-cyc)"></path>`;
    } else {
      svg +=
        `<line x1="${lastX}" y1="${midY}" x2="${lastX + 14}" y2="${midY}" stroke="var(--fg-muted)" stroke-width="1.2" marker-end="url(#${markerId})"></line>` +
        `<text x="${lastX + 28}" y="${midY + 3.5}" text-anchor="middle" font-size="10" fill="var(--fg-muted)" font-family="var(--font-mono)">null</text>`;
    }

    return `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 400)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Linked list diagram">${svg}</svg>`;
  }

  function renderLinkedListDiagramHtml(lcNum, vars, parsedOut) {
    if (lcNum === 21 && Array.isArray(vars.list1) && Array.isArray(vars.list2)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-merge">` +
        `<div style="display:flex; flex-direction:column; gap:4px; align-items:center;">` +
        `<div class="prob-diagram-pair-label">list1</div>${renderSingleLinkedListSvg(vars.list1, { uid: 211 })}` +
        `<div class="prob-diagram-pair-label">list2</div>${renderSingleLinkedListSvg(vars.list2, { uid: 212 })}` +
        (Array.isArray(parsedOut) && parsedOut.length ? `<div class="prob-diagram-pair-label">Merged</div>${renderSingleLinkedListSvg(parsedOut, { uid: 213 })}` : '') +
        `</div></div>`
      );
    }
    const head = vars.head || vars.l1;
    if (!Array.isArray(head) || !head.length || head.length > 12) return '';
    if (lcNum === 141 && Number.isInteger(vars.pos)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-cycle">` +
        renderSingleLinkedListSvg(head, { cyclePos: vars.pos, uid: 141 }) +
        `<div class="prob-diagram-caption">${vars.pos >= 0 ? `Tail loops back to node index ${vars.pos} (value ${head[vars.pos]})` : 'No cycle (tail points to null)'}</div>` +
        `</div>`
      );
    }
    if (lcNum === 19 && Number.isInteger(vars.n) && vars.n >= 1 && vars.n <= head.length) {
      const remIdx = head.length - vars.n;
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-remove">` +
        renderSingleLinkedListSvg(head, { removeIdx: remIdx, uid: 19 }) +
        `<div class="prob-diagram-caption">Highlighted node (value ${head[remIdx]}) is removed (${vars.n} from end)</div>` +
        `</div>`
      );
    }
    if ((lcNum === 206 || lcNum === 143 || lcNum === 92 || lcNum === 25 || lcNum === 61) && Array.isArray(parsedOut) && parsedOut.length) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-transform">` +
        `<div style="display:flex; flex-direction:column; gap:4px; align-items:center;">` +
        `<div class="prob-diagram-pair-label">Before</div>${renderSingleLinkedListSvg(head, { uid: lcNum * 10 + 1 })}` +
        `<div class="prob-diagram-pair-label">After</div>${renderSingleLinkedListSvg(parsedOut, { uid: lcNum * 10 + 2 })}` +
        `</div></div>`
      );
    }
    return (
      `<div class="prob-example-diagram" data-diagram-kind="linked-list">` +
      renderSingleLinkedListSvg(head, { uid: lcNum || 1 }) +
      `</div>`
    );
  }

  function renderIntervalsSvg(intervals, newInterval, mergedOut) {
    if (!Array.isArray(intervals) || !intervals.length || intervals.length > 10) return '';
    if (!intervals.every((iv) => Array.isArray(iv) && iv.length === 2 && typeof iv[0] === 'number' && typeof iv[1] === 'number')) return '';
    const allIvs = [...intervals];
    const hasNew = Array.isArray(newInterval) && newInterval.length === 2;
    if (hasNew) allIvs.push(newInterval);
    const hasMerged = Array.isArray(mergedOut) && mergedOut.length > 0 && mergedOut.every((iv) => Array.isArray(iv) && iv.length === 2);
    if (hasMerged) allIvs.push(...mergedOut);

    const minV = Math.min(...allIvs.map((iv) => iv[0]));
    const maxV = Math.max(...allIvs.map((iv) => iv[1]));
    const span = Math.max(1, maxV - minV);
    const W = 380;
    const padL = 22;
    const padR = 22;
    const plotW = W - padL - padR;
    const xOf = (v) => padL + ((v - minV) / span) * plotW;

    const inputRows = intervals.length + (hasNew ? 1 : 0);
    const rowH = 20;
    const topPad = 14;
    const mergedSectionY = topPad + inputRows * rowH + 14;
    const H = hasMerged ? mergedSectionY + 46 : topPad + inputRows * rowH + 26;

    let svg = '';
    intervals.forEach((iv, i) => {
      const y = topPad + i * rowH;
      const x1 = xOf(iv[0]);
      const x2 = Math.max(x1 + 10, xOf(iv[1]));
      svg +=
        `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="14" rx="4" fill="var(--surface-2)" stroke="var(--fg-muted)" stroke-width="1.2"></rect>` +
        `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${y + 10.5}" text-anchor="middle" font-size="9.5" fill="var(--fg)" font-family="var(--font-mono)">[${iv[0]},${iv[1]}]</text>`;
    });

    if (hasNew) {
      const y = topPad + intervals.length * rowH;
      const x1 = xOf(newInterval[0]);
      const x2 = Math.max(x1 + 10, xOf(newInterval[1]));
      svg +=
        `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="14" rx="4" fill="rgba(2, 132, 199, 0.24)" stroke="var(--accent)" stroke-width="1.6"></rect>` +
        `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${y + 10.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">new [${newInterval[0]},${newInterval[1]}]</text>`;
    }

    if (hasMerged) {
      svg += `<line x1="${padL}" y1="${mergedSectionY - 6}" x2="${W - padR}" y2="${mergedSectionY - 6}" stroke="var(--border-col)" stroke-dasharray="3 3"></line>`;
      mergedOut.forEach((iv) => {
        const x1 = xOf(iv[0]);
        const x2 = Math.max(x1 + 12, xOf(iv[1]));
        svg +=
          `<rect x="${x1.toFixed(1)}" y="${mergedSectionY + 2}" width="${(x2 - x1).toFixed(1)}" height="15" rx="4" fill="rgba(21, 128, 61, 0.20)" stroke="var(--success)" stroke-width="1.5"></rect>` +
          `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${mergedSectionY + 13}" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--success)" font-family="var(--font-mono)">[${iv[0]},${iv[1]}]</text>`;
      });
    }

    const axisY = H - 16;
    svg += `<line x1="${padL}" y1="${axisY}" x2="${W - padR}" y2="${axisY}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
    const ticks = Array.from(new Set([minV, Math.round((minV + maxV) / 2), maxV]));
    ticks.forEach((t) => {
      const tx = xOf(t);
      svg += `<text x="${tx.toFixed(1)}" y="${axisY + 12}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });

    return (
      `<div class="prob-example-diagram" data-diagram-kind="intervals">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 400)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Interval number-line diagram">${svg}</svg>` +
      `<div class="prob-diagram-caption">${hasMerged ? 'Top = input intervals, green bottom row = merged output' : 'Intervals plotted on a shared number line'}</div>` +
      `</div>`
    );
  }

  function renderStockChartSvg(prices) {
    if (!isNumArray(prices) || prices.length < 2 || prices.length > 16) return '';
    const n = prices.length;
    const minP = Math.min(0, ...prices);
    const maxP = Math.max(1, ...prices);
    const span = Math.max(1, maxP - minP);
    let minIdx = 0;
    let bestBuy = 0;
    let bestSell = 0;
    let bestProfit = 0;
    for (let i = 1; i < n; i++) {
      if (prices[i] - prices[minIdx] > bestProfit) {
        bestProfit = prices[i] - prices[minIdx];
        bestBuy = minIdx;
        bestSell = i;
      }
      if (prices[i] < prices[minIdx]) minIdx = i;
    }

    const W = 350;
    const H = 140;
    const padL = 30;
    const padR = 20;
    const padT = 20;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xOf = (i) => padL + (i / (n - 1)) * plotW;
    const yOf = (v) => padT + plotH - ((v - minP) / span) * plotH;

    const poly = prices.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    let ptsSvg = `<polyline points="${poly}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"></polyline>`;
    prices.forEach((v, i) => {
      const cx = xOf(i);
      const cy = yOf(v);
      const isBuy = bestProfit > 0 && i === bestBuy;
      const isSell = bestProfit > 0 && i === bestSell;
      const fill = isBuy ? 'var(--accent)' : isSell ? 'var(--success)' : 'var(--surface)';
      const stroke = isBuy ? 'var(--accent)' : isSell ? 'var(--success)' : 'var(--accent)';
      ptsSvg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isBuy || isSell ? 4.5 : 3.2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"></circle>` +
        `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isBuy || isSell ? '700' : '500'}" fill="${isSell ? 'var(--success)' : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${v}</text>` +
        `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">d${i + 1}</text>`;
    });

    return (
      `<div class="prob-example-diagram" data-diagram-kind="stock-chart">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 380)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Stock prices chart">${ptsSvg}</svg>` +
      `<div class="prob-diagram-caption">${bestProfit > 0 ? `Single-transaction best: buy day ${bestBuy + 1} (${prices[bestBuy]}), sell day ${bestSell + 1} (${prices[bestSell]}), profit = ${bestProfit}` : 'Prices trend strictly downward (max profit = 0)'}</div>` +
      `</div>`
    );
  }

  function renderGraphDiagramHtml(lcNum, vars) {
    // LC 1584: 2D coordinate points with Manhattan MST edges
    if (lcNum === 1584 && Array.isArray(vars.points) && vars.points.length >= 2 && vars.points.length <= 12) {
      const pts = vars.points;
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const W = 320, H = 180, pad = 28;
      const sx = (v) => pad + ((v - minX) / Math.max(1, maxX - minX)) * (W - pad * 2);
      const sy = (v) => H - pad - ((v - minY) / Math.max(1, maxY - minY)) * (H - pad * 2);
      // Prim's MST
      const used = new Array(pts.length).fill(false);
      used[0] = true;
      const mstEdges = [];
      let total = 0;
      for (let k = 0; k < pts.length - 1; k++) {
        let bestD = Infinity, bu = 0, bv = 0;
        for (let u = 0; u < pts.length; u++) {
          if (!used[u]) continue;
          for (let v = 0; v < pts.length; v++) {
            if (used[v]) continue;
            const d = Math.abs(pts[u][0] - pts[v][0]) + Math.abs(pts[u][1] - pts[v][1]);
            if (d < bestD) { bestD = d; bu = u; bv = v; }
          }
        }
        used[bv] = true;
        mstEdges.push([bu, bv, bestD]);
        total += bestD;
      }
      let svg = '';
      mstEdges.forEach(([u, v, d]) => {
        const x1 = sx(pts[u][0]), y1 = sy(pts[u][1]);
        const x2 = sx(pts[v][0]), y2 = sy(pts[v][1]);
        svg +=
          `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="4 2"></line>` +
          `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${((y1 + y2) / 2 - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--accent)" font-family="var(--font-mono)">${d}</text>`;
      });
      pts.forEach((p) => {
        const cx = sx(p[0]), cy = sy(p[1]);
        svg +=
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="var(--fg)"></circle>` +
          `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--fg-secondary)" font-family="var(--font-mono)">(${p[0]},${p[1]})</text>`;
      });
      return (
        `<div class="prob-example-diagram" data-diagram-kind="mst-points">` +
        `<svg class="prob-diagram-svg" style="max-width:340px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Minimum spanning tree connecting points with cost ${total}">${svg}</svg>` +
        `<div class="prob-diagram-caption">Dashed edges show Minimum Spanning Tree (total Manhattan distance = ${total})</div>` +
        `</div>`
      );
    }

    const nodes = [];
    const edges = [];
    let directed = true;

    if (Array.isArray(vars.flights) && vars.flights.length) {
      const nodeSet = new Set();
      vars.flights.forEach((f) => {
        if (Array.isArray(f) && f.length >= 3) {
          nodeSet.add(f[0]);
          nodeSet.add(f[1]);
          edges.push({ from: f[0], to: f[1], label: String(f[2]) });
        }
      });
      nodes.push(...Array.from(nodeSet).sort((a, b) => a - b));
    } else if (Array.isArray(vars.prerequisites) && vars.prerequisites.length) {
      const n = Number.isInteger(vars.numCourses) ? vars.numCourses : 0;
      const nodeSet = new Set();
      for (let i = 0; i < n && i < 10; i++) nodeSet.add(i);
      vars.prerequisites.forEach((pr) => {
        if (Array.isArray(pr) && pr.length >= 2) {
          nodeSet.add(pr[0]);
          nodeSet.add(pr[1]);
          edges.push({ from: pr[1], to: pr[0], label: '' });
        }
      });
      nodes.push(...Array.from(nodeSet).sort((a, b) => a - b));
    } else if (Array.isArray(vars.adjList) && vars.adjList.length) {
      directed = false;
      const seenEdge = new Set();
      vars.adjList.forEach((nbrs, idx) => {
        const u = idx + 1;
        nodes.push(u);
        if (Array.isArray(nbrs)) {
          nbrs.forEach((v) => {
            const key = u < v ? `${u}-${v}` : `${v}-${u}`;
            if (!seenEdge.has(key)) {
              seenEdge.add(key);
              edges.push({ from: u, to: v, label: '' });
            }
          });
        }
      });
    } else {
      return '';
    }

    if (nodes.length < 2 || nodes.length > 10) return '';
    const W = 320;
    const H = 165;
    const cx = W / 2;
    const cy = H / 2;
    const rad = Math.min(108, Math.max(54, nodes.length * 16));
    const radY = 54;
    const pos = new Map();
    nodes.forEach((id, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
      pos.set(id, { x: cx + rad * Math.cos(ang), y: cy + radY * Math.sin(ang) });
    });

    const markerId = `prob-gr-arr-${lcNum || 1}`;
    let svg = directed
      ? `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="21" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-muted)"></path></marker></defs>`
      : '';

    edges.forEach((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return;
      svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.4" ${directed ? `marker-end="url(#${markerId})"` : ''}></line>`;
      if (e.label) {
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 4;
        svg +=
          `<rect x="${(mx - 14).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="28" height="14" rx="4" fill="var(--surface)" stroke="var(--border-col)" stroke-width="0.8"></rect>` +
          `<text x="${mx.toFixed(1)}" y="${(my + 1).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="650" fill="var(--accent)" font-family="var(--font-mono)">${esc(e.label)}</text>`;
      }
    });

    nodes.forEach((id) => {
      const pt = pos.get(id);
      const isSrc = vars.src !== undefined && id === vars.src;
      const isDst = vars.dst !== undefined && id === vars.dst;
      const fill = isSrc ? 'rgba(2, 132, 199, 0.20)' : isDst ? 'rgba(21, 128, 61, 0.20)' : 'var(--surface)';
      const stroke = isSrc ? 'var(--accent)' : isDst ? 'var(--success)' : 'var(--fg-muted)';
      svg +=
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="${fill}" stroke="${stroke}" stroke-width="${isSrc || isDst ? '2' : '1.4'}"></circle>` +
        `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="650" fill="${isSrc ? 'var(--accent)' : isDst ? 'var(--success)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(id)}</text>`;
    });

    const caption = vars.flights
      ? `Weighted flight graph (blue = src ${vars.src}, green = dst ${vars.dst})`
      : vars.prerequisites
      ? 'Arrows point from prerequisite course to dependent course'
      : 'Undirected graph adjacency structure';

    return (
      `<div class="prob-example-diagram" data-diagram-kind="graph">` +
      `<svg class="prob-diagram-svg" style="max-width:340px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graph example diagram">${svg}</svg>` +
      `<div class="prob-diagram-caption">${esc(caption)}</div>` +
      `</div>`
    );
  }

  function buildExampleDiagramHtml(p, ex, idx) {
    if (!p || p.isSql || !ex) return '';
    const lcNum = extractProblemLcNum(p);
    const allowSecond = new Set([11, 42, 84, 54, 48, 200, 141, 226]).has(lcNum);
    if (idx > 0 && !(idx === 1 && allowSecond)) return '';

    const vars = parseNamedAssignments(ex.input || '');
    const tcArgs = p.testCases?.[idx]?.args;
    const parsedOut = safeParseLiteral(String(ex.output ?? ''));
    const tags = new Set((p.tags || []).map((t) => String(t).toLowerCase()));
    const sig = String(p.starterCode?.python || '').toLowerCase();

    // 1. Bespoke geometric bar / water / histogram diagrams
    if (lcNum === 11) {
      const h = vars.height || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      if (idx === 1 && (!Array.isArray(h) || h.length < 3)) return '';
      return renderContainerWaterSvg(h);
    }
    if (lcNum === 42) {
      const h = vars.height || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      return renderTrappingRainSvg(h);
    }
    if (lcNum === 84) {
      const h = vars.heights || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      if (idx === 1 && (!Array.isArray(h) || h.length < 3)) return '';
      return renderHistogramSvg(h);
    }
    if (lcNum === 120 && Array.isArray(vars.triangle)) {
      return renderTriangleSvg(vars.triangle);
    }

    // 2. Stock price charts
    if ([121, 122, 123, 188, 309].includes(lcNum)) {
      const prices = vars.prices || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      return renderStockChartSvg(prices);
    }

    // 3. Intervals
    if ([56, 57, 252, 253, 435, 452, 1851].includes(lcNum) || Array.isArray(vars.intervals)) {
      const ivs = vars.intervals || vars.points || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      return renderIntervalsSvg(ivs, vars.newInterval, lcNum === 56 || lcNum === 57 ? parsedOut : null);
    }

    // 4. Graphs & coordinate MST
    if ([133, 207, 210, 787, 1584].includes(lcNum) || Array.isArray(vars.flights) || Array.isArray(vars.prerequisites) || Array.isArray(vars.adjList)) {
      const gHtml = renderGraphDiagramHtml(lcNum, vars);
      if (gHtml) return gHtml;
    }

    // 5. Binary Trees
    if (sig.includes('treenode') || tags.has('binary tree') || tags.has('binary search tree') || Array.isArray(vars.root)) {
      const tHtml = renderTreeDiagramHtml(lcNum, vars, parsedOut);
      if (tHtml) return tHtml;
    }

    // 6. Linked Lists
    if (sig.includes('listnode') || tags.has('linked list') || Array.isArray(vars.head) || (Array.isArray(vars.list1) && Array.isArray(vars.list2))) {
      const llHtml = renderLinkedListDiagramHtml(lcNum, vars, parsedOut);
      if (llHtml) return llHtml;
    }

    // 7. 2D Matrices, Grids & N-Queens
    if (
      [48, 51, 54, 62, 63, 64, 73, 74, 79, 130, 200, 212, 221, 240, 286, 289, 329, 417, 695, 733, 778, 994, 1368, 1631, 36].includes(lcNum) ||
      isMatrix2DVal(vars.matrix || vars.grid || vars.board || vars.obstacleGrid || vars.image)
    ) {
      const mHtml = renderMatrixDiagramHtml(lcNum, vars, parsedOut);
      if (mHtml) return mHtml;
    }

    return '';
  }

  function renderProblemExampleDiagrams(p) {
    const exList = document.getElementById('prob-examples-list');
    if (!exList || !p) return;
    const items = exList.querySelectorAll('.example-item');
    const examples = p.examples || [];
    items.forEach((itemEl, idx) => {
      itemEl.querySelectorAll('.prob-example-diagram').forEach((old) => old.remove());
      const ex = examples[idx];
      if (!ex) return;
      const html = buildExampleDiagramHtml(p, ex, idx);
      if (!html) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      const diagNode = wrap.firstElementChild;
      if (!diagNode) return;
      const heading = itemEl.firstElementChild;
      if (heading && heading.nextSibling) {
        itemEl.insertBefore(diagNode, heading.nextSibling);
      } else {
        itemEl.appendChild(diagNode);
      }
    });
  }

  /* ==========================================================================
     LIFECYCLE & PUBLIC HOOKS
     ========================================================================== */
  function onActiveProblemRendered(p) {
    loadWhiteboardForProblem(p);
    renderProblemExampleDiagrams(p);
    const bigoCard = document.getElementById('bigo-bench-card');
    if (bigoCard) bigoCard.classList.remove('open');
  }

  function init() {
    if (v3State.initialized) return;
    v3State.initialized = true;
    injectStyles();
    mountVisualOverlayControls();
    mountWhiteboard();
    mountBigOPlotter();
    mountFlashDrillMode();
    mountGistSync();
    refreshGistStatus();
    if (B()?.currentProblem) {
      const cur = B().currentProblem();
      loadWhiteboardForProblem(cur);
      renderProblemExampleDiagrams(cur);
    }
  }

  window.StudioV3 = {
    init,
    onVisualiserFrame,
    onActiveProblemRendered,
    onCoachModeChanged,
    onExamRendered,
    openGistSyncModal,
    runBigOBenchmark,
    startNextFlashCard,
    buildExampleDiagramHtml,
    renderProblemExampleDiagrams,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (window.AlgoStudioBridge) init();
    });
  } else if (window.AlgoStudioBridge) {
    init();
  }
})();
