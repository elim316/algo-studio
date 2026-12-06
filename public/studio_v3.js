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
      .pt-live-area-svg {
        display: block;
        width: 100%;
        max-width: 540px;
        height: auto;
        margin: 0 auto;
        font-family: var(--font-sans);
      }
      .pt-live-area-svg text {
        font-variant-numeric: tabular-nums;
      }
      .pt-live-diag-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        padding: 5px 9px;
        border-radius: 6px;
        border: 1px solid var(--border-col);
        background: var(--surface);
        font-size: 11px;
        color: var(--fg-secondary);
        font-variant-numeric: tabular-nums;
      }
      .pt-live-diag-bar.is-warn {
        border-color: color-mix(in srgb, var(--warn) 50%, var(--border-col));
        background: color-mix(in srgb, var(--warn) 10%, var(--surface));
        color: var(--warn);
      }
      .pt-live-diag-bar.is-danger {
        border-color: color-mix(in srgb, var(--danger) 55%, var(--border-col));
        background: color-mix(in srgb, var(--danger) 10%, var(--surface));
        color: var(--danger);
      }
      .pt-live-diag-bar.is-ok {
        border-color: color-mix(in srgb, var(--success) 48%, var(--border-col));
        background: color-mix(in srgb, var(--success) 10%, var(--surface));
        color: var(--success);
      }
      .pt-live-legend {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 10.5px;
        color: var(--fg-muted);
      }
      .pt-live-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 2px;
        margin-right: 4px;
        vertical-align: middle;
      }
      .pt-live-chips {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
        margin-top: 2px;
      }
      .pt-live-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 5px;
        border: 1px solid var(--border-col);
        background: var(--surface);
        font-family: var(--font-mono);
        font-size: 10.5px;
        color: var(--fg);
        font-variant-numeric: tabular-nums;
      }
      .pt-live-chip.is-ok {
        border-color: color-mix(in srgb, var(--success) 55%, var(--border-col));
        background: color-mix(in srgb, var(--success) 12%, var(--surface));
        color: var(--success);
      }
      .pt-live-chip.is-warn {
        border-color: color-mix(in srgb, var(--warn) 55%, var(--border-col));
        background: color-mix(in srgb, var(--warn) 12%, var(--surface));
        color: var(--warn);
      }
      .pt-live-chip.is-danger {
        border-color: color-mix(in srgb, var(--danger) 55%, var(--border-col));
        background: color-mix(in srgb, var(--danger) 12%, var(--surface));
        color: var(--danger);
      }
      .pt-live-chip.is-accent {
        border-color: color-mix(in srgb, var(--accent) 55%, var(--border-col));
        background: color-mix(in srgb, var(--accent) 12%, var(--surface));
        color: var(--accent);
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

  function getActiveTraceHistory(frame) {
    const st = B()?.state;
    const allFrames = st ? (st.visMode === 'user' ? st.userFrames : st.optimalFrames) : null;
    const idx = st && Number.isInteger(st.visFrameIdx) ? st.visFrameIdx : -1;
    if (Array.isArray(allFrames) && idx >= 0 && idx < allFrames.length) {
      return { frames: allFrames, idx };
    }
    return { frames: frame ? [frame] : [], idx: 0 };
  }

  function extract1DNumericLists(frame) {
    const objs = frame?.heapObjects || [];
    const refLabels = buildRefLabelsMap(frame);
    const out = [];
    for (const o of objs) {
      if (o.type !== 'list' || !Array.isArray(o.elements)) continue;
      const arr = o.elements;
      if (arr.length < 2 || arr.length > 24) continue;
      if (!arr.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      const labels = refLabels.get(o.id) || [];
      out.push({ id: o.id, name: labels[0] || '', labels, elements: arr });
    }
    return out;
  }

  function findPrimaryNumericList(frame, preferredNames) {
    const lists = extract1DNumericLists(frame);
    if (!lists.length) return null;
    const pref = (preferredNames || []).map((s) => s.toLowerCase());
    let best = null;
    let bestScore = -1;
    for (const item of lists) {
      const lowerLabels = item.labels.map((s) => s.toLowerCase());
      let score = 1;
      for (let i = 0; i < pref.length; i++) {
        if (lowerLabels.includes(pref[i])) {
          score = Math.max(score, 100 - i * 4);
        }
      }
      if (lowerLabels.some((nm) => ['stack', 'stk', 'st', 'q', 'queue', 'deque', 'left_max', 'right_max', 'lmax', 'rmax', 'left', 'right', 'prefix', 'suffix', 'res', 'ans', 'out'].includes(nm))) {
        score = Math.min(score, 0);
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return bestScore > 0 ? best : null;
  }

  function findNamedList(frame, names) {
    const objs = frame?.heapObjects || [];
    const refLabels = buildRefLabelsMap(frame);
    const want = new Set(names.map((s) => s.toLowerCase()));
    for (const o of objs) {
      if (o.type !== 'list' || !Array.isArray(o.elements)) continue;
      if (o.elements.length > 32) continue;
      if (!o.elements.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      const labels = refLabels.get(o.id) || [];
      if (labels.some((l) => want.has(l.toLowerCase()))) {
        return { id: o.id, name: labels[0] || '', labels, elements: o.elements };
      }
    }
    return null;
  }

  function pickNamedNumber(prims, candidates) {
    const lowerMap = new Map();
    for (const [k, v] of Object.entries(prims || {})) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        lowerMap.set(k.toLowerCase(), { name: k, val: v });
      }
    }
    for (const cand of candidates) {
      const hit = lowerMap.get(cand.toLowerCase());
      if (hit) return hit;
    }
    return null;
  }

  function detectAccumulatorVarName(frames, upToIdx, preferredNames, excludedNames) {
    const excl = new Set((excludedNames || []).map((s) => s.toLowerCase()));
    const pref = (preferredNames || []).map((s) => s.toLowerCase());
    const seenNames = new Map();
    for (let k = 0; k <= upToIdx && k < frames.length; k++) {
      const prims = extractPrimitivesMap(frames[k]);
      for (const [nm, v] of Object.entries(prims)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const ln = nm.toLowerCase();
        if (excl.has(ln)) continue;
        if (!seenNames.has(nm)) seenNames.set(nm, { vals: new Set(), name: nm, lower: ln });
        seenNames.get(nm).vals.add(v);
      }
    }
    for (const pName of pref) {
      for (const info of seenNames.values()) {
        if (info.lower === pName) return info.name;
      }
    }
    for (const info of seenNames.values()) {
      if (info.vals.size >= 2 && /water|area|vol|ans|res|total|rain|trap|profit|sum|max|best|cnt|count/.test(info.lower)) {
        return info.name;
      }
    }
    return null;
  }

  function renderLiveTrappingRainHtml(heights, frame, prevFrame, history) {
    const n = heights.length;
    const maxBarH = Math.max(1, ...heights);
    const expLeft = new Array(n).fill(0);
    const expRight = new Array(n).fill(0);
    expLeft[0] = heights[0];
    for (let i = 1; i < n; i++) expLeft[i] = Math.max(expLeft[i - 1], heights[i]);
    expRight[n - 1] = heights[n - 1];
    for (let i = n - 2; i >= 0; i--) expRight[i] = Math.max(expRight[i + 1], heights[i]);
    const expectedWater = heights.map((h, i) => Math.max(0, Math.min(expLeft[i], expRight[i]) - h));
    const expectedTotal = expectedWater.reduce((a, b) => a + b, 0);

    const { frames, idx } = history;
    const excluded = ['l', 'left', 'lo', 'low', 'r', 'right', 'hi', 'high', 'i', 'j', 'k', 'n', 'm', 'idx', 'mid', 'top', 'popped', 'width', 'w', 'dist', 'left_max', 'lmax', 'l_max', 'max_left', 'leftmax', 'lm', 'right_max', 'rmax', 'r_max', 'max_right', 'rightmax', 'rm', 'bounded_height', 'bounded_h', 'h', 'min_h', 'cur_h', 'curr_h'];
    const accName = detectAccumulatorVarName(
      frames,
      idx,
      ['water', 'total', 'trapped', 'ans', 'res', 'rain', 'total_water', 'volume', 'vol', 'area', 'result', 'output', 'count', 's'],
      excluded
    );

    const countedByCol = new Array(n).fill(0);
    const horizontalSlices = [];
    let lastDeltaEvent = null;
    let curStepDeltaEvent = null;

    const getPtrs = (f) => {
      const p = extractPrimitivesMap(f);
      const lObj = pickNamedNumber(p, ['l', 'left', 'lo', 'low', 'start']);
      const rObj = pickNamedNumber(p, ['r', 'right', 'hi', 'high', 'end']);
      const iObj = pickNamedNumber(p, ['i', 'idx', 'index', 'pos', 'curr', 'cur']);
      const lMaxObj = pickNamedNumber(p, ['left_max', 'lmax', 'l_max', 'max_left', 'leftmax', 'maxl', 'lm']);
      const rMaxObj = pickNamedNumber(p, ['right_max', 'rmax', 'r_max', 'max_right', 'rightmax', 'maxr', 'rm']);
      const stkObj = findNamedList(f, ['stack', 'stk', 'st', 's']);
      return { p, lObj, rObj, iObj, lMaxObj, rMaxObj, stk: stkObj ? stkObj.elements : null };
    };

    let lastMovedSide = null;
    let lastPoppedIdx = null;
    let lastPoppedStep = -99;

    for (let k = 1; k <= idx && k < frames.length; k++) {
      if (!accName) break;
      const pf = frames[k - 1];
      const cf = frames[k];
      const prevInfo = getPtrs(pf);
      const curInfo = getPtrs(cf);

      if (prevInfo.lObj && curInfo.lObj && curInfo.lObj.val !== prevInfo.lObj.val) lastMovedSide = 'l';
      if (prevInfo.rObj && curInfo.rObj && curInfo.rObj.val !== prevInfo.rObj.val) lastMovedSide = 'r';
      if (prevInfo.stk && curInfo.stk && curInfo.stk.length < prevInfo.stk.length) {
        lastPoppedIdx = prevInfo.stk[prevInfo.stk.length - 1];
        lastPoppedStep = k;
      }

      const prevAcc = prevInfo.p[accName];
      const curAcc = curInfo.p[accName];
      if (typeof prevAcc !== 'number' || typeof curAcc !== 'number') continue;
      const delta = curAcc - prevAcc;
      if (delta === 0) continue;

      const prevSrc = String(pf?.source || '').trim();
      const curSrc = String(cf?.source || '').trim();
      const srcHint = prevSrc || curSrc;

      // Detect monotonic stack horizontal water slice (even if stack.pop() ran a few lines earlier)
      let handledStack = false;
      const midVar = pickNamedNumber(curInfo.p, ['mid', 'top', 'popped', 'bottom', 'valley', 'bar']);
      const poppedIdx = lastPoppedStep >= k - 8 && Number.isInteger(lastPoppedIdx)
        ? lastPoppedIdx
        : (midVar && Number.isInteger(midVar.val) ? midVar.val : null);
      const hasStackNow = curInfo.stk && curInfo.stk.length > 0;
      const rightWall = curInfo.iObj ? curInfo.iObj.val : (prevInfo.iObj ? prevInfo.iObj.val : null);
      if (hasStackNow && poppedIdx !== null && poppedIdx >= 0 && poppedIdx < n && Number.isInteger(rightWall)) {
        const leftWall = curInfo.stk[curInfo.stk.length - 1];
        if (Number.isInteger(leftWall) && rightWall > leftWall + 1 && (lastPoppedStep >= k - 8 || srcHint.includes('*'))) {
          const spanW = rightWall - leftWall - 1;
          const sliceH = delta / spanW;
          const baseY = heights[poppedIdx];
          horizontalSlices.push({
            leftCol: leftWall + 1,
            rightCol: rightWall - 1,
            baseY,
            topY: baseY + sliceH,
            delta,
            spanW,
            sliceH,
            step: k,
            isCur: k === idx,
          });
          for (let c = leftWall + 1; c <= rightWall - 1; c++) {
            countedByCol[c] += sliceH;
          }
          const ev = { step: k, delta, cols: [leftWall + 1, rightWall - 1], isStack: true, expr: srcHint };
          lastDeltaEvent = ev;
          if (k === idx) curStepDeltaEvent = ev;
          handledStack = true;
        }
      }

      if (!handledStack) {
        // Check explicit bracket index in executed source line e.g. height[l], height[right], height[i]
        let targetCol = null;
        const idxMatch = srcHint.match(/\[\s*([A-Za-z_][A-Za-z0-9_]*)\s*\]/);
        if (idxMatch) {
          const varNm = idxMatch[1];
          const val = prevInfo.p[varNm] ?? curInfo.p[varNm];
          if (Number.isInteger(val) && val >= 0 && val < n) targetCol = val;
        }
        if (targetCol === null) {
          const lVal = prevInfo.lObj ? prevInfo.lObj.val : (curInfo.lObj ? curInfo.lObj.val : null);
          const rVal = prevInfo.rObj ? prevInfo.rObj.val : (curInfo.rObj ? curInfo.rObj.val : null);
          const iVal = prevInfo.iObj ? prevInfo.iObj.val : (curInfo.iObj ? curInfo.iObj.val : null);
          if (lVal !== null && rVal !== null) {
            if (lastMovedSide === 'l') targetCol = lVal;
            else if (lastMovedSide === 'r') targetCol = rVal;
            else if (prevInfo.lMaxObj && prevInfo.rMaxObj) {
              targetCol = prevInfo.lMaxObj.val <= prevInfo.rMaxObj.val ? lVal : rVal;
            } else {
              targetCol = lVal;
            }
          } else if (iVal !== null && iVal >= 0 && iVal < n) {
            targetCol = iVal;
          } else if (lVal !== null && lVal >= 0 && lVal < n) {
            targetCol = lVal;
          }
        }
        if (targetCol !== null && targetCol >= 0 && targetCol < n) {
          countedByCol[targetCol] += delta;
          const ev = { step: k, delta, col: targetCol, isStack: false, expr: srcHint };
          lastDeltaEvent = ev;
          if (k === idx) curStepDeltaEvent = ev;
        }
      }
    }

    const curInfo = getPtrs(frame);
    const curAccVal = accName && typeof curInfo.p[accName] === 'number' ? curInfo.p[accName] : null;
    const isReturn = frame?.event === 'return';
    const curL = curInfo.lObj && Number.isInteger(curInfo.lObj.val) ? curInfo.lObj.val : null;
    const curR = curInfo.rObj && Number.isInteger(curInfo.rObj.val) ? curInfo.rObj.val : null;
    const curI = curInfo.iObj && Number.isInteger(curInfo.iObj.val) ? curInfo.iObj.val : null;
    const curLMax = curInfo.lMaxObj ? curInfo.lMaxObj.val : null;
    const curRMax = curInfo.rMaxObj ? curInfo.rMaxObj.val : null;

    // Optional prefix/suffix array ceilings on heap
    const leftArrObj = findNamedList(frame, ['left_max', 'lmax', 'leftmax', 'prefix', 'prefix_max', 'max_left']);
    const rightArrObj = findNamedList(frame, ['right_max', 'rmax', 'rightmax', 'suffix', 'suffix_max', 'max_right']);

    // Identify overcounted, negative, and swept-past undercounted columns
    const usingStack = Boolean(curInfo.stk);
    const overCols = [];
    const underCols = [];
    const negCols = [];
    for (let c = 0; c < n; c++) {
      const cnt = Number(countedByCol[c].toFixed(2));
      const exp = expectedWater[c];
      if (cnt < -1e-6) {
        negCols.push({ col: c, counted: cnt, expected: exp });
      } else if (cnt > exp + 1e-6) {
        overCols.push({ col: c, counted: cnt, expected: exp, diff: Number((cnt - exp).toFixed(2)) });
      } else {
        const sweptPast = isReturn ||
          (!usingStack && curL !== null && curR !== null && (c < curL || c > curR)) ||
          (!usingStack && curL === null && curR === null && curI !== null && c < curI);
        if (sweptPast && cnt + 1e-6 < exp) {
          underCols.push({ col: c, counted: cnt, expected: exp, diff: Number((exp - cnt).toFixed(2)) });
        }
      }
    }

    const maxCountedTop = Math.max(
      maxBarH,
      ...heights.map((h, i) => h + Math.max(expectedWater[i], Math.max(0, countedByCol[i]))),
      curLMax ?? 0,
      curRMax ?? 0
    );
    const displayMaxH = Math.max(1, Math.ceil(maxCountedTop));

    const cell = Math.min(34, Math.max(22, Math.floor(420 / n)));
    const padL = 34;
    const padR = 26;
    const padT = 24;
    const padB = 40;
    const plotW = n * cell;
    const plotH = Math.min(132, Math.max(84, displayMaxH * Math.min(28, Math.floor(132 / displayMaxH))));
    const unitPx = plotH / displayMaxH;
    const W = padL + plotW + padR;
    const H = padT + plotH + padB;
    const baseY = padT + plotH;

    let svg = '';
    const yStep = displayMaxH <= 6 ? 1 : displayMaxH <= 14 ? 2 : Math.ceil(displayMaxH / 5);
    for (let v = 0; v <= displayMaxH; v += yStep) {
      const y = baseY - v * unitPx;
      svg +=
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-width="0.8" opacity="0.55"></line>` +
        `<text x="${padL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${v}</text>`;
    }

    const activeCols = new Set();
    if (curStepDeltaEvent) {
      if (curStepDeltaEvent.isStack) {
        for (let c = curStepDeltaEvent.cols[0]; c <= curStepDeltaEvent.cols[1]; c++) activeCols.add(c);
      } else if (Number.isInteger(curStepDeltaEvent.col)) {
        activeCols.add(curStepDeltaEvent.col);
      }
    }

    // Draw elevation bars, expected ghost outline, counted water, overcount/undercount blocks
    for (let i = 0; i < n; i++) {
      const x = padL + i * cell;
      const barH = heights[i] * unitPx;
      const barTopY = baseY - barH;
      const isPtrCol = i === curL || i === curR || i === curI;
      const onStack = curInfo.stk && curInfo.stk.includes(i);

      if (barH > 0) {
        svg += `<rect x="${x + 1.5}" y="${barTopY.toFixed(1)}" width="${cell - 3}" height="${barH.toFixed(1)}" fill="${isPtrCol ? 'var(--fg)' : 'var(--fg)'}" opacity="${isPtrCol ? '0.92' : '0.72'}" stroke="${onStack ? 'var(--warn)' : 'none'}" stroke-width="${onStack ? '1.8' : '0'}" rx="2"></rect>`;
      }

      // Subtle dashed expected water silhouette
      const expW = expectedWater[i];
      if (expW > 0) {
        const expH = expW * unitPx;
        svg += `<rect x="${x + 2}" y="${(barTopY - expH).toFixed(1)}" width="${cell - 4}" height="${expH.toFixed(1)}" fill="rgba(2, 132, 199, 0.06)" stroke="var(--accent)" stroke-opacity="0.38" stroke-width="1" stroke-dasharray="3 2" rx="1.5"></rect>`;
      }

      // Your code's counted water
      const cnt = countedByCol[i];
      const isJustAdded = activeCols.has(i);
      if (cnt > 1e-6) {
        const okPart = Math.min(cnt, expW);
        const overPart = Math.max(0, cnt - expW);
        if (okPart > 1e-6) {
          const okH = okPart * unitPx;
          svg += `<rect x="${x + 1.5}" y="${(barTopY - okH).toFixed(1)}" width="${cell - 3}" height="${okH.toFixed(1)}" fill="${isJustAdded ? 'rgba(21, 128, 61, 0.34)' : 'rgba(2, 132, 199, 0.36)'}" stroke="${isJustAdded ? 'var(--success)' : 'var(--accent)'}" stroke-width="${isJustAdded ? '1.8' : '1.1'}" rx="1.5"></rect>`;
        }
        if (overPart > 1e-6) {
          const okH = okPart * unitPx;
          const ovH = overPart * unitPx;
          const ovY = barTopY - okH - ovH;
          const lblY = ovH >= 14 ? ovY + ovH / 2 + 3 : Math.max(11, ovY - 4);
          svg +=
            `<rect x="${x + 1.5}" y="${ovY.toFixed(1)}" width="${cell - 3}" height="${ovH.toFixed(1)}" fill="rgba(220, 38, 38, 0.34)" stroke="var(--danger, #dc2626)" stroke-width="1.6" rx="1.5"></rect>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="750" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">+${Number(overPart.toFixed(1))}</text>`;
        }
      } else if (cnt < -1e-6) {
        svg +=
          `<rect x="${x + 1.5}" y="${Math.max(padT, barTopY - 14).toFixed(1)}" width="${cell - 3}" height="14" fill="rgba(220, 38, 38, 0.28)" stroke="var(--danger, #dc2626)" stroke-width="1.5" stroke-dasharray="2 2" rx="2"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${Math.max(11, barTopY - 17).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">${Number(cnt.toFixed(1))}</text>`;
      }

      // Highlight swept-past undercounted gap in amber
      const underHit = underCols.find((u) => u.col === i);
      if (underHit) {
        const startH = Math.max(0, cnt) * unitPx;
        const gapH = underHit.diff * unitPx;
        const gapY = barTopY - startH - gapH;
        const lblY = gapH >= 14 ? gapY + gapH / 2 + 3 : Math.max(11, gapY - 4);
        svg +=
          `<rect x="${x + 2}" y="${gapY.toFixed(1)}" width="${cell - 4}" height="${gapH.toFixed(1)}" fill="rgba(217, 119, 6, 0.22)" stroke="var(--warn, #d97706)" stroke-width="1.4" stroke-dasharray="3 2" rx="1.5"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="750" fill="var(--warn, #b45309)" font-family="var(--font-mono)">-${underHit.diff}</text>`;
      }

      // Floating +delta pill on current step
      if (isJustAdded && curStepDeltaEvent && !curStepDeltaEvent.isStack && curStepDeltaEvent.delta > 0 && cnt <= expW + 1e-6) {
        const topPx = barTopY - Math.max(0, cnt) * unitPx;
        svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${Math.max(12, topPx - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="750" fill="var(--success)" font-family="var(--font-mono)">+${curStepDeltaEvent.delta}</text>`;
      }

      // X-axis index
      svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isPtrCol ? '700' : '400'}" fill="${isPtrCol ? 'var(--fg)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${i}</text>`;

      // Pointer pills beneath X-axis
      const ptrTags = [];
      if (curL === i) ptrTags.push({ txt: curInfo.lObj.name, col: 'var(--accent)' });
      if (curR === i) ptrTags.push({ txt: curInfo.rObj.name, col: 'var(--danger, #dc2626)' });
      if (curI === i && curI !== curL && curI !== curR) ptrTags.push({ txt: curInfo.iObj.name, col: 'var(--violet, #7c3aed)' });
      if (ptrTags.length) {
        const tagText = ptrTags.map((t) => t.txt).join(',');
        const tagCol = ptrTags[0].col;
        const pw = Math.max(16, tagText.length * 6.5 + 8);
        svg +=
          `<rect x="${(x + cell / 2 - pw / 2).toFixed(1)}" y="${(baseY + 18).toFixed(1)}" width="${pw.toFixed(1)}" height="15" rx="4" fill="var(--surface)" stroke="${tagCol}" stroke-width="1.2"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${(baseY + 28.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${tagCol}" font-family="var(--font-mono)">${esc(tagText)}</text>`;
      }
    }

    // Horizontal slice callout for monotonic stack active step
    const activeSlice = horizontalSlices.find((s) => s.isCur);
    if (activeSlice) {
      const sx1 = padL + activeSlice.leftCol * cell + 2;
      const sx2 = padL + (activeSlice.rightCol + 1) * cell - 2;
      const syTop = baseY - activeSlice.topY * unitPx;
      const sh = Math.max(4, (activeSlice.topY - activeSlice.baseY) * unitPx);
      svg +=
        `<rect x="${sx1.toFixed(1)}" y="${syTop.toFixed(1)}" width="${Math.max(4, sx2 - sx1).toFixed(1)}" height="${sh.toFixed(1)}" fill="rgba(21, 128, 61, 0.28)" stroke="var(--success)" stroke-width="2" rx="2"></rect>` +
        `<text x="${((sx1 + sx2) / 2).toFixed(1)}" y="${Math.max(12, syTop - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="750" fill="var(--success)" font-family="var(--font-mono)">${activeSlice.spanW} x ${Number(activeSlice.sliceH.toFixed(1))} = +${activeSlice.delta}</text>`;
    }

    // Live left_max and right_max horizontal ceiling lines
    if (curLMax !== null && curL !== null && curL >= 0 && curL < n) {
      const ly = baseY - curLMax * unitPx;
      const lx2 = padL + (curL + 1) * cell;
      svg +=
        `<line x1="${padL}" y1="${ly.toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="4 3"></line>` +
        `<text x="${(padL + 4).toFixed(1)}" y="${Math.max(11, ly - 4).toFixed(1)}" font-size="8.5" font-weight="700" fill="var(--accent)" stroke="var(--bg-subtle)" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke" font-family="var(--font-mono)">${esc(curInfo.lMaxObj.name)}=${curLMax}</text>`;
    }
    if (curRMax !== null && curR !== null && curR >= 0 && curR < n) {
      const ry = baseY - curRMax * unitPx;
      const rx1 = padL + curR * cell;
      svg +=
        `<line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="var(--danger, #dc2626)" stroke-width="1.6" stroke-dasharray="4 3"></line>` +
        `<text x="${(padL + plotW - 4).toFixed(1)}" y="${Math.max(11, ry - 4).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="700" fill="var(--danger, #dc2626)" stroke="var(--bg-subtle)" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke" font-family="var(--font-mono)">${esc(curInfo.rMaxObj.name)}=${curRMax}</text>`;
    }

    // Optional prefix/suffix array step overlays
    if (leftArrObj && leftArrObj.elements.length === n) {
      const pts = leftArrObj.elements.map((v, i) => `${(padL + (i + 0.5) * cell).toFixed(1)},${(baseY - Math.min(displayMaxH, Math.max(0, v)) * unitPx).toFixed(1)}`).join(' ');
      svg += `<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.8"></polyline>`;
    }
    if (rightArrObj && rightArrObj.elements.length === n) {
      const pts = rightArrObj.elements.map((v, i) => `${(padL + (i + 0.5) * cell).toFixed(1)},${(baseY - Math.min(displayMaxH, Math.max(0, v)) * unitPx).toFixed(1)}`).join(' ');
      svg += `<polyline points="${pts}" fill="none" stroke="var(--danger, #dc2626)" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.8"></polyline>`;
    }

    svg +=
      `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${baseY}" x2="${padL + plotW}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;

    // Build diagnostic status text
    let diagCls = '';
    let diagMsg = 'Step through your code to watch each column fill with trapped water.';
    if (negCols.length) {
      diagCls = 'is-danger';
      const nc = negCols[0];
      diagMsg = `Negative water (${nc.counted}) added at col ${nc.col}: update left_max/right_max before subtracting height[${nc.col}].`;
    } else if (overCols.length) {
      diagCls = 'is-danger';
      if (overCols.length === 1) {
        const oc = overCols[0];
        diagMsg = `Overcount at col ${oc.col}: your code counted ${oc.counted}, expected ${oc.expected} (+${oc.diff} extra).`;
      } else {
        const totalExtra = Number(overCols.reduce((acc, o) => acc + o.diff, 0).toFixed(1));
        const colList = overCols.map((o) => o.col).join(', ');
        diagMsg = `Overcounted by +${totalExtra} across ${overCols.length} cols (${colList}): your water is ${curAccVal !== null ? curAccVal : '?'}, expected ${expectedTotal}.`;
      }
    } else if (isReturn && curAccVal !== null && curAccVal !== expectedTotal) {
      diagCls = curAccVal > expectedTotal ? 'is-danger' : 'is-warn';
      const gap = curAccVal - expectedTotal;
      const detail = underCols.length ? ` Missed col(s): ${underCols.map((u) => `${u.col} (-${u.diff})`).join(', ')}.` : '';
      diagMsg = `${gap > 0 ? 'Overcounted' : 'Undercounted'} by ${Math.abs(gap)} (returned ${curAccVal}, expected ${expectedTotal}).${detail}`;
    } else if (underCols.length) {
      diagCls = 'is-warn';
      if (underCols.length === 1) {
        const uc = underCols[0];
        diagMsg = `Undercount at col ${uc.col}: swept past with ${uc.counted}, expected ${uc.expected} (missed ${uc.diff}).`;
      } else {
        diagMsg = `Undercounted across ${underCols.length} cols: ${underCols.map((u) => `col ${u.col} (-${u.diff})`).join(', ')}.`;
      }
    } else if (curStepDeltaEvent) {
      diagCls = 'is-ok';
      if (curStepDeltaEvent.isStack) {
        diagMsg = `Added +${curStepDeltaEvent.delta} across cols ${curStepDeltaEvent.cols[0]}..${curStepDeltaEvent.cols[1]} (${curStepDeltaEvent.expr || 'stack pop'}).`;
      } else {
        const c = curStepDeltaEvent.col;
        diagMsg = `Added +${curStepDeltaEvent.delta} at col ${c} (col total ${Number(countedByCol[c].toFixed(1))} vs expected ${expectedWater[c]}).`;
      }
    } else if (isReturn && curAccVal === expectedTotal) {
      diagCls = 'is-ok';
      diagMsg = `Exact match: your code counted all ${expectedTotal} units of trapped rain water.`;
    } else if (lastDeltaEvent) {
      diagMsg = lastDeltaEvent.isStack
        ? `Last water added: +${lastDeltaEvent.delta} across cols ${lastDeltaEvent.cols[0]}..${lastDeltaEvent.cols[1]} at step ${lastDeltaEvent.step + 1}.`
        : `Last water added: +${lastDeltaEvent.delta} at col ${lastDeltaEvent.col} (step ${lastDeltaEvent.step + 1}).`;
    }

    const totalPillColor =
      curAccVal !== null && curAccVal > expectedTotal
        ? 'color:var(--danger); border-color:var(--danger);'
        : isReturn && curAccVal === expectedTotal
        ? 'color:var(--success); border-color:var(--success);'
        : '';

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Trapping Rain Water Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      (curAccVal !== null ? `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px; ${totalPillColor}">Your ${esc(accName)}: ${curAccVal}</span>` : '') +
      `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px;">Expected: ${expectedTotal}</span>` +
      (curLMax !== null ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">lMax=${curLMax}</span>` : '') +
      (curRMax !== null ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--danger);">rMax=${curRMax}</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 540)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live trapping rain water execution state">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar ${diagCls}">` +
      `<span>${esc(diagMsg)}</span>` +
      `<span class="pt-live-legend">` +
      `<span><span class="pt-live-dot" style="background:rgba(2,132,199,0.45); border:1px solid var(--accent);"></span>Counted</span>` +
      `<span><span class="pt-live-dot" style="background:rgba(220,38,38,0.42); border:1px solid var(--danger);"></span>Overcount</span>` +
      `<span><span class="pt-live-dot" style="background:rgba(217,119,6,0.28); border:1px dashed var(--warn);"></span>Missed</span>` +
      `</span>` +
      `</div>`
    );
  }

  function renderLiveContainerWaterHtml(heights, frame, history) {
    const n = heights.length;
    const maxH = Math.max(1, ...heights);
    // Compute expected optimal area
    let optArea = 0;
    {
      let tl = 0, tr = n - 1;
      while (tl < tr) {
        optArea = Math.max(optArea, Math.min(heights[tl], heights[tr]) * (tr - tl));
        if (heights[tl] < heights[tr]) tl++;
        else tr--;
      }
    }

    const prims = extractPrimitivesMap(frame);
    const lObj = pickNamedNumber(prims, ['l', 'left', 'lo', 'low', 'i', 'start']);
    const rObj = pickNamedNumber(prims, ['r', 'right', 'hi', 'high', 'j', 'end']);
    const curL = lObj && Number.isInteger(lObj.val) && lObj.val >= 0 && lObj.val < n ? lObj.val : null;
    const curR = rObj && Number.isInteger(rObj.val) && rObj.val >= 0 && rObj.val < n ? rObj.val : null;

    const curAreaObj = pickNamedNumber(prims, ['area', 'curr_area', 'cur_area', 'curr_vol', 'cur_vol', 'vol', 'water', 't', 'curr', 'cur']);
    const bestObj = pickNamedNumber(prims, ['max_area', 'max_vol', 'maxarea', 'ans', 'res', 'best', 'max_water', 'result', 'output']);

    // Track best seen container [bestL, bestR] across frames 0..idx
    const { frames, idx } = history;
    let bestSeen = null;
    for (let k = 0; k <= idx && k < frames.length; k++) {
      const fp = extractPrimitivesMap(frames[k]);
      const fl = pickNamedNumber(fp, ['l', 'left', 'lo', 'low', 'i', 'start']);
      const fr = pickNamedNumber(fp, ['r', 'right', 'hi', 'high', 'j', 'end']);
      if (fl && fr && Number.isInteger(fl.val) && Number.isInteger(fr.val) && fl.val >= 0 && fr.val < n && fl.val < fr.val) {
        const a = Math.min(heights[fl.val], heights[fr.val]) * (fr.val - fl.val);
        if (!bestSeen || a > bestSeen.area) {
          bestSeen = { l: fl.val, r: fr.val, area: a, h: Math.min(heights[fl.val], heights[fr.val]) };
        }
      }
    }

    const W = 420, H = 186, padL = 34, padR = 20, padT = 20, padB = 38, innerPadL = 16;
    const plotW = W - padL - innerPadL - padR;
    const plotH = H - padT - padB;
    const xOf = (i) => padL + innerPadL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const yOf = (v) => padT + plotH - (v / maxH) * plotH;
    const baseY = yOf(0);

    let svg = '';
    const stepTick = maxH <= 5 ? 1 : Math.ceil(maxH / 4);
    for (let v = 0; v <= maxH; v += stepTick) {
      const y = yOf(v);
      svg +=
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-width="0.9" opacity="0.6"></line>` +
        `<text x="${padL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${v}</text>`;
    }

    // Best seen container outline in subtle green dashed
    if (bestSeen) {
      const bx1 = xOf(bestSeen.l), bx2 = xOf(bestSeen.r), by = yOf(bestSeen.h);
      svg += `<rect x="${bx1.toFixed(1)}" y="${by.toFixed(1)}" width="${Math.max(0, bx2 - bx1).toFixed(1)}" height="${Math.max(0, baseY - by).toFixed(1)}" fill="none" stroke="var(--success)" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.7" rx="2"></rect>`;
    }

    // Current container shaded area
    let trueCurArea = null;
    let curW = 0;
    let curWaterH = 0;
    if (curL !== null && curR !== null && curL < curR) {
      curW = curR - curL;
      curWaterH = Math.min(heights[curL], heights[curR]);
      trueCurArea = curW * curWaterH;
      const wx1 = xOf(curL), wx2 = xOf(curR), wy = yOf(curWaterH);
      svg +=
        `<rect x="${wx1.toFixed(1)}" y="${wy.toFixed(1)}" width="${Math.max(0, wx2 - wx1).toFixed(1)}" height="${Math.max(0, baseY - wy).toFixed(1)}" fill="rgba(2, 132, 199, 0.24)" rx="2"></rect>` +
        `<line x1="${wx1.toFixed(1)}" y1="${wy.toFixed(1)}" x2="${wx2.toFixed(1)}" y2="${wy.toFixed(1)}" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="4 3"></line>`;
    }

    // Vertical lines + pointer badges
    for (let i = 0; i < n; i++) {
      const x = xOf(i), y = yOf(heights[i]);
      const isL = i === curL, isR = i === curR;
      const isWall = isL || isR;
      const col = isWall ? 'var(--danger, #dc2626)' : 'var(--fg)';
      svg +=
        `<line x1="${x.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="${isWall ? '4.5' : '2.8'}" stroke-linecap="round" opacity="${isWall ? '1' : '0.68'}"></line>` +
        `<text x="${x.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isWall ? '700' : '500'}" fill="${isWall ? col : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${heights[i]}</text>` +
        `<text x="${x.toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isWall ? '700' : '400'}" fill="${isWall ? col : 'var(--fg-muted)'}" font-family="var(--font-mono)">${i}</text>`;
      if (isL || isR) {
        const lbl = isL && isR ? `${lObj.name},${rObj.name}` : isL ? lObj.name : rObj.name;
        const pw = Math.max(16, lbl.length * 6.5 + 8);
        svg +=
          `<rect x="${(x - pw / 2).toFixed(1)}" y="${(baseY + 18).toFixed(1)}" width="${pw.toFixed(1)}" height="14" rx="4" fill="var(--surface)" stroke="var(--danger, #dc2626)" stroke-width="1.2"></rect>` +
          `<text x="${x.toFixed(1)}" y="${(baseY + 28).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">${esc(lbl)}</text>`;
      }
    }

    if (trueCurArea !== null) {
      const wx1 = xOf(curL), wx2 = xOf(curR), wy = yOf(curWaterH);
      const pillTxt = `${curW} x ${curWaterH} = ${trueCurArea}`;
      const badgeW = Math.max(66, Math.round(pillTxt.length * 6.8 + 18));
      const bx = Math.max(padL + 4, Math.min(W - padR - badgeW - 4, (wx1 + wx2) / 2 - badgeW / 2));
      const by = Math.min(baseY - 10, Math.max(padT + 14, wy + Math.min(22, Math.max(14, (baseY - wy) * 0.4))));
      svg +=
        `<rect x="${bx.toFixed(1)}" y="${(by - 13).toFixed(1)}" width="${badgeW}" height="20" rx="5" fill="var(--surface)" fill-opacity="0.96" stroke="var(--accent)" stroke-width="1.1"></rect>` +
        `<text x="${(bx + badgeW / 2).toFixed(1)}" y="${by.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${pillTxt}</text>`;
    }

    svg +=
      `<line x1="${padL}" y1="${padT - 4}" x2="${padL}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR + 4}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;

    let diagCls = '';
    let diagMsg = 'Step through your pointers to compare each container area against your running best.';
    const isReturn = frame?.event === 'return';
    const prevPrims = idx > 0 ? extractPrimitivesMap(frames[idx - 1]) : {};
    const curAreaChanged = curAreaObj && prevPrims[curAreaObj.name] !== curAreaObj.val;
    if (curAreaObj && curAreaChanged && trueCurArea !== null && curAreaObj.val !== trueCurArea) {
      diagCls = curAreaObj.val > trueCurArea ? 'is-danger' : 'is-warn';
      diagMsg = `Area mismatch: your ${curAreaObj.name} = ${curAreaObj.val}, true container [${curL}..${curR}] is ${curW} x ${curWaterH} = ${trueCurArea} (check width or min height).`;
    } else if (trueCurArea !== null) {
      diagMsg = `Container [${curL}..${curR}]: width ${curW} x min(${heights[curL]}, ${heights[curR]}) = ${trueCurArea}${bestObj ? ` (your ${bestObj.name} = ${bestObj.val})` : ''}.`;
    }
    if (isReturn && bestObj) {
      if (bestObj.val === optArea) {
        diagCls = 'is-ok';
        diagMsg = `Exact match: returned maximum container area ${optArea}.`;
      } else {
        diagCls = bestObj.val > optArea ? 'is-danger' : 'is-warn';
        diagMsg = `${bestObj.val > optArea ? 'Overcounted' : 'Undercounted'}: returned ${bestObj.val}, expected ${optArea}. Check pointer movement (always move the shorter wall).`;
      }
    }

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Container Area Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      (bestObj ? `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px;">Your ${esc(bestObj.name)}: ${bestObj.val}</span>` : '') +
      `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px;">Expected: ${optArea}</span>` +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live container area step">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar ${diagCls}">` +
      `<span>${esc(diagMsg)}</span>` +
      `<span class="pt-live-legend">` +
      `<span><span class="pt-live-dot" style="background:rgba(2,132,199,0.35); border:1px solid var(--accent);"></span>Active</span>` +
      `<span><span class="pt-live-dot" style="border:1px dashed var(--success);"></span>Best seen</span>` +
      `</span>` +
      `</div>`
    );
  }

  function renderLiveHistogramHtml(heights, frame) {
    const n = heights.length;
    const maxH = Math.max(1, ...heights);
    let optArea = 0;
    for (let i = 0; i < n; i++) {
      let mh = heights[i];
      for (let j = i; j < n; j++) {
        mh = Math.min(mh, heights[j]);
        optArea = Math.max(optArea, mh * (j - i + 1));
      }
    }

    const prims = extractPrimitivesMap(frame);
    const stkObj = findNamedList(frame, ['stack', 'stk', 'st']);
    const leftArr = findNamedList(frame, ['left', 'prev_smaller', 'left_bound']);
    const rightArr = findNamedList(frame, ['right', 'next_smaller', 'right_bound']);
    const iObj = pickNamedNumber(prims, ['i', 'idx', 'index', 'pos']);
    const curI = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
    const bestObj = pickNamedNumber(prims, ['max_area', 'maxarea', 'ans', 'res', 'best', 'area']);
    const hObj = pickNamedNumber(prims, ['h', 'height', 'bar_h', 'cur_h']);
    const wObj = pickNamedNumber(prims, ['w', 'width']);

    // Infer active rectangle bounds if available (avoid uninitialised pass-1 bounds)
    let rectSpan = null;
    if (leftArr && rightArr && curI !== null && leftArr.elements.length === n && rightArr.elements.length === n) {
      const lB = leftArr.elements[curI];
      const rB = rightArr.elements[curI];
      if (Number.isInteger(lB) && Number.isInteger(rB) && rB > lB + 1) {
        const spanL = Math.max(0, lB + 1);
        const spanR = Math.min(n - 1, rB - 1);
        const validBars = heights.slice(spanL, spanR + 1).every((v) => v >= heights[curI]);
        if (bestObj !== null || validBars) {
          rectSpan = { l: spanL, r: spanR, h: heights[curI] };
        }
      }
    } else if (hObj && wObj && curI !== null && wObj.val >= 1 && hObj.val > 0) {
      const rIdx = Math.min(n - 1, curI - 1);
      const lIdx = Math.max(0, rIdx - wObj.val + 1);
      rectSpan = { l: lIdx, r: rIdx, h: hObj.val };
    }

    const barW = Math.min(44, Math.max(24, Math.floor(360 / n)));
    const padL = 32, padT = 22, padB = 34, plotH = 114;
    const W = padL + n * barW + 20;
    const H = padT + plotH + padB;
    const baseY = padT + plotH;
    const hPx = (v) => (v / maxH) * plotH;
    const stackSet = new Set(stkObj ? stkObj.elements : []);

    let svg = '';
    for (let i = 0; i < n; i++) {
      const x = padL + i * barW;
      const bh = hPx(heights[i]);
      const inStk = stackSet.has(i);
      const isCur = i === curI;
      svg +=
        `<rect x="${x + 2}" y="${(baseY - bh).toFixed(1)}" width="${barW - 4}" height="${bh.toFixed(1)}" fill="${inStk ? 'rgba(217, 119, 6, 0.16)' : 'var(--surface-2)'}" stroke="${isCur ? 'var(--accent)' : inStk ? 'var(--warn, #d97706)' : 'var(--border-col)'}" stroke-width="${isCur || inStk ? '1.8' : '1.1'}" rx="2"></rect>` +
        `<text x="${(x + barW / 2).toFixed(1)}" y="${(baseY - bh - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="var(--fg-secondary)" font-family="var(--font-mono)">${heights[i]}</text>` +
        `<text x="${(x + barW / 2).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isCur ? '700' : '400'}" fill="${isCur ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${i}</text>`;
      if (isCur) {
        svg += `<text x="${(x + barW / 2).toFixed(1)}" y="${(baseY + 26).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(iObj.name)}</text>`;
      }
    }

    if (rectSpan) {
      const rx = padL + rectSpan.l * barW + 2;
      const rw = (rectSpan.r - rectSpan.l + 1) * barW - 4;
      const rh = hPx(rectSpan.h);
      const ry = baseY - rh;
      const area = (rectSpan.r - rectSpan.l + 1) * rectSpan.h;
      svg +=
        `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${Math.max(4, rw).toFixed(1)}" height="${rh.toFixed(1)}" fill="rgba(2, 132, 199, 0.28)" stroke="var(--accent)" stroke-width="2" rx="2"></rect>` +
        `<text x="${(rx + rw / 2).toFixed(1)}" y="${(ry + rh / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="750" fill="var(--accent)" font-family="var(--font-mono)">${area}</text>`;
    }
    svg += `<line x1="${padL}" y1="${baseY}" x2="${padL + n * barW}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;

    const stkDesc = stkObj ? `Monotonic stack indices: [${stkObj.elements.join(', ')}]` : 'Scanning histogram bars';
    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Histogram Area Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      (bestObj ? `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px;">Your ${esc(bestObj.name)}: ${bestObj.val}</span>` : '') +
      `<span class="stat-pill tabular" style="font-size:10.5px; padding:1px 7px;">Expected: ${optArea}</span>` +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 500)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live histogram rectangle state">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar"><span>${esc(stkDesc)}</span><span class="pt-live-legend"><span><span class="pt-live-dot" style="background:rgba(217,119,6,0.22); border:1px solid var(--warn);"></span>On stack</span><span><span class="pt-live-dot" style="background:rgba(2,132,199,0.32); border:1px solid var(--accent);"></span>Active rectangle</span></span></div>`
    );
  }

  function renderLiveStockHtml(prices, frame) {
    const n = prices.length;
    const minP = Math.min(0, ...prices), maxP = Math.max(1, ...prices);
    const span = Math.max(1, maxP - minP);
    const prims = extractPrimitivesMap(frame);
    const iObj = pickNamedNumber(prims, ['i', 'day', 'r', 'right', 'idx']);
    const lObj = pickNamedNumber(prims, ['l', 'left', 'buy', 'min_idx']);
    const minPriceObj = pickNamedNumber(prims, ['min_price', 'min_p', 'lowest', 'buy_price', 'minprice']);
    const profObj = pickNamedNumber(prims, ['max_profit', 'profit', 'ans', 'res', 'best', 'maxprofit']);
    const curI = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
    const curL = lObj && Number.isInteger(lObj.val) && lObj.val >= 0 && lObj.val < n ? lObj.val : null;

    const W = 400, H = 136, padL = 32, padR = 20, padT = 20, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const yOf = (v) => padT + plotH - ((v - minP) / span) * plotH;

    let svg = '';
    if (minPriceObj && minPriceObj.val >= minP && minPriceObj.val <= maxP) {
      const my = yOf(minPriceObj.val);
      svg +=
        `<line x1="${padL}" y1="${my.toFixed(1)}" x2="${W - padR}" y2="${my.toFixed(1)}" stroke="var(--success)" stroke-width="1.3" stroke-dasharray="4 3"></line>` +
        `<text x="${W - padR}" y="${Math.max(11, my - 4).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="650" fill="var(--success)" font-family="var(--font-mono)">${esc(minPriceObj.name)}=${minPriceObj.val}</text>`;
    }
    const poly = prices.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    svg += `<polyline points="${poly}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"></polyline>`;
    prices.forEach((v, i) => {
      const cx = xOf(i), cy = yOf(v);
      const isCur = i === curI, isBuy = i === curL;
      const col = isCur ? 'var(--accent)' : isBuy ? 'var(--success)' : 'var(--fg-muted)';
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isCur || isBuy ? 4.8 : 3.2}" fill="${isCur || isBuy ? col : 'var(--surface)'}" stroke="${col}" stroke-width="1.6"></circle>` +
        `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isCur || isBuy ? '700' : '500'}" fill="${isCur || isBuy ? col : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${v}</text>` +
        `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">d${i + 1}</text>`;
    });

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Stock Price Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      (minPriceObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${esc(minPriceObj.name)}=${minPriceObj.val}</span>` : '') +
      (profObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">${esc(profObj.name)}=${profObj.val}</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live stock price execution state">${svg}</svg>` +
      `</div>`
    );
  }

  function renderLiveArrayWindowHtml(arrInfo, frame) {
    const arr = arrInfo.elements;
    const n = arr.length;
    const prims = extractPrimitivesMap(frame);
    const lObj = pickNamedNumber(prims, ['l', 'left', 'lo', 'low', 'start', 'slow']);
    const rObj = pickNamedNumber(prims, ['r', 'right', 'hi', 'high', 'end', 'fast']);
    const midObj = pickNamedNumber(prims, ['mid', 'm', 'pivot']);
    const iObj = pickNamedNumber(prims, ['i', 'idx', 'curr']);
    const jObj = pickNamedNumber(prims, ['j']);
    const metricObj = pickNamedNumber(prims, ['ans', 'res', 'best', 'max_sum', 'curr_sum', 'window_sum', 'cur_sum', 'total', 'max_len', 'min_len']);

    const lVal = lObj && Number.isInteger(lObj.val) && lObj.val >= 0 && lObj.val < n ? lObj.val : null;
    const rVal = rObj && Number.isInteger(rObj.val) && rObj.val >= 0 && rObj.val < n ? rObj.val : null;
    const midVal = midObj && Number.isInteger(midObj.val) && midObj.val >= 0 && midObj.val < n ? midObj.val : null;
    const iVal = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
    const jVal = jObj && Number.isInteger(jObj.val) && jObj.val >= 0 && jObj.val < n ? jObj.val : null;

    const minV = Math.min(0, ...arr), maxV = Math.max(1, ...arr);
    const span = Math.max(1, maxV - minV);
    const cell = Math.min(40, Math.max(24, Math.floor(420 / n)));
    const padL = 18, padR = 18, padT = 20, padB = 36, plotH = 82;
    const W = padL + n * cell + padR;
    const H = padT + plotH + padB;
    const baseY = padT + plotH - ((0 - minV) / span) * plotH;

    let svg = '';
    if (lVal !== null && rVal !== null && lVal <= rVal) {
      const wx = padL + lVal * cell;
      const ww = (rVal - lVal + 1) * cell;
      svg += `<rect x="${wx}" y="${padT - 4}" width="${ww}" height="${plotH + 8}" rx="5" fill="rgba(2, 132, 199, 0.10)" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="3 2"></rect>`;
    }

    for (let i = 0; i < n; i++) {
      const x = padL + i * cell;
      const v = arr[i];
      const vY = padT + plotH - ((v - minV) / span) * plotH;
      const bh = Math.max(3, Math.abs(baseY - vY));
      const by = v >= 0 ? vY : baseY;
      const inWin = lVal !== null && rVal !== null && i >= lVal && i <= rVal;
      const isMid = i === midVal;
      const fill = isMid ? 'rgba(217, 119, 6, 0.30)' : inWin ? 'rgba(2, 132, 199, 0.28)' : 'var(--surface-2)';
      const stroke = isMid ? 'var(--warn, #d97706)' : inWin ? 'var(--accent)' : 'var(--border-col)';
      svg +=
        `<rect x="${x + 2.5}" y="${by.toFixed(1)}" width="${cell - 5}" height="${bh.toFixed(1)}" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="1.3"></rect>` +
        `<text x="${(x + cell / 2).toFixed(1)}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${inWin || isMid ? '700' : '500'}" fill="var(--fg)" font-family="var(--font-mono)">${v}</text>` +
        `<text x="${(x + cell / 2).toFixed(1)}" y="${(padT + plotH + 14).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${i}</text>`;

      const tags = [];
      if (lVal === i) tags.push(lObj.name);
      if (midVal === i) tags.push(midObj.name);
      if (rVal === i) tags.push(rObj.name);
      if (iVal === i && iVal !== lVal && iVal !== rVal && iVal !== midVal) tags.push(iObj.name);
      if (jVal === i && jVal !== lVal && jVal !== rVal && jVal !== midVal && jVal !== iVal) tags.push(jObj.name);
      if (tags.length) {
        const txt = tags.join(',');
        svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${(padT + plotH + 27).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${isMid ? 'var(--warn)' : 'var(--accent)'}" font-family="var(--font-mono)">${esc(txt)}</text>`;
      }
    }

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Array &amp; Pointer Visualiser: <code>${esc(arrInfo.name || 'nums')}</code></span>` +
      `<div class="pt-rich-meta-pills">` +
      (lVal !== null && rVal !== null && lVal <= rVal ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">Window [${lVal}..${rVal}] (len ${rVal - lVal + 1})</span>` : '') +
      (metricObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">${esc(metricObj.name)}=${metricObj.val}</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 520)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live array pointer window state">${svg}</svg>` +
      `</div>`
    );
  }

  function buildContextFrame(frame) {
    if (!frame || !Array.isArray(frame.callFrames) || frame.callFrames.length <= 1) return frame;
    const mergedVars = [...(frame.frameVars || [])];
    const seen = new Set(mergedVars.map((v) => String(v.name || '')));
    // Pull non-shadowed vars from outer frames (e.g. during <genexpr>, cross(), find(), _add())
    for (let k = frame.callFrames.length - 2; k >= 0; k--) {
      for (const v of frame.callFrames[k]?.vars || []) {
        const nm = String(v.name || '');
        if (nm && !seen.has(nm)) {
          seen.add(nm);
          mergedVars.push(v);
        }
      }
    }
    return { ...frame, frameVars: mergedVars };
  }

  function findNamedAnyList(frame, names) {
    const objs = frame?.heapObjects || [];
    const refLabels = buildRefLabelsMap(frame);
    const want = new Set(names.map((s) => s.toLowerCase()));
    for (const o of objs) {
      if (!['list', 'deque', 'tuple'].includes(o.type) || !Array.isArray(o.elements)) continue;
      const labels = refLabels.get(o.id) || [];
      if (labels.some((l) => want.has(l.toLowerCase()))) {
        return { id: o.id, name: labels[0] || '', labels, type: o.type, elements: o.elements };
      }
    }
    return null;
  }

  function findNamedDict(frame, names) {
    const objs = frame?.heapObjects || [];
    const refLabels = buildRefLabelsMap(frame);
    const want = new Set(names.map((s) => s.toLowerCase()));
    for (const o of objs) {
      if (o.type !== 'dict' || !Array.isArray(o.entries)) continue;
      const labels = refLabels.get(o.id) || [];
      if (labels.some((l) => want.has(l.toLowerCase()))) {
        return { id: o.id, name: labels[0] || '', labels, entries: o.entries };
      }
    }
    return null;
  }

  function findNamedString(frame, names) {
    const want = names.map((s) => s.toLowerCase());
    const vars = frame?.frameVars || [];
    for (const target of want) {
      for (const v of vars) {
        if (v.kind === 'primitive' && v.type === 'str' && typeof v.value === 'string' && String(v.name || '').toLowerCase() === target) {
          if (v.value.length >= 1 && v.value.length <= 48) {
            return { name: v.name, val: v.value };
          }
        }
      }
    }
    return null;
  }

  function isInfLike(v) {
    if (v === Infinity || v === -Infinity) return true;
    if (typeof v === 'string' && /^-?inf$/i.test(v.trim())) return true;
    if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) >= 1e8) return true;
    return false;
  }

  function fmtCellVal(v) {
    if (v === null || v === undefined) return 'None';
    if (v === Infinity || (typeof v === 'string' && /^inf$/i.test(v.trim())) || (typeof v === 'number' && v >= 1e8)) return '∞';
    if (v === -Infinity || (typeof v === 'string' && /^-inf$/i.test(v.trim())) || (typeof v === 'number' && v <= -1e8)) return '-∞';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
    const s = String(v);
    return s.length > 8 ? s.slice(0, 7) + '..' : s;
  }

  // 1. Live Horizontal Linked List Chain + LRU Cache Visualiser
  function detectAndRenderLiveLinkedList(frame, lcNum) {
    const objs = frame?.heapObjects || [];
    const byId = new Map(objs.map((o) => [o.id, o]));
    const refLabels = buildRefLabelsMap(frame);

    const listNodes = objs.filter((o) => {
      if (o.type !== 'instance' || !Array.isArray(o.fields)) return false;
      const names = new Set(o.fields.map((f) => f.name));
      const isNodeCls = /listnode|node/i.test(String(o.className || ''));
      return (names.has('val') || names.has('value') || names.has('key')) && names.has('next') && !names.has('left') && !names.has('right') && (isNodeCls || names.has('next'));
    });

    if (listNodes.length) {
      const nodeIds = new Set(listNodes.map((n) => n.id));
      const nextOf = new Map();
      const valOf = new Map();
      const inDeg = new Map();
      listNodes.forEach((n) => inDeg.set(n.id, 0));

      for (const n of listNodes) {
        const vf = (n.fields || []).find((f) => f.name === 'val' || f.name === 'value' || f.name === 'key');
        const nf = (n.fields || []).find((f) => f.name === 'next');
        valOf.set(n.id, vf ? fmtCellVal(vf.value) : '?');
        if (nf && nf.kind === 'ref' && nf.refId && nodeIds.has(nf.refId)) {
          nextOf.set(n.id, nf.refId);
          inDeg.set(nf.refId, (inDeg.get(nf.refId) || 0) + 1);
        } else {
          nextOf.set(n.id, null);
        }
      }

      // Discover chains cleanly: named heads first, then in-degree 0 roots, then remaining cycle nodes
      const visitedGlobal = new Set();
      const chains = [];
      const rootPriority = [];
      const headOrder = ['dummy', 'head', 'l1', 'l2', 'list1', 'list2', 'curr', 'cur', 'prev', 'pre', 'slow', 'fast'];
      for (const hName of headOrder) {
        for (const v of frame?.frameVars || []) {
          if (v.kind === 'ref' && nodeIds.has(v.refId) && String(v.name || '').toLowerCase() === hName) {
            if (!rootPriority.includes(v.refId)) rootPriority.push(v.refId);
          }
        }
      }
      for (const n of listNodes) {
        if ((inDeg.get(n.id) || 0) === 0 && !rootPriority.includes(n.id)) rootPriority.push(n.id);
      }
      for (const n of listNodes) {
        if (!rootPriority.includes(n.id)) rootPriority.push(n.id);
      }

      let cycleNote = '';
      for (const startId of rootPriority) {
        if (visitedGlobal.has(startId) || chains.length >= 3) continue;
        const nodes = [];
        const localIdx = new Map();
        let cur = startId;
        let cycleToIdx = -1;
        let mergesIntoOther = null;
        while (cur && nodes.length < 12) {
          if (localIdx.has(cur)) {
            cycleToIdx = localIdx.get(cur);
            cycleNote = `Cycle detected: node ${valOf.get(nodes[nodes.length - 1])} points back to node ${valOf.get(cur)}.`;
            break;
          }
          if (visitedGlobal.has(cur)) {
            mergesIntoOther = valOf.get(cur);
            break;
          }
          localIdx.set(cur, nodes.length);
          visitedGlobal.add(cur);
          nodes.push(cur);
          cur = nextOf.get(cur) || null;
        }
        if (nodes.length) chains.push({ nodes, cycleToIdx, mergesIntoOther });
      }

      const ptrColor = (nm) => {
        const l = nm.toLowerCase();
        if (['prev', 'pre', 'p'].includes(l)) return 'var(--warn, #d97706)';
        if (['curr', 'cur', 'node'].includes(l)) return 'var(--accent)';
        if (['next', 'nxt', 't', 'tmp', 'temp'].includes(l)) return 'var(--violet, #7c3aed)';
        if (['slow'].includes(l)) return 'var(--success)';
        if (['fast'].includes(l)) return 'var(--danger, #dc2626)';
        return 'var(--fg-secondary)';
      };

      const maxCols = Math.max(1, ...chains.map((c) => c.nodes.length));
      const boxW = 46, boxH = 28, gapX = 28, padL = 22, rowH = 74, padT = 30;
      const W = Math.max(320, padL + maxCols * (boxW + gapX) + 52);
      const H = Math.max(106, padT + chains.length * rowH + (cycleNote ? 14 : 4));

      let svg =
        `<defs><marker id="pt-ll-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--fg-muted)"></path></marker>` +
        `<marker id="pt-ll-cyc" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--danger, #dc2626)"></path></marker></defs>`;

      chains.forEach((chain, ci) => {
        const y = padT + ci * rowH;
        chain.nodes.forEach((nid, ni) => {
          const x = padL + ni * (boxW + gapX);
          const labels = (refLabels.get(nid) || []).slice(0, 3);
          const isDummy = labels.some((l) => l.toLowerCase() === 'dummy');
          const hasActivePtr = labels.some((l) => ['curr', 'cur', 'prev', 'pre', 'slow', 'fast', 'next', 'nxt'].includes(l.toLowerCase()));
          const stroke = hasActivePtr ? 'var(--accent)' : 'var(--border-col)';
          const fill = isDummy
            ? 'var(--bg-subtle)'
            : hasActivePtr
            ? 'color-mix(in srgb, var(--accent) 12%, var(--surface))'
            : 'var(--surface)';

          svg +=
            `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${hasActivePtr ? 1.8 : 1.2}" ${isDummy ? 'stroke-dasharray="3 2"' : ''}></rect>` +
            `<line x1="${x + boxW - 13}" y1="${y + 3}" x2="${x + boxW - 13}" y2="${y + boxH - 3}" stroke="var(--border-col)" stroke-width="0.9"></line>` +
            `<circle cx="${x + boxW - 6.5}" cy="${y + boxH / 2}" r="2.3" fill="${hasActivePtr ? 'var(--accent)' : 'var(--fg-muted)'}"></circle>` +
            `<text x="${x + (boxW - 13) / 2}" y="${y + boxH / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--fg)" font-family="var(--font-mono)">${esc(valOf.get(nid))}</text>`;

          if (labels.length) {
            const pillTxt = labels.join(',');
            const col = ptrColor(labels[0]);
            const pw = Math.max(24, pillTxt.length * 6.2 + 10);
            const px = Math.max(4, x + boxW / 2 - pw / 2);
            svg +=
              `<rect x="${px.toFixed(1)}" y="${y - 21}" width="${pw.toFixed(1)}" height="15" rx="4" fill="var(--surface)" stroke="${col}" stroke-width="1.1"></rect>` +
              `<text x="${(px + pw / 2).toFixed(1)}" y="${y - 10.5}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${col}" font-family="var(--font-mono)">${esc(pillTxt)}</text>`;
          }

          if (ni < chain.nodes.length - 1) {
            svg += `<line x1="${x + boxW}" y1="${y + boxH / 2}" x2="${x + boxW + gapX - 2}" y2="${y + boxH / 2}" stroke="var(--fg-muted)" stroke-width="1.5" marker-end="url(#pt-ll-arr)"></line>`;
          } else if (chain.cycleToIdx >= 0) {
            const tx = padL + chain.cycleToIdx * (boxW + gapX) + boxW / 2;
            const sx = x + boxW - 6;
            const arcY = y + boxH + 22;
            svg +=
              `<path d="M ${sx} ${y + boxH} Q ${(sx + tx) / 2} ${arcY + 12} ${tx} ${y + boxH + 2}" fill="none" stroke="var(--danger, #dc2626)" stroke-width="1.7" stroke-dasharray="4 2" marker-end="url(#pt-ll-cyc)"></path>` +
              `<text x="${((sx + tx) / 2).toFixed(1)}" y="${arcY + 10}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">cycle</text>`;
          } else if (chain.mergesIntoOther !== null) {
            svg +=
              `<line x1="${x + boxW}" y1="${y + boxH / 2}" x2="${x + boxW + 18}" y2="${y + boxH / 2}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2" marker-end="url(#pt-ll-arr)"></line>` +
              `<text x="${x + boxW + 24}" y="${y + boxH / 2 + 3.5}" font-size="9.5" font-weight="650" fill="var(--accent)" font-family="var(--font-mono)">→ (${esc(chain.mergesIntoOther)})</text>`;
          } else {
            svg +=
              `<line x1="${x + boxW}" y1="${y + boxH / 2}" x2="${x + boxW + 16}" y2="${y + boxH / 2}" stroke="var(--fg-muted)" stroke-width="1.3" marker-end="url(#pt-ll-arr)"></line>` +
              `<text x="${x + boxW + 21}" y="${y + boxH / 2 + 3.5}" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">None</text>`;
          }
        });
      });

      const nullPtrs = (frame?.frameVars || [])
        .filter((v) => v.kind === 'primitive' && v.value === null && ['head', 'prev', 'pre', 'curr', 'cur', 'next', 'nxt', 'slow', 'fast', 't', 'l1', 'l2'].includes(String(v.name || '').toLowerCase()))
        .map((v) => `${v.name}=None`);
      const diagCls = cycleNote ? 'is-warn' : '';
      const diagMsg = cycleNote || (chains.length > 1
        ? `Split into ${chains.length} active chains (${listNodes.length} nodes total)${nullPtrs.length ? ', ' + nullPtrs.join(', ') : ''}.`
        : `${listNodes.length} live nodes${nullPtrs.length ? ', ' + nullPtrs.join(', ') : ' (follow pointer badges above each node)'}.`);

      return (
        `<div class="pt-rich-header">` +
        `<span class="pt-rich-title">Live Linked List Visualiser <span class="stat-pill tabular">${listNodes.length} nodes</span></span>` +
        `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${chains.length} chain${chains.length === 1 ? '' : 's'}</span></div>` +
        `</div>` +
        `<div class="pt-rich-canvas-scroll">` +
        `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 560)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live linked list pointer state">${svg}</svg>` +
        `</div>` +
        `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
      );
    }

    // Fallback: LRU Cache live slot ribbon (LC 146)
    if (lcNum === 146) {
      const cacheDict = findNamedDict(frame, ['cache', 'mp', 'map', 'store', 'od', 'nodes']);
      const prims = extractPrimitivesMap(frame);
      const capObj = pickNamedNumber(prims, ['capacity', 'cap']);
      const opList = findNamedAnyList(frame, ['op']);
      if (cacheDict && capObj && capObj.val > 0 && capObj.val <= 12) {
        const cap = capObj.val;
        const entries = cacheDict.entries || [];
        const activeKey = prims.k !== undefined ? prims.k : prims.key;
        const slots = [];
        for (let i = 0; i < cap; i++) {
          const ent = entries[i];
          if (ent) {
            const isHit = activeKey !== undefined && String(ent[0]) === String(activeKey);
            const rawV = String(ent[1] ?? '');
            const cleanV = rawV.includes('object at 0x') ? 'node' : fmtCellVal(ent[1]);
            slots.push(`<span class="pt-live-chip ${isHit ? 'is-accent' : ''}">k=${esc(ent[0])} : ${esc(cleanV)}</span>`);
          } else {
            slots.push(`<span class="pt-live-chip" style="opacity:0.45; border-style:dashed;">empty slot</span>`);
          }
        }
        const opStr = opList ? opList.elements.join(' ') : (activeKey !== undefined ? `key=${activeKey}` : 'Stepping LRU operations');
        return (
          `<div class="pt-rich-header">` +
          `<span class="pt-rich-title">Live LRU Cache Visualiser</span>` +
          `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">Size ${entries.length} / ${cap}</span></div>` +
          `</div>` +
          `<div class="pt-live-chips">${slots.join('')}</div>` +
          `<div class="pt-live-diag-bar"><span>Current op: ${esc(opStr)}</span><span class="muted" style="font-size:10.5px;">Capacity ${cap}</span></div>`
        );
      }
    }
    return '';
  }

  // 2. Live Interval Timeline & Skyline Sweep Line Visualiser
  function detectAndRenderLiveIntervals(frame, lcNum) {
    const prims = extractPrimitivesMap(frame);

    // Mode A: Skyline Problem (LC 218) or buildings [L, R, H]
    const bldObj = findNamedAnyList(frame, ['buildings']);
    if (lcNum === 218 || (bldObj && bldObj.elements.length >= 2 && bldObj.elements.every((e) => Array.isArray(e) && e.length === 3 && e.every((x) => typeof x === 'number')))) {
      const blds = (bldObj ? bldObj.elements : []).filter((e) => Array.isArray(e) && e.length === 3);
      if (blds.length >= 2) {
        const resObj = findNamedAnyList(frame, ['res', 'ans', 'skyline', 'out']);
        const resPts = (resObj ? resObj.elements : []).filter((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number');
        const minX = Math.min(...blds.map((b) => b[0]));
        const maxX = Math.max(...blds.map((b) => b[1]));
        const maxH = Math.max(1, ...blds.map((b) => b[2]));
        const spanX = Math.max(1, maxX - minX);
        const curXObj = pickNamedNumber(prims, ['x', 'pos', 'left', 'l']);
        const curMaxObj = pickNamedNumber(prims, ['cur_max', 'max_h', 'curr_h', 'h', 'prev']);

        const W = 440, H = 170, padL = 34, padR = 18, padT = 22, padB = 26;
        const plotW = W - padL - padR, plotH = H - padT - padB;
        const xOf = (v) => padL + ((v - minX) / spanX) * plotW;
        const yOf = (h) => padT + plotH - (h / maxH) * plotH;
        const baseY = yOf(0);

        let svg = '';
        for (const [l, r, h] of blds) {
          const x1 = xOf(l), x2 = xOf(r), y = yOf(h);
          svg += `<rect x="${x1.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2, x2 - x1).toFixed(1)}" height="${Math.max(2, baseY - y).toFixed(1)}" fill="var(--fg)" fill-opacity="0.10" stroke="var(--fg-muted)" stroke-width="1" rx="1.5"></rect>`;
        }

        // Draw skyline contour produced so far
        const validPts = resPts.filter((p) => p[0] >= minX && p[0] <= maxX);
        if (validPts.length) {
          let pathD = `M ${xOf(validPts[0][0]).toFixed(1)} ${baseY.toFixed(1)}`;
          for (let k = 0; k < validPts.length; k++) {
            const [px, py] = validPts[k];
            const sx = xOf(px), sy = yOf(py);
            if (k === 0) {
              pathD += ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
            } else {
              const prevY = yOf(validPts[k - 1][1]);
              pathD += ` L ${sx.toFixed(1)} ${prevY.toFixed(1)} L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
            }
          }
          const lastP = validPts[validPts.length - 1];
          const sweepEnd = curXObj && curXObj.val >= lastP[0] && curXObj.val <= maxX ? curXObj.val : lastP[0];
          pathD += ` L ${xOf(sweepEnd).toFixed(1)} ${yOf(lastP[1]).toFixed(1)}`;
          svg += `<path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round"></path>`;
          validPts.forEach(([px, py]) => {
            svg += `<circle cx="${xOf(px).toFixed(1)}" cy="${yOf(py).toFixed(1)}" r="3.4" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.2"></circle>`;
          });
        }

        if (curXObj && curXObj.val >= minX && curXObj.val <= maxX) {
          const sx = xOf(curXObj.val);
          svg +=
            `<line x1="${sx.toFixed(1)}" y1="${padT - 4}" x2="${sx.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="var(--danger, #dc2626)" stroke-width="1.5" stroke-dasharray="4 3"></line>` +
            `<text x="${sx.toFixed(1)}" y="${padT - 7}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">x=${curXObj.val}</text>`;
        }

        svg +=
          `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.1"></line>` +
          `<line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.1"></line>` +
          `<text x="${padL}" y="${H - 8}" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${minX}</text>` +
          `<text x="${W - padR}" y="${H - 8}" text-anchor="end" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${maxX}</text>` +
          `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${maxH}</text>` +
          `<text x="${padL - 6}" y="${baseY + 3}" text-anchor="end" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">0</text>`;

        return (
          `<div class="pt-rich-header">` +
          `<span class="pt-rich-title">Live Skyline Sweep Visualiser</span>` +
          `<div class="pt-rich-meta-pills">` +
          (curXObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--danger);">sweep x=${curXObj.val}</span>` : '') +
          (curMaxObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">cur_max=${curMaxObj.val}</span>` : '') +
          `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${validPts.length} key pts</span>` +
          `</div>` +
          `</div>` +
          `<div class="pt-rich-canvas-scroll">` +
          `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live skyline sweep line">${svg}</svg>` +
          `</div>` +
          `<div class="pt-live-diag-bar"><span>Blue contour traces accepted skyline key points as the vertical sweep line advances.</span></div>`
        );
      }
    }

    // Mode B: Horizontal Intervals / Meetings / Weighted Job Scheduling
    const intervalLcSet = new Set([56, 57, 252, 253, 435, 452, 699, 715, 729, 731, 732, 1235]);
    const ivObj = findNamedAnyList(frame, ['intervals', 'meetings', 'ranges', 'bookings', 'positions', 'points']);
    const startArr = findNamedList(frame, ['starttime', 'starts']);
    const endArr = findNamedList(frame, ['endtime', 'ends']);
    const profArr = findNamedList(frame, ['profit', 'profits', 'weights']);

    let bars = [];
    if (startArr && endArr && startArr.elements.length === endArr.elements.length && startArr.elements.length >= 2 && startArr.elements.length <= 12) {
      bars = startArr.elements.map((s, idx) => ({
        s,
        e: endArr.elements[idx],
        label: profArr && profArr.elements[idx] !== undefined ? `[${s},${endArr.elements[idx]}] ($${profArr.elements[idx]})` : `[${s}, ${endArr.elements[idx]}]`,
      }));
    } else if (ivObj && (intervalLcSet.has(lcNum) || ['intervals', 'meetings', 'ranges', 'bookings'].includes(ivObj.name.toLowerCase()))) {
      const raw = ivObj.elements.filter((it) => Array.isArray(it) && it.length === 2 && typeof it[0] === 'number' && typeof it[1] === 'number' && it[1] >= it[0]);
      if (raw.length >= 2 && raw.length <= 12) {
        bars = raw.map(([s, e]) => ({ s, e, label: `[${s}, ${e}]` }));
      }
    }
    if (!bars.length) return '';

    const mergedObj = findNamedAnyList(frame, ['merged', 'res', 'ans', 'out']);
    const mergedBars = mergedObj && Array.isArray(mergedObj.elements)
      ? mergedObj.elements.filter((it) => Array.isArray(it) && it.length === 2 && typeof it[0] === 'number' && typeof it[1] === 'number').slice(0, 8)
      : [];
    const dpObj = findNamedList(frame, ['dp']);
    const curSObj = pickNamedNumber(prims, ['s', 'l', 'start', 'st']);
    const curEObj = pickNamedNumber(prims, ['e', 'r', 'end', 'en']);
    const curIObj = pickNamedNumber(prims, ['i', 'idx']);
    const ansObj = pickNamedNumber(prims, ['ans', 'res', 'rooms', 'count', 'cand', 'best']);

    const allX = bars.flatMap((b) => [b.s, b.e]).concat(mergedBars.flatMap((b) => [b[0], b[1]]));
    const minX = Math.min(...allX);
    const maxX = Math.max(...allX);
    const spanX = Math.max(1, maxX - minX);

    const rowH = 22;
    const padL = 24, padR = 24, padT = 16, padB = 26;
    const totalRows = bars.length + (mergedBars.length ? mergedBars.length + 1 : 0);
    const W = 440;
    const H = Math.max(108, padT + totalRows * rowH + padB);
    const plotW = W - padL - padR;
    const xOf = (v) => padL + ((v - minX) / spanX) * plotW;

    let activeIdx = -1;
    if (curSObj && curEObj) {
      activeIdx = bars.findIndex((b) => b.s === curSObj.val && b.e === curEObj.val);
    }
    if (activeIdx < 0 && curIObj && Number.isInteger(curIObj.val) && curIObj.val >= 0 && curIObj.val < bars.length) {
      activeIdx = curIObj.val;
    }

    let svg = '';
    const activeBar = activeIdx >= 0 ? bars[activeIdx] : null;
    let overlapCount = 0;

    bars.forEach((b, idx) => {
      const y = padT + idx * rowH;
      const x1 = xOf(b.s), x2 = Math.max(x1 + 8, xOf(b.e));
      const isAct = idx === activeIdx;
      const isOver = !isAct && activeBar && Math.max(b.s, activeBar.s) < Math.min(b.e, activeBar.e);
      if (isOver) overlapCount++;
      const fill = isAct
        ? 'rgba(2, 132, 199, 0.28)'
        : isOver
        ? 'rgba(217, 119, 6, 0.22)'
        : 'var(--surface-2)';
      const stroke = isAct ? 'var(--accent)' : isOver ? 'var(--warn, #d97706)' : 'var(--border-col)';
      svg +=
        `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="16" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${isAct || isOver ? 1.6 : 1.1}"></rect>` +
        `<text x="${(x1 + (x2 - x1) / 2).toFixed(1)}" y="${y + 11.5}" text-anchor="middle" font-size="8.5" font-weight="${isAct ? '700' : '500'}" fill="${isAct ? 'var(--accent)' : isOver ? 'var(--warn)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(b.label)}</text>`;
    });

    if (mergedBars.length) {
      const sepY = padT + bars.length * rowH + 6;
      svg += `<line x1="${padL}" y1="${sepY}" x2="${W - padR}" y2="${sepY}" stroke="var(--border-col)" stroke-width="1" stroke-dasharray="3 2"></line>`;
      mergedBars.forEach(([s, e], idx) => {
        const y = sepY + 8 + idx * rowH;
        const x1 = xOf(s), x2 = Math.max(x1 + 8, xOf(e));
        svg +=
          `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="15" rx="4" fill="rgba(21, 128, 61, 0.22)" stroke="var(--success)" stroke-width="1.4"></rect>` +
          `<text x="${(x1 + (x2 - x1) / 2).toFixed(1)}" y="${y + 11}" text-anchor="middle" font-size="8.5" font-weight="650" fill="var(--success)" font-family="var(--font-mono)">[${s}, ${e}]</text>`;
      });
    }

    const axisY = H - padB + 4;
    svg += `<line x1="${padL}" y1="${axisY}" x2="${W - padR}" y2="${axisY}" stroke="var(--fg-muted)" stroke-width="1.1"></line>`;
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const val = Math.round(minX + (spanX * t) / ticks);
      const tx = xOf(val);
      svg +=
        `<line x1="${tx.toFixed(1)}" y1="${axisY}" x2="${tx.toFixed(1)}" y2="${axisY + 4}" stroke="var(--fg-muted)" stroke-width="1"></line>` +
        `<text x="${tx.toFixed(1)}" y="${axisY + 14}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${val}</text>`;
    }

    const diagMsg = activeBar
      ? `Active ${activeBar.label}${overlapCount ? ` overlaps ${overlapCount} other interval${overlapCount === 1 ? '' : 's'} (highlighted in amber)` : ' has no strict overlaps with other bars'}.`
      : `Timeline spans [${minX}..${maxX}] across ${bars.length} intervals.`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Interval Timeline Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      (ansObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">${esc(ansObj.name)}=${ansObj.val}</span>` : '') +
      (dpObj && dpObj.elements.length ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">dp max=${dpObj.elements[dpObj.elements.length - 1]}</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live interval timeline state">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar ${overlapCount ? 'is-warn' : ''}">` +
      `<span>${esc(diagMsg)}</span>` +
      `<span class="pt-live-legend">` +
      `<span><span class="pt-live-dot" style="background:rgba(2,132,199,0.32); border:1px solid var(--accent);"></span>Active</span>` +
      `<span><span class="pt-live-dot" style="background:rgba(217,119,6,0.28); border:1px solid var(--warn);"></span>Overlap</span>` +
      (mergedBars.length ? `<span><span class="pt-live-dot" style="background:rgba(21,128,61,0.28); border:1px solid var(--success);"></span>Output</span>` : '') +
      `</span>` +
      `</div>`
    );
  }

  // 3. Live Monotonic Stack & Sliding-Window Deque Visualiser (LC 739, 239, 496, 503, 853, 735)
  function detectAndRenderLiveMonoStackDeque(frame, prevFrame, lcNum) {
    const prims = extractPrimitivesMap(frame);

    // Mode A: Sliding Window Maximum (LC 239)
    if (lcNum === 239) {
      const arrObj = findPrimaryNumericList(frame, ['nums', 'arr']);
      const kObj = pickNamedNumber(prims, ['k']);
      if (arrObj && kObj && kObj.val >= 1 && arrObj.elements.length >= 2) {
        const nums = arrObj.elements;
        const n = nums.length;
        const k = kObj.val;
        const iObj = pickNamedNumber(prims, ['i', 'r', 'right', 'idx']);
        const curI = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
        const winR = curI !== null ? curI : Math.min(n - 1, k - 1);
        const winL = Math.max(0, winR - k + 1);
        const qObj = findNamedAnyList(frame, ['q', 'dq', 'deque', 'heap', 'pq', 'window']);
        const ansObj = findNamedList(frame, ['ans', 'res', 'out']);

        // Extract indices held in deque OR max-heap of [-val, idx]
        const qItems = [];
        const qActiveIndices = new Set();
        const qStaleIndices = new Set();
        if (qObj) {
          for (const el of qObj.elements) {
            if (typeof el === 'number' && Number.isInteger(el) && el >= 0 && el < n) {
              const stale = el < winL;
              (stale ? qStaleIndices : qActiveIndices).add(el);
              qItems.push({ idx: el, val: nums[el], stale });
            } else if (Array.isArray(el) && el.length === 2 && typeof el[1] === 'number' && Number.isInteger(el[1])) {
              const idx = el[1];
              const stale = idx < winL;
              (stale ? qStaleIndices : qActiveIndices).add(idx);
              qItems.push({ idx, val: idx >= 0 && idx < n ? nums[idx] : -el[0], stale });
            }
          }
        }

        const winSlice = nums.slice(winL, winR + 1);
        const trueWinMax = Math.max(...winSlice);
        const minV = Math.min(0, ...nums), maxV = Math.max(1, ...nums);
        const span = Math.max(1, maxV - minV);
        const cell = Math.min(44, Math.max(26, Math.floor(420 / n)));
        const padL = 22, padR = 22, padT = 24, padB = 34, plotH = 88;
        const W = padL + n * cell + padR;
        const H = padT + plotH + padB;
        const zeroY = padT + plotH - ((0 - minV) / span) * plotH;

        let svg = `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
        const wx = padL + winL * cell;
        const ww = (winR - winL + 1) * cell;
        svg += `<rect x="${wx - 1}" y="${padT - 6}" width="${ww + 2}" height="${plotH + 12}" rx="6" fill="rgba(2, 132, 199, 0.09)" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="4 2"></rect>`;

        for (let idx = 0; idx < n; idx++) {
          const x = padL + idx * cell;
          const v = nums[idx];
          const vY = padT + plotH - ((v - minV) / span) * plotH;
          const bh = Math.max(4, Math.abs(zeroY - vY));
          const by = v >= 0 ? vY : zeroY;
          const inWin = idx >= winL && idx <= winR;
          const isWinMax = inWin && v === trueWinMax;
          const inQ = qActiveIndices.has(idx);
          const fill = isWinMax
            ? 'rgba(21, 128, 61, 0.34)'
            : inQ
            ? 'rgba(217, 119, 6, 0.28)'
            : inWin
            ? 'rgba(2, 132, 199, 0.24)'
            : 'var(--surface-2)';
          const stroke = isWinMax ? 'var(--success)' : inQ ? 'var(--warn)' : inWin ? 'var(--accent)' : 'var(--border-col)';
          svg +=
            `<rect x="${x + 3}" y="${by.toFixed(1)}" width="${cell - 6}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${isWinMax || inQ ? 1.6 : 1.1}"></rect>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${(v >= 0 ? by - 4 : by + bh + 10).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isWinMax ? '750' : '500'}" fill="${isWinMax ? 'var(--success)' : 'var(--fg)'}" font-family="var(--font-mono)">${v}</text>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${(padT + plotH + 16).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${idx === curI ? '700' : '400'}" fill="${idx === curI ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${idx}</text>`;
          if (idx === curI) {
            svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${(padT + plotH + 28).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">i</text>`;
          }
        }

        const chips = qItems.slice(0, 8).map((it) =>
          `<span class="pt-live-chip ${it.stale ? '' : it.val === trueWinMax ? 'is-ok' : 'is-warn'}" style="${it.stale ? 'opacity:0.45; text-decoration:line-through;' : ''}">idx ${it.idx} (${it.val})</span>`
        ).join('');

        return (
          `<div class="pt-rich-header">` +
          `<span class="pt-rich-title">Live Sliding Window Max (k=${k})</span>` +
          `<div class="pt-rich-meta-pills">` +
          `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">Window [${winL}..${winR}] max=${trueWinMax}</span>` +
          (ansObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">ans=[${ansObj.elements.join(', ')}]</span>` : '') +
          `</div>` +
          `</div>` +
          `<div class="pt-rich-canvas-scroll">` +
          `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 520)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live sliding window maximum">${svg}</svg>` +
          `</div>` +
          (chips ? `<div class="pt-live-chips"><span class="muted" style="font-size:10.5px;">Queue / Heap:</span>${chips}</div>` : '') +
          `<div class="pt-live-diag-bar"><span>Shaded box is window [${winL}..${winR}]; crossed-out chips are stale indices &lt; ${winL}.</span></div>`
        );
      }
    }

    // Mode B: Monotonic Stack with resolution arcs (LC 739 Daily Temperatures, LC 496/503 Next Greater)
    const tempObj = findPrimaryNumericList(frame, ['temperatures', 'temps', 'nums']);
    const stkObj = findNamedList(frame, ['stack', 'stk', 'st']);
    if ((lcNum === 739 || lcNum === 496 || lcNum === 503) && tempObj && stkObj && tempObj.elements.length >= 2) {
      const vals = tempObj.elements;
      const n = vals.length;
      const ansObj = findNamedList(frame, ['ans', 'res', 'out', 'result']);
      const iObj = pickNamedNumber(prims, ['i', 'idx', 'day']);
      const curI = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
      const stackSet = new Set(stkObj.elements);

      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const floorV = minV > 20 ? Math.max(0, minV - 10) : Math.min(0, minV);
      const span = Math.max(1, maxV - floorV);
      const cell = Math.min(44, Math.max(28, Math.floor(430 / n)));
      const padL = 22, padR = 22, padT = 34, padB = 46, plotH = 82;
      const W = padL + n * cell + padR;
      const H = padT + plotH + padB;
      const baseY = padT + plotH;

      let svg = '';
      for (let idx = 0; idx < n; idx++) {
        const x = padL + idx * cell;
        const bh = Math.max(8, ((vals[idx] - floorV) / span) * plotH);
        const by = baseY - bh;
        const inStk = stackSet.has(idx);
        const isCur = idx === curI;
        const resolved = ansObj && ansObj.elements[idx] > 0;
        const fill = isCur
          ? 'rgba(2, 132, 199, 0.30)'
          : inStk
          ? 'rgba(217, 119, 6, 0.26)'
          : resolved
          ? 'rgba(21, 128, 61, 0.18)'
          : 'var(--surface-2)';
        const stroke = isCur ? 'var(--accent)' : inStk ? 'var(--warn, #d97706)' : resolved ? 'var(--success)' : 'var(--border-col)';
        svg +=
          `<rect x="${x + 3}" y="${by.toFixed(1)}" width="${cell - 6}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${isCur || inStk ? 1.8 : 1.1}"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isCur ? '700' : '500'}" fill="${isCur ? 'var(--accent)' : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${vals[idx]}</text>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="${isCur ? '700' : '400'}" fill="${isCur ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${idx}</text>`;

        if (ansObj && ansObj.elements[idx] !== undefined) {
          const av = ansObj.elements[idx];
          svg +=
            `<rect x="${x + 4}" y="${baseY + 18}" width="${cell - 8}" height="16" rx="3" fill="${av > 0 ? 'rgba(21,128,61,0.16)' : 'var(--surface)'}" stroke="${av > 0 ? 'var(--success)' : 'var(--border-col)'}" stroke-width="1"></rect>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${baseY + 29.5}" text-anchor="middle" font-size="9" font-weight="${av > 0 ? '700' : '400'}" fill="${av > 0 ? 'var(--success)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${av}</text>`;
        }

        // Draw resolution arc on LC 739 from resolved index to warmer day
        if (lcNum === 739 && ansObj && ansObj.elements[idx] > 0) {
          const targetIdx = idx + ansObj.elements[idx];
          if (targetIdx < n) {
            const sx = x + cell / 2;
            const ex = padL + targetIdx * cell + cell / 2;
            const sy = by - 14;
            const ey = baseY - Math.max(8, ((vals[targetIdx] - floorV) / span) * plotH) - 14;
            const arcTop = Math.max(8, Math.min(sy, ey) - 10 - Math.min(12, ansObj.elements[idx] * 2));
            svg += `<path d="M ${sx.toFixed(1)} ${Math.max(14, sy).toFixed(1)} Q ${((sx + ex) / 2).toFixed(1)} ${arcTop.toFixed(1)} ${ex.toFixed(1)} ${Math.max(14, ey).toFixed(1)}" fill="none" stroke="var(--success)" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.82"></path>`;
          }
        }
      }
      svg += `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1.1"></line>`;
      if (ansObj) {
        svg += `<text x="${padL - 4}" y="${baseY + 29.5}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">ans</text>`;
      }

      const stkStr = stkObj.elements.map((idx) => `${idx}(${vals[idx] !== undefined ? vals[idx] : '?'})`).join(' → ');
      return (
        `<div class="pt-rich-header">` +
        `<span class="pt-rich-title">Live Monotonic Stack Visualiser</span>` +
        `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--warn);">stack size=${stkObj.elements.length}</span></div>` +
        `</div>` +
        `<div class="pt-rich-canvas-scroll">` +
        `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 540)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live monotonic stack resolution">${svg}</svg>` +
        `</div>` +
        `<div class="pt-live-diag-bar">` +
        `<span>Waiting stack: [${esc(stkStr || 'empty')}]</span>` +
        `<span class="pt-live-legend"><span><span class="pt-live-dot" style="background:rgba(217,119,6,0.30); border:1px solid var(--warn);"></span>On stack</span><span><span class="pt-live-dot" style="background:rgba(21,128,61,0.22); border:1px solid var(--success);"></span>Resolved</span></span>` +
        `</div>`
      );
    }
    return '';
  }

  // 4. Live Binary Search Range & Answer-Space Gauge Visualiser
  function detectAndRenderLiveBinarySearch(frame, lcNum, history) {
    const prims = extractPrimitivesMap(frame);
    const loObj = pickNamedNumber(prims, ['lo', 'low', 'l', 'left']);
    const hiObj = pickNamedNumber(prims, ['hi', 'high', 'r', 'right']);
    const midObj = pickNamedNumber(prims, ['mid', 'm', 'speed', 'cap']);
    if (!loObj || !hiObj) return '';

    const answerSpaceLcs = new Set([875, 410, 1011, 1482, 2064, 2187, 69, 278]);
    const indexBsLcs = new Set([33, 34, 35, 81, 153, 154, 162, 704, 1095, 540]);
    const arrObj = findPrimaryNumericList(frame, ['piles', 'nums', 'weights', 'arr', 'bloomday']);
    const limitObj = pickNamedNumber(prims, ['h', 'k', 'days', 'm', 'target']);
    const measObj = pickNamedNumber(prims, ['hours', 'pieces', 'parts', 'cnt', 'count', 'used', 'days_used', 'total']);

    const isAnswerSpace =
      answerSpaceLcs.has(lcNum) ||
      (arrObj && hiObj.val > arrObj.elements.length && (measObj !== null || limitObj !== null));

    if (isAnswerSpace) {
      // Find global initial [initLo, initHi] across history
      let initLo = loObj.val, initHi = hiObj.val;
      for (const fr of (history.frames || []).slice(0, history.idx + 1)) {
        const fp = extractPrimitivesMap(fr);
        const fl = pickNamedNumber(fp, ['lo', 'low', 'l', 'left']);
        const fh = pickNamedNumber(fp, ['hi', 'high', 'r', 'right']);
        if (fl && Number.isFinite(fl.val)) initLo = Math.min(initLo, fl.val);
        if (fh && Number.isFinite(fh.val)) initHi = Math.max(initHi, fh.val);
      }
      if (midObj) {
        initLo = Math.min(initLo, midObj.val);
        initHi = Math.max(initHi, midObj.val);
      }
      const span = Math.max(1, initHi - initLo);
      const W = 440, H = 104, padL = 28, padR = 28, trackY = 46;
      const trackW = W - padL - padR;
      const xOf = (v) => padL + ((Math.max(initLo, Math.min(initHi, v)) - initLo) / span) * trackW;

      const xLo = xOf(loObj.val);
      const xHi = xOf(hiObj.val);
      let svg =
        `<rect x="${padL}" y="${trackY - 6}" width="${trackW}" height="12" rx="6" fill="var(--surface-2)" stroke="var(--border-col)" stroke-width="1"></rect>` +
        `<rect x="${Math.min(xLo, xHi).toFixed(1)}" y="${trackY - 6}" width="${Math.max(4, Math.abs(xHi - xLo)).toFixed(1)}" height="12" rx="6" fill="rgba(2, 132, 199, 0.30)" stroke="var(--accent)" stroke-width="1.5"></rect>` +
        `<text x="${padL}" y="${trackY + 22}" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${initLo}</text>` +
        `<text x="${W - padR}" y="${trackY + 22}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${initHi}</text>` +
        `<line x1="${xLo.toFixed(1)}" y1="${trackY - 12}" x2="${xLo.toFixed(1)}" y2="${trackY + 12}" stroke="var(--accent)" stroke-width="2"></line>` +
        `<text x="${xLo.toFixed(1)}" y="${trackY + 34}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(loObj.name)}=${loObj.val}</text>` +
        `<line x1="${xHi.toFixed(1)}" y1="${trackY - 12}" x2="${xHi.toFixed(1)}" y2="${trackY + 12}" stroke="var(--accent)" stroke-width="2"></line>` +
        `<text x="${xHi.toFixed(1)}" y="${trackY + 34}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(hiObj.name)}=${hiObj.val}</text>`;

      let diagCls = '';
      let diagMsg = `Active answer range: [${loObj.val}..${hiObj.val}]${midObj ? ` (testing mid=${midObj.val})` : ''}.`;
      if (midObj) {
        const xm = xOf(midObj.val);
        let needleCol = 'var(--warn, #d97706)';
        if (measObj && limitObj) {
          const feasible = measObj.val <= limitObj.val;
          needleCol = feasible ? 'var(--success)' : 'var(--danger, #dc2626)';
          diagCls = feasible ? 'is-ok' : 'is-warn';
          diagMsg = feasible
            ? `mid=${midObj.val} is feasible (${measObj.name}=${measObj.val} <= ${limitObj.name}=${limitObj.val}) -> try smaller values on the left.`
            : `mid=${midObj.val} fails (${measObj.name}=${measObj.val} > ${limitObj.name}=${limitObj.val}) -> discard left half and raise ${loObj.name}.`;
        }
        svg +=
          `<line x1="${xm.toFixed(1)}" y1="${trackY - 18}" x2="${xm.toFixed(1)}" y2="${trackY + 10}" stroke="${needleCol}" stroke-width="2.2"></line>` +
          `<circle cx="${xm.toFixed(1)}" cy="${trackY}" r="4.5" fill="${needleCol}" stroke="var(--surface)" stroke-width="1.3"></circle>` +
          `<text x="${xm.toFixed(1)}" y="${trackY - 22}" text-anchor="middle" font-size="9.5" font-weight="750" fill="${needleCol}" font-family="var(--font-mono)">${esc(midObj.name)}=${midObj.val}</text>`;
      }

      return (
        `<div class="pt-rich-header">` +
        `<span class="pt-rich-title">Live Answer-Space Binary Search</span>` +
        `<div class="pt-rich-meta-pills">` +
        `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">Range [${loObj.val}..${hiObj.val}]</span>` +
        (limitObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">Limit ${esc(limitObj.name)}=${limitObj.val}</span>` : '') +
        `</div>` +
        `</div>` +
        `<div class="pt-rich-canvas-scroll">` +
        `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live binary search answer range">${svg}</svg>` +
        `</div>` +
        `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
      );
    }

    // Mode B: Index Binary Search (requires mid + array + indexBsLcs or target)
    if (arrObj && midObj && (indexBsLcs.has(lcNum) || prims.target !== undefined)) {
      const nums = arrObj.elements;
      const n = nums.length;
      if (n >= 2 && n <= 20 && Number.isInteger(loObj.val) && Number.isInteger(hiObj.val) && loObj.val >= 0 && hiObj.val <= n) {
        const lo = loObj.val;
        const hi = Math.min(n - 1, hiObj.val);
        const mid = Number.isInteger(midObj.val) && midObj.val >= 0 && midObj.val < n ? midObj.val : null;
        const tgt = typeof prims.target === 'number' ? prims.target : null;

        const cell = Math.min(44, Math.max(26, Math.floor(440 / n)));
        const padL = 20, padR = 20, padT = 22, padB = 34, tileH = 34;
        const W = padL + n * cell + padR;
        const H = padT + tileH + padB;

        let svg = '';
        for (let idx = 0; idx < n; idx++) {
          const x = padL + idx * cell;
          const inRange = idx >= lo && idx <= hi;
          const isMid = idx === mid;
          const isMatch = isMid && tgt !== null && nums[idx] === tgt;
          const fill = isMatch
            ? 'rgba(21, 128, 61, 0.28)'
            : isMid
            ? 'rgba(217, 119, 6, 0.26)'
            : inRange
            ? 'rgba(2, 132, 199, 0.14)'
            : 'var(--surface-2)';
          const stroke = isMatch ? 'var(--success)' : isMid ? 'var(--warn, #d97706)' : inRange ? 'var(--accent)' : 'var(--border-col)';
          svg +=
            `<g opacity="${inRange || isMid ? '1' : '0.32'}">` +
            `<rect x="${x + 2}" y="${padT}" width="${cell - 4}" height="${tileH}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${isMid ? 2 : 1.2}"></rect>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + 21}" text-anchor="middle" font-size="11" font-weight="${isMid ? '750' : '600'}" fill="${isMatch ? 'var(--success)' : isMid ? 'var(--warn)' : 'var(--fg)'}" font-family="var(--font-mono)">${nums[idx]}</text>` +
            `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + tileH + 13}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${idx}</text>` +
            `</g>`;
          const tags = [];
          if (idx === lo) tags.push(loObj.name);
          if (idx === mid) tags.push(midObj.name);
          if (idx === hi) tags.push(hiObj.name);
          if (tags.length) {
            svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + tileH + 26}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${idx === mid ? 'var(--warn)' : 'var(--accent)'}" font-family="var(--font-mono)">${esc(tags.join(','))}</text>`;
          }
        }

        const isFound = mid !== null && tgt !== null && nums[mid] === tgt;
        const diagCls = isFound ? 'is-ok' : '';
        const diagMsg = mid !== null && tgt !== null
          ? (isFound ? `Found target ${tgt} at mid=${mid}!` : `Comparing nums[${mid}] = ${nums[mid]} against target ${tgt} (active range [${lo}..${hi}], dimmed cells eliminated).`)
          : `Active search window [${lo}..${hi}]${mid !== null ? `, mid=${mid} (val ${nums[mid]})` : ''}.`;

        return (
          `<div class="pt-rich-header">` +
          `<span class="pt-rich-title">Live Binary Search Visualiser</span>` +
          `<div class="pt-rich-meta-pills">` +
          (tgt !== null ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">target=${tgt}</span>` : '') +
          `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">[${lo}..${hi}]</span>` +
          `</div>` +
          `</div>` +
          `<div class="pt-rich-canvas-scroll">` +
          `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 540)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live binary search state">${svg}</svg>` +
          `</div>` +
          `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
        );
      }
    }
    return '';
  }

  // 5. Live String Sliding Window, Frequency & KMP Visualiser
  function detectAndRenderLiveStringVisual(frame, prevFrame, lcNum, history) {
    const sObj = findNamedString(frame, ['s', 'haystack', 'word', 'text', 'str', 's1', 'word1', 'expression']);
    if (!sObj || sObj.val.length < 2 || sObj.val.length > 36) return '';
    const s = sObj.val;
    const n = s.length;
    const prims = extractPrimitivesMap(frame);

    const lObj = pickNamedNumber(prims, ['l', 'left', 'start', 'lo']);
    const rObj = pickNamedNumber(prims, ['r', 'right', 'end', 'hi']);
    const iObj = pickNamedNumber(prims, ['i', 'idx', 'pos']);
    const jObj = pickNamedNumber(prims, ['j']);
    const lVal = lObj && Number.isInteger(lObj.val) && lObj.val >= 0 && lObj.val < n ? lObj.val : null;
    const rVal = rObj && Number.isInteger(rObj.val) && rObj.val >= 0 && rObj.val < n ? rObj.val : null;
    const iVal = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
    const jVal = jObj && Number.isInteger(jObj.val) && jObj.val >= 0 && jObj.val < n ? jObj.val : null;

    const tObj = findNamedString(frame, ['t', 'needle', 'p', 's2', 'word2']);
    const needDict = findNamedDict(frame, ['need', 'target_cnt', 'count_t', 'cnt_t']);
    const winDict = findNamedDict(frame, ['window', 'win', 'have', 'cnt', 'count', 'freq']);
    const lastIdxDict = findNamedDict(frame, ['last_idx', 'last', 'seen', 'pos', 'mp', 'char_index']);
    const stkObj = findNamedAnyList(frame, ['stk', 'stack', 'st']);
    const lpsObj = findNamedList(frame, ['lps', 'pi', 'next', 'nxt', 'prefix']);

    const hasSignal =
      lVal !== null || rVal !== null || iVal !== null ||
      (needDict && winDict) ||
      (stkObj && stkObj.elements.every((x) => typeof x === 'string')) ||
      (tObj && lpsObj);
    if (!hasSignal) return '';

    // Check best window (e.g. D13 k & mi)
    let bestL = null, bestR = null;
    if (Number.isInteger(prims.k) && Number.isInteger(prims.mi) && prims.mi > 0 && prims.mi <= n && prims.k >= 0 && prims.k + prims.mi <= n) {
      bestL = prims.k;
      bestR = prims.k + prims.mi - 1;
    }

    // Check duplicate char inside [l..r] on Longest Substring (LC 3)
    let dupCol = -1;
    if (lcNum === 3 && lVal !== null && rVal !== null && lVal < rVal) {
      for (let k = lVal; k < rVal; k++) {
        if (s[k] === s[rVal]) {
          dupCol = k;
          break;
        }
      }
    }

    const cell = Math.min(34, Math.max(22, Math.floor(460 / n)));
    const padL = 18, padR = 18, padT = bestL !== null ? 24 : 16, padB = 34, tileH = 30;
    const W = padL + n * cell + padR;
    const H = padT + tileH + padB;

    let svg = '';
    if (bestL !== null && bestR !== null) {
      const bx = padL + bestL * cell + 1;
      const bw = (bestR - bestL + 1) * cell - 2;
      svg +=
        `<rect x="${bx}" y="${padT - 5}" width="${bw}" height="${tileH + 10}" rx="6" fill="none" stroke="var(--success)" stroke-width="1.3" stroke-dasharray="4 2"></rect>` +
        `<text x="${(bx + bw / 2).toFixed(1)}" y="${padT - 9}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--success)" font-family="var(--font-mono)">best "${esc(s.slice(bestL, bestR + 1))}"</text>`;
    }
    if (lVal !== null && rVal !== null && lVal <= rVal) {
      const wx = padL + lVal * cell;
      const ww = (rVal - lVal + 1) * cell;
      svg += `<rect x="${wx}" y="${padT - 3}" width="${ww}" height="${tileH + 6}" rx="6" fill="rgba(2, 132, 199, 0.13)" stroke="var(--accent)" stroke-width="1.3"></rect>`;
    }

    for (let idx = 0; idx < n; idx++) {
      const x = padL + idx * cell;
      const inWin = lVal !== null && rVal !== null && idx >= lVal && idx <= rVal;
      const isActive = idx === iVal || idx === rVal || idx === lVal;
      const isDup = idx === dupCol || (dupCol >= 0 && idx === rVal);
      const fill = isDup
        ? 'rgba(220, 38, 38, 0.22)'
        : inWin
        ? 'rgba(2, 132, 199, 0.16)'
        : isActive
        ? 'rgba(2, 132, 199, 0.20)'
        : 'var(--surface)';
      const stroke = isDup ? 'var(--danger, #dc2626)' : isActive ? 'var(--accent)' : 'var(--border-col)';
      svg +=
        `<rect x="${x + 2}" y="${padT}" width="${cell - 4}" height="${tileH}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${isActive || isDup ? 1.6 : 1}"></rect>` +
        `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + 19.5}" text-anchor="middle" font-size="12" font-weight="${isActive || inWin ? '700' : '500'}" fill="${isDup ? 'var(--danger)' : isActive ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(s[idx])}</text>` +
        `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + tileH + 12}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${idx}</text>`;

      const tags = [];
      if (lVal === idx) tags.push(lObj.name);
      if (rVal === idx) tags.push(rObj.name);
      if (iVal === idx && iVal !== lVal && iVal !== rVal) tags.push(iObj.name);
      if (jVal === idx && jVal !== lVal && jVal !== rVal && jVal !== iVal && !tObj) tags.push(jObj.name);
      if (tags.length) {
        svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${padT + tileH + 25}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(tags.join(','))}</text>`;
      }
    }

    // Companion trays: need vs window chips, bracket stack, or KMP needle + lps
    let trayHtml = '';
    if (needDict && winDict) {
      const wMap = new Map((winDict.entries || []).map(([k, v]) => [String(k), Number(v) || 0]));
      const chips = (needDict.entries || []).slice(0, 12).map(([ch, req]) => {
        const have = wMap.get(String(ch)) || 0;
        const ok = have >= Number(req);
        return `<span class="pt-live-chip ${ok ? 'is-ok' : 'is-warn'}">'${esc(ch)}': ${have}/${esc(req)}</span>`;
      }).join('');
      if (chips) trayHtml = `<div class="pt-live-chips"><span class="muted" style="font-size:10.5px;">Window vs Need:</span>${chips}</div>`;
    } else if (tObj && lpsObj) {
      const nChars = tObj.val.split('').map((ch, k) =>
        `<span class="pt-live-chip ${jVal === k ? 'is-accent' : ''}">${esc(ch)} <span class="muted">lps=${lpsObj.elements[k] ?? 0}</span></span>`
      ).join('');
      trayHtml = `<div class="pt-live-chips"><span class="muted" style="font-size:10.5px;">${esc(tObj.name)}:</span>${nChars}</div>`;
    } else if (stkObj && stkObj.elements.every((x) => typeof x === 'string')) {
      const bChips = stkObj.elements.slice(0, 14).map((ch) => `<span class="pt-live-chip is-warn">${esc(ch)}</span>`).join('');
      trayHtml = `<div class="pt-live-chips"><span class="muted" style="font-size:10.5px;">Stack:</span>${bChips || '<span class="muted" style="font-size:10.5px;">empty</span>'}</div>`;
    } else if (lastIdxDict && lastIdxDict.entries.length) {
      const seenChips = lastIdxDict.entries.slice(0, 10).map(([ch, idx]) => `<span class="pt-live-chip">'${esc(ch)}'→${esc(idx)}</span>`).join('');
      trayHtml = `<div class="pt-live-chips"><span class="muted" style="font-size:10.5px;">${esc(lastIdxDict.name)}:</span>${seenChips}</div>`;
    }

    const bestObj = pickNamedNumber(prims, ['best', 'ans', 'res', 'max_len', 'mi']);
    let diagCls = '';
    let diagMsg = `Scanning ${sObj.name} ("${s}").`;
    if (dupCol >= 0) {
      diagCls = 'is-danger';
      diagMsg = `Duplicate '${s[rVal]}' inside [${lVal}..${rVal}] (seen at index ${dupCol}): shrink ${lObj.name} past ${dupCol}.`;
    } else if (lVal !== null && rVal !== null && lVal <= rVal) {
      diagMsg = `Active window [${lVal}..${rVal}] = "${s.slice(lVal, rVal + 1)}" (len ${rVal - lVal + 1}).`;
    } else if (stkObj) {
      diagMsg = `Bracket stack depth: ${stkObj.elements.length}${prims.c ? ` (processing '${prims.c}')` : ''}.`;
    }

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live String &amp; Window Visualiser: <code>${esc(sObj.name)}</code></span>` +
      `<div class="pt-rich-meta-pills">` +
      (tObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${esc(tObj.name)}="${esc(tObj.val)}"</span>` : '') +
      (bestObj && !isInfLike(bestObj.val) ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">${esc(bestObj.name)}=${bestObj.val}</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 540)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live string window state">${svg}</svg>` +
      `</div>` +
      trayHtml +
      `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
    );
  }

  // 6. Live 1D DP Table & Prefix/Suffix Strip Visualiser
  function detectAndRenderLive1DDP(frame, prevFrame, lcNum) {
    const prims = extractPrimitivesMap(frame);
    const dpObj = findNamedAnyList(frame, ['dp', 'f', 'out', 'prefix', 'suffix', 'tails', 'memo', 'left', 'right']);
    const is1DDPList =
      dpObj &&
      dpObj.elements.length >= 2 &&
      dpObj.elements.length <= 20 &&
      dpObj.elements.every((v) => typeof v === 'number' || isInfLike(v));

    const inputObj = findPrimaryNumericList(frame, ['nums', 'coins', 'cost', 'prices', 'gas', 'ratings']);
    const rollingDpLcs = new Set([198, 213, 70, 55, 45, 53, 152, 91, 746, 134, 135, 322, 300, 238, 560]);

    if (!is1DDPList && !(rollingDpLcs.has(lcNum) && inputObj)) return '';

    const iObj = pickNamedNumber(prims, ['i', 'idx', 'pos', 'amt']);
    const jObj = pickNamedNumber(prims, ['j', 'prev', 'c']);
    const n = is1DDPList ? dpObj.elements.length : inputObj.elements.length;
    const curI = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < n ? iObj.val : null;
    const curJ = jObj && Number.isInteger(jObj.val) && jObj.val >= 0 && jObj.val < n ? jObj.val : null;

    // Detect mutated index in dpObj since prevFrame
    let prevDpEls = null;
    if (is1DDPList && prevFrame) {
      const pObj = findNamedAnyList(prevFrame, [dpObj.name]);
      if (pObj) prevDpEls = pObj.elements;
    }

    const showInput = inputObj && inputObj.elements.length === n && (!is1DDPList || inputObj.id !== dpObj.id);
    const cell = Math.min(46, Math.max(30, Math.floor(460 / n)));
    const padL = 48, padR = 16, padT = (curI !== null && curJ !== null && curJ >= 0 && curJ < curI && curI < n) ? 28 : 16;
    const rowH = 28;
    const W = padL + n * cell + padR;
    const rowsCount = (showInput ? 1 : 0) + (is1DDPList ? 1 : 0);
    const H = padT + rowsCount * (rowH + 6) + 26;

    let svg = '';
    const idxY = padT + rowsCount * (rowH + 6) + 8;

    // Curved transition arrow j -> i (e.g. LIS Day 79)
    if (curI !== null && curJ !== null && curJ >= 0 && curJ < curI && curI < n) {
      const x1 = padL + curJ * cell + cell / 2;
      const x2 = padL + curI * cell + cell / 2;
      svg +=
        `<defs><marker id="pt-dp-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1 L 9 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>` +
        `<path d="M ${x1.toFixed(1)} ${padT - 2} Q ${((x1 + x2) / 2).toFixed(1)} 4 ${x2.toFixed(1)} ${padT - 2}" fill="none" stroke="var(--accent)" stroke-width="1.5" marker-end="url(#pt-dp-arr)"></path>`;
    }

    let curY = padT;
    if (showInput) {
      svg += `<text x="${padL - 8}" y="${curY + 18}" text-anchor="end" font-size="9.5" font-weight="600" fill="var(--fg-muted)" font-family="var(--font-mono)">${esc(inputObj.name || 'nums')}</text>`;
      for (let k = 0; k < n; k++) {
        const x = padL + k * cell;
        const isI = k === curI, isJ = k === curJ;
        svg +=
          `<rect x="${x + 2}" y="${curY}" width="${cell - 4}" height="${rowH}" rx="4" fill="${isI ? 'rgba(2,132,199,0.14)' : isJ ? 'rgba(217,119,6,0.14)' : 'var(--surface-2)'}" stroke="${isI ? 'var(--accent)' : isJ ? 'var(--warn)' : 'var(--border-col)'}" stroke-width="${isI || isJ ? 1.5 : 1}"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${curY + 18}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--fg)" font-family="var(--font-mono)">${esc(fmtCellVal(inputObj.elements[k]))}</text>`;
      }
      curY += rowH + 6;
    }

    let mutatedIdx = -1;
    if (is1DDPList) {
      svg += `<text x="${padL - 8}" y="${curY + 18}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">${esc(dpObj.name)}</text>`;
      for (let k = 0; k < n; k++) {
        const x = padL + k * cell;
        const val = dpObj.elements[k];
        const mutated = prevDpEls && prevDpEls[k] !== undefined && JSON.stringify(prevDpEls[k]) !== JSON.stringify(val);
        if (mutated) mutatedIdx = k;
        const isI = k === curI, isJ = k === curJ;
        const inf = isInfLike(val);
        const fill = mutated
          ? 'rgba(21, 128, 61, 0.24)'
          : isI
          ? 'rgba(2, 132, 199, 0.18)'
          : isJ
          ? 'rgba(217, 119, 6, 0.16)'
          : 'var(--surface)';
        const stroke = mutated ? 'var(--success)' : isI ? 'var(--accent)' : isJ ? 'var(--warn)' : 'var(--border-col)';
        svg +=
          `<rect x="${x + 2}" y="${curY}" width="${cell - 4}" height="${rowH}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${mutated || isI ? 1.7 : 1}"></rect>` +
          `<text x="${(x + cell / 2).toFixed(1)}" y="${curY + 18}" text-anchor="middle" font-size="10.5" font-weight="${mutated || isI ? '750' : '550'}" fill="${mutated ? 'var(--success)' : inf ? 'var(--fg-muted)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(fmtCellVal(val))}</text>`;
      }
    }

    for (let k = 0; k < n; k++) {
      const x = padL + k * cell;
      const tags = [];
      if (k === curI) tags.push(iObj.name);
      if (k === curJ && k !== curI) tags.push(jObj.name);
      svg += `<text x="${(x + cell / 2).toFixed(1)}" y="${idxY}" text-anchor="middle" font-size="8.5" font-weight="${tags.length ? '700' : '400'}" fill="${tags.length ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${tags.length ? `${k} (${esc(tags.join(','))})` : k}</text>`;
    }

    const statePills = Object.entries(prims)
      .filter(([nm, v]) => typeof v === 'number' && !isInfLike(v) && ['left', 'right', 'prev', 'curr', 'rob1', 'rob2', 'f', 'g', 'best', 'ans', 'max_sum', 'cur_sum', 'farthest', 'prefix'].includes(nm.toLowerCase()))
      .slice(0, 4)
      .map(([nm, v]) => `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${esc(nm)}=${v}</span>`)
      .join('');

    const diagCls = mutatedIdx >= 0 ? 'is-ok' : '';
    const diagMsg = mutatedIdx >= 0
      ? `Updated ${dpObj.name}[${mutatedIdx}] = ${fmtCellVal(dpObj.elements[mutatedIdx])} on this step.`
      : is1DDPList
      ? `1D state array ${dpObj.name}[0..${n - 1}]${curI !== null ? `, active ${iObj.name}=${curI}` : ''}${curJ !== null ? `, ${jObj.name}=${curJ}` : ''}.`
      : `Rolling 1D state over ${inputObj.name}[0..${n - 1}]${curI !== null ? `, active ${iObj.name}=${curI}` : ''}.`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live 1D DP / Prefix Strip</span>` +
      `<div class="pt-rich-meta-pills">${statePills}</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 540)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live 1D DP state">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar ${diagCls}">` +
      `<span>${esc(diagMsg)}</span>` +
      `<span class="pt-live-legend"><span><span class="pt-live-dot" style="background:rgba(21,128,61,0.28); border:1px solid var(--success);"></span>Updated</span><span><span class="pt-live-dot" style="background:rgba(2,132,199,0.24); border:1px solid var(--accent);"></span>Active</span></span>` +
      `</div>`
    );
  }

  // 7. Live Binary Heap Tree & Two-Heap Balance Visualiser
  function detectAndRenderLiveHeap(frame, lcNum) {
    const prims = extractPrimitivesMap(frame);
    const smallObj = findNamedAnyList(frame, ['small', 'max_heap', 'maxheap', 'lo', 'left_heap']);
    const largeObj = findNamedAnyList(frame, ['large', 'min_heap', 'minheap', 'hi', 'right_heap']);
    const singleObj = findNamedAnyList(frame, ['heap', 'hq', 'pq', 'min_heap', 'max_heap', 'minheap', 'maxheap', 'h']);
    const heapLcs = new Set([295, 502, 857, 215, 703, 347, 373, 621, 767, 1046]);

    const fmtHeapNode = (el, negated) => {
      if (typeof el === 'number') {
        const v = negated ? -el : el;
        return fmtCellVal(v);
      }
      if (Array.isArray(el) && el.length >= 2) {
        const p = typeof el[0] === 'number' && negated ? -el[0] : el[0];
        return `${fmtCellVal(p)}:${fmtCellVal(el[1])}`;
      }
      return fmtCellVal(el);
    };

    const drawHeapTreeSvg = (els, offsetX, boxW, title, negated, accentCol) => {
      const items = els.slice(0, 15);
      const count = items.length;
      let s = `<text x="${(offsetX + boxW / 2).toFixed(1)}" y="15" text-anchor="middle" font-size="10" font-weight="700" fill="${accentCol}" font-family="var(--font-sans)">${esc(title)} (${els.length})</text>`;
      if (!count) {
        s += `<text x="${(offsetX + boxW / 2).toFixed(1)}" y="74" text-anchor="middle" font-size="10" fill="var(--fg-muted)" font-family="var(--font-mono)">empty</text>`;
        return s;
      }
      const pos = [];
      for (let i = 0; i < count; i++) {
        const lvl = Math.floor(Math.log2(i + 1));
        const idxInLvl = i - ((1 << lvl) - 1);
        const slots = 1 << lvl;
        const cx = offsetX + ((idxInLvl + 0.5) / slots) * boxW;
        const cy = 38 + lvl * 36;
        pos.push({ x: cx, y: cy });
      }
      for (let i = 1; i < count; i++) {
        const p = Math.floor((i - 1) / 2);
        s += `<line x1="${pos[p].x.toFixed(1)}" y1="${pos[p].y.toFixed(1)}" x2="${pos[i].x.toFixed(1)}" y2="${pos[i].y.toFixed(1)}" stroke="var(--border-col)" stroke-width="1.3"></line>`;
      }
      for (let i = 0; i < count; i++) {
        const isRoot = i === 0;
        const lbl = fmtHeapNode(items[i], negated);
        const r = lbl.length > 4 ? 15 : 13;
        s +=
          `<circle cx="${pos[i].x.toFixed(1)}" cy="${pos[i].y.toFixed(1)}" r="${r}" fill="${isRoot ? `color-mix(in srgb, ${accentCol} 20%, var(--surface))` : 'var(--surface)'}" stroke="${isRoot ? accentCol : 'var(--border-col)'}" stroke-width="${isRoot ? 2 : 1.2}"></circle>` +
          `<text x="${pos[i].x.toFixed(1)}" y="${(pos[i].y + 3.8).toFixed(1)}" text-anchor="middle" font-size="${lbl.length > 4 ? 8.5 : 10}" font-weight="${isRoot ? '750' : '600'}" fill="${isRoot ? accentCol : 'var(--fg)'}" font-family="var(--font-mono)">${esc(lbl)}</text>`;
      }
      return s;
    };

    // Two-heap balanced view (e.g. LC 295 Find Median from Data Stream)
    if (smallObj && largeObj && (lcNum === 295 || ['small', 'max_heap', 'maxheap'].includes(smallObj.name.toLowerCase()))) {
      const sEls = smallObj.elements || [];
      const lEls = largeObj.elements || [];
      const sNeg = sEls.length > 0 && sEls.every((v) => typeof v === 'number' && v <= 0);
      const maxDepth = Math.max(
        sEls.length ? Math.floor(Math.log2(Math.min(15, sEls.length))) + 1 : 1,
        lEls.length ? Math.floor(Math.log2(Math.min(15, lEls.length))) + 1 : 1
      );
      const W = 440, H = Math.max(108, 36 + maxDepth * 36 + 12);
      const halfW = 200;
      let svg =
        drawHeapTreeSvg(sEls, 12, halfW, `Max-Heap (${smallObj.name})`, sNeg, 'var(--accent)') +
        `<line x1="220" y1="16" x2="220" y2="${H - 10}" stroke="var(--border-col)" stroke-width="1" stroke-dasharray="3 3"></line>` +
        drawHeapTreeSvg(lEls, 228, halfW, `Min-Heap (${largeObj.name})`, false, 'var(--success)');

      const diff = Math.abs(sEls.length - lEls.length);
      let medianTxt = '';
      let orderBroken = false;
      let sTopVal = null, lTopVal = null;
      if (sEls.length && typeof sEls[0] === 'number') {
        sTopVal = sNeg ? -sEls[0] : sEls[0];
        if (lEls.length && typeof lEls[0] === 'number') {
          lTopVal = lEls[0];
          if (sTopVal > lTopVal) orderBroken = true;
        }
        if (sEls.length > lEls.length) medianTxt = `median=${sTopVal}`;
        else if (lEls.length > sEls.length && lTopVal !== null) medianTxt = `median=${lTopVal}`;
        else if (lTopVal !== null) medianTxt = `median=${Number(((sTopVal + lTopVal) / 2).toFixed(2))}`;
      }
      const diagCls = orderBroken || diff > 1 ? 'is-warn' : 'is-ok';
      const diagMsg = orderBroken
        ? `Order step in progress: max(${smallObj.name})=${sTopVal} > min(${largeObj.name})=${lTopVal} (move root to ${largeObj.name} next).`
        : diff > 1
        ? `Unbalanced heaps (|${smallObj.name}|=${sEls.length}, |${largeObj.name}|=${lEls.length}): rebalance by moving root to the smaller side.`
        : `Balanced two-heap split (${sEls.length} vs ${lEls.length})${medianTxt ? `, current ${medianTxt}` : ''}${sNeg ? ' (negated max-heap values shown positive)' : ''}.`;

      return (
        `<div class="pt-rich-header">` +
        `<span class="pt-rich-title">Live Two-Heap Balance Visualiser</span>` +
        `<div class="pt-rich-meta-pills">` +
        (medianTxt ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">${esc(medianTxt)}</span>` : '') +
        (prims.x !== undefined ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">x=${esc(fmtCellVal(prims.x))}</span>` : '') +
        `</div>` +
        `</div>` +
        `<div class="pt-rich-canvas-scroll">` +
        `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live two-heap balance">${svg}</svg>` +
        `</div>` +
        `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
      );
    }

    // Single heap tree view
    if (singleObj && singleObj.elements.length >= 1 && singleObj.elements.length <= 20 && (heapLcs.has(lcNum) || ['heap', 'hq', 'pq', 'min_heap', 'max_heap'].includes(singleObj.name.toLowerCase()))) {
      const els = singleObj.elements;
      if (!els.every((e) => typeof e === 'number' || (Array.isArray(e) && e.length === 2))) return '';
      const isMax = /max/i.test(singleObj.name) || (els.every((v) => typeof v === 'number' && v <= 0) && els.some((v) => v < 0));
      const depth = Math.floor(Math.log2(Math.min(15, els.length))) + 1;
      const W = 380, H = Math.max(106, 36 + depth * 36 + 12);
      const svg = drawHeapTreeSvg(els, 16, W - 32, `${isMax ? 'Max-Heap' : 'Min-Heap'}: ${singleObj.name}`, isMax && els.every((v) => typeof v === 'number' && v <= 0), 'var(--accent)');
      return (
        `<div class="pt-rich-header">` +
        `<span class="pt-rich-title">Live Binary Heap Tree: <code>${esc(singleObj.name)}</code></span>` +
        `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">top=${esc(fmtHeapNode(els[0], false))}</span></div>` +
        `</div>` +
        `<div class="pt-rich-canvas-scroll">` +
        `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live binary heap tree">${svg}</svg>` +
        `</div>` +
        `<div class="pt-live-diag-bar"><span>Root node sits at index 0; parent i connects to children 2i+1 and 2i+2.</span></div>`
      );
    }
    return '';
  }

  // 8a. Live N-Queens & Sudoku Board Visualiser (LC 51, 52, 36, 37)
  function detectAndRenderLiveBoardPuzzle(frame, lcNum) {
    const prims = extractPrimitivesMap(frame);

    // N-Queens (LC 51, 52)
    if (lcNum === 51 || lcNum === 52) {
      const gObj = findNamedAnyList(frame, ['g', 'board', 'grid']);
      const nObj = pickNamedNumber(prims, ['n']);
      const N = gObj && Array.isArray(gObj.elements) && gObj.elements.length >= 4 && gObj.elements.length <= 9
        ? gObj.elements.length
        : (nObj && nObj.val >= 4 && nObj.val <= 9 ? nObj.val : 0);
      if (N) {
        const queens = [];
        if (gObj && gObj.elements.every((r) => Array.isArray(r) && r.length === N)) {
          for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
              if (gObj.elements[r][c] === 'Q') queens.push([r, c]);
            }
          }
        }
        const curR = pickNamedNumber(prims, ['i', 'r', 'row']);
        const curC = pickNamedNumber(prims, ['j', 'c', 'col']);
        const cr = curR && Number.isInteger(curR.val) && curR.val >= 0 && curR.val < N ? curR.val : null;
        const cc = curC && Number.isInteger(curC.val) && curC.val >= 0 && curC.val < N ? curC.val : null;

        const isAttacked = (r, c) =>
          queens.some(([qr, qc]) => (qr !== r || qc !== c) && (qr === r || qc === c || Math.abs(qr - r) === Math.abs(qc - c)));

        const cell = Math.min(36, Math.floor(252 / N));
        const pad = 22;
        const size = N * cell;
        const W = size + pad * 2, H = size + pad * 2;
        let svg = '';
        for (let r = 0; r < N; r++) {
          svg += `<text x="${pad - 7}" y="${pad + r * cell + cell / 2 + 3.5}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${r}</text>`;
          for (let c = 0; c < N; c++) {
            if (r === 0) {
              svg += `<text x="${pad + c * cell + cell / 2}" y="${pad - 6}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${c}</text>`;
            }
            const x = pad + c * cell, y = pad + r * cell;
            const hasQ = queens.some(([qr, qc]) => qr === r && qc === c);
            const isCur = r === cr && c === cc;
            const atk = isAttacked(r, c);
            const darkSq = (r + c) % 2 === 1;
            let fill = darkSq ? 'var(--surface-2)' : 'var(--surface)';
            if (hasQ) fill = 'rgba(21, 128, 61, 0.24)';
            else if (isCur && atk) fill = 'rgba(220, 38, 38, 0.28)';
            else if (isCur) fill = 'rgba(2, 132, 199, 0.24)';
            else if (atk) fill = 'rgba(220, 38, 38, 0.10)';
            const stroke = isCur ? (atk ? 'var(--danger, #dc2626)' : 'var(--accent)') : 'var(--border-col)';
            svg += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${fill}" stroke="${stroke}" stroke-width="${isCur ? 2 : 0.8}"></rect>`;
            if (hasQ) {
              svg += `<text x="${x + cell / 2}" y="${y + cell / 2 + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="var(--success)" font-family="var(--font-mono)">Q</text>`;
            } else if (isCur) {
              svg += `<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="4.5" fill="${atk ? 'var(--danger, #dc2626)' : 'var(--accent)'}"></circle>`;
            }
          }
        }
        svg += `<rect x="${pad}" y="${pad}" width="${size}" height="${size}" fill="none" stroke="var(--fg-muted)" stroke-width="1.2" rx="2"></rect>`;
        const ansObj = findNamedAnyList(frame, ['ans', 'res', 'solutions']);
        const curAtk = cr !== null && cc !== null && isAttacked(cr, cc);
        const diagCls = queens.length === N ? 'is-ok' : curAtk ? 'is-danger' : '';
        const diagMsg = queens.length === N
          ? `Valid ${N}-Queens placement found (${queens.length}/${N} queens safe).`
          : cr !== null && cc !== null
          ? `Testing (${cr}, ${cc}): ${curAtk ? 'under attack by an existing queen (prune branch)' : 'safe square'}.`
          : `${queens.length} of ${N} queens placed; shaded red squares are under attack.`;

        return (
          `<div class="pt-rich-header">` +
          `<span class="pt-rich-title">Live N-Queens Board (${N} x ${N})</span>` +
          `<div class="pt-rich-meta-pills">` +
          `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">Queens ${queens.length}/${N}</span>` +
          (ansObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">Solutions ${ansObj.elements.length}</span>` : '') +
          `</div>` +
          `</div>` +
          `<div class="pt-rich-canvas-scroll">` +
          `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 300)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live N-Queens board">${svg}</svg>` +
          `</div>` +
          `<div class="pt-live-diag-bar ${diagCls}">` +
          `<span>${esc(diagMsg)}</span>` +
          `<span class="pt-live-legend"><span><span class="pt-live-dot" style="background:rgba(21,128,61,0.30); border:1px solid var(--success);"></span>Queen</span><span><span class="pt-live-dot" style="background:rgba(220,38,38,0.18); border:1px solid var(--danger);"></span>Attacked</span></span>` +
          `</div>`
        );
      }
    }

    // Sudoku (LC 36, 37)
    if (lcNum === 36 || lcNum === 37) {
      const bObj = findNamedAnyList(frame, ['board', 'grid']);
      if (bObj && bObj.elements.length === 9 && bObj.elements.every((r) => Array.isArray(r) && r.length === 9)) {
        const curR = pickNamedNumber(prims, ['r', 'i', 'row']);
        const curC = pickNamedNumber(prims, ['c', 'j', 'col']);
        const cr = curR && Number.isInteger(curR.val) ? curR.val : -1;
        const cc = curC && Number.isInteger(curC.val) ? curC.val : -1;
        const cell = 24, pad = 10, size = 9 * cell;
        const W = size + pad * 2, H = size + pad * 2;
        let svg = '';
        for (let r = 0; r < 9; r++) {
          for (let c = 0; c < 9; c++) {
            const x = pad + c * cell, y = pad + r * cell;
            const v = String(bObj.elements[r][c] ?? '.');
            const isCur = r === cr && c === cc;
            const sameBox = cr >= 0 && cc >= 0 && Math.floor(r / 3) === Math.floor(cr / 3) && Math.floor(c / 3) === Math.floor(cc / 3);
            const peer = !isCur && (r === cr || c === cc || sameBox);
            const fill = isCur ? 'rgba(2,132,199,0.26)' : peer ? 'rgba(2,132,199,0.07)' : 'var(--surface)';
            svg += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${fill}" stroke="var(--border-col)" stroke-width="0.7"></rect>`;
            if (v !== '.' && v !== '0') {
              svg += `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" font-size="11" font-weight="${isCur ? '800' : '600'}" fill="${isCur ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(v)}</text>`;
            }
          }
        }
        for (let k = 0; k <= 9; k += 3) {
          const p = pad + k * cell;
          svg +=
            `<line x1="${p}" y1="${pad}" x2="${p}" y2="${pad + size}" stroke="var(--fg)" stroke-width="1.6"></line>` +
            `<line x1="${pad}" y1="${p}" x2="${pad + size}" y2="${p}" stroke="var(--fg)" stroke-width="1.6"></line>`;
        }
        return (
          `<div class="pt-rich-header"><span class="pt-rich-title">Live Sudoku Board (9 x 9)</span>` +
          (cr >= 0 && cc >= 0 ? `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">cell (${cr}, ${cc})</span></div>` : '') +
          `</div>` +
          `<div class="pt-rich-canvas-scroll"><svg class="pt-live-area-svg" style="max-width:260px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live Sudoku board">${svg}</svg></div>`
        );
      }
    }
    return '';
  }

  // 8b. Live Prefix Trie Tree Visualiser (LC 208, 211, 212)
  function detectAndRenderLiveTrie(frame, lcNum, history) {
    const objs = frame?.heapObjects || [];
    const hasTrieObj = objs.some((o) =>
      o.type === 'instance' && (
        /trie/i.test(String(o.className || '')) ||
        (Array.isArray(o.fields) && o.fields.some((f) => f.name === 'children') && o.fields.some((f) => /end|word/i.test(f.name)))
      )
    );
    if (!hasTrieObj && ![208, 211, 212].includes(lcNum)) return '';

    // Build Trie model by inspecting both live dict children AND replayed inserted words in history
    const root = { ch: 'root', end: false, children: new Map() };
    const insertWord = (w, markEnd) => {
      if (typeof w !== 'string' || !w.length || w.length > 16) return;
      let cur = root;
      for (const ch of w) {
        if (!cur.children.has(ch)) cur.children.set(ch, { ch, end: false, children: new Map() });
        cur = cur.children.get(ch);
      }
      if (markEnd) cur.end = true;
    };

    // Walk dict-based TrieNode objects if present
    const byId = new Map(objs.map((o) => [o.id, o]));
    const walkObjTrie = (objId, targetNode, depth, seen) => {
      if (!objId || seen.has(objId) || depth > 10) return;
      seen.add(objId);
      const obj = byId.get(objId);
      if (!obj || obj.type !== 'instance') return;
      const endF = (obj.fields || []).find((f) => /end|word/i.test(f.name));
      if (endF && endF.value === true) targetNode.end = true;
      const chF = (obj.fields || []).find((f) => f.name === 'children');
      if (chF && chF.kind === 'ref' && byId.has(chF.refId)) {
        const cObj = byId.get(chF.refId);
        if (cObj.type === 'dict' && Array.isArray(cObj.entries)) {
          for (const [k, v] of cObj.entries.slice(0, 10)) {
            const key = String(k).slice(0, 2);
            if (!targetNode.children.has(key)) targetNode.children.set(key, { ch: key, end: false, children: new Map() });
            if (typeof v === 'string' && byId.has(v)) walkObjTrie(v, targetNode.children.get(key), depth + 1, seen);
          }
        }
      }
    };
    const rootCandidate = objs.find((o) => o.type === 'instance' && /trie/i.test(String(o.className || '')));
    if (rootCandidate) walkObjTrie(rootCandidate.id, root, 0, new Set());

    // Replay inserted words across history frames (handles 26-char list children cleanly)
    const insertedWords = new Set();
    const { frames, idx } = history;
    for (let k = 0; k <= idx && k < frames.length; k++) {
      const fr = frames[k];
      const fn = String(fr?.funcName || '').toLowerCase();
      const wObj = findNamedString(fr, ['word', 'w']);
      if (wObj && (fn.includes('insert') || fn.includes('add'))) {
        insertedWords.add(wObj.val);
        insertWord(wObj.val, true);
      }
    }
    const activeStrObj = findNamedString(frame, ['word', 'prefix', 'w']);
    const activeCharObj = findNamedString(frame, ['c', 'ch']);
    const activeWord = activeStrObj ? activeStrObj.val : '';
    if (activeWord && !root.children.size) insertWord(activeWord, false);
    if (!root.children.size) return '';

    // Layout trie nodes via leaf-count DFS (cap 26 nodes)
    const flatNodes = [];
    const flatEdges = [];
    let nextLeafX = 0;
    const layout = (node, depth, pathStr) => {
      if (flatNodes.length >= 26) return null;
      const entry = { node, depth, pathStr, x: 0, y: 26 + depth * 36 };
      flatNodes.push(entry);
      const kids = Array.from(node.children.entries()).slice(0, 6);
      const childEntries = [];
      for (const [ch, child] of kids) {
        const ce = layout(child, depth + 1, pathStr + ch);
        if (ce) {
          childEntries.push(ce);
          flatEdges.push({ from: entry, to: ce, ch });
        }
      }
      if (!childEntries.length) {
        entry.x = nextLeafX++;
      } else {
        entry.x = (childEntries[0].x + childEntries[childEntries.length - 1].x) / 2;
      }
      return entry;
    };
    layout(root, 0, '');

    const cols = Math.max(1, nextLeafX);
    const maxDepth = Math.max(1, ...flatNodes.map((n) => n.depth));
    const W = Math.max(300, Math.min(500, cols * 58 + 56));
    const H = 36 + maxDepth * 36 + 24;
    const xOf = (slot) => 34 + (cols === 1 ? (W - 68) / 2 : (slot / (cols - 1)) * (W - 68));

    let svg = '';
    for (const e of flatEdges) {
      const x1 = xOf(e.from.x), y1 = e.from.y;
      const x2 = xOf(e.to.x), y2 = e.to.y;
      const onPath = activeWord && activeWord.startsWith(e.to.pathStr);
      svg +=
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${onPath ? 'var(--accent)' : 'var(--border-col)'}" stroke-width="${onPath ? 2 : 1.3}"></line>` +
        `<text x="${((x1 + x2) / 2 + 7).toFixed(1)}" y="${((y1 + y2) / 2 + 2).toFixed(1)}" font-size="9.5" font-weight="700" fill="${onPath ? 'var(--accent)' : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${esc(e.ch)}</text>`;
    }
    for (const n of flatNodes) {
      const cx = xOf(n.x), cy = n.y;
      const onPath = activeWord && (n.pathStr === '' || activeWord.startsWith(n.pathStr));
      const isEnd = n.node.end;
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="12" fill="${isEnd ? 'rgba(21,128,61,0.20)' : onPath ? 'rgba(2,132,199,0.16)' : 'var(--surface)'}" stroke="${isEnd ? 'var(--success)' : onPath ? 'var(--accent)' : 'var(--border-col)'}" stroke-width="${isEnd || onPath ? 1.9 : 1.2}"></circle>` +
        (isEnd ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="none" stroke="var(--success)" stroke-width="0.9" stroke-dasharray="2 1.5"></circle>` : '') +
        `<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="${n.depth === 0 ? 8 : 10}" font-weight="700" fill="${isEnd ? 'var(--success)' : onPath ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(n.depth === 0 ? 'root' : n.node.ch)}</text>`;
    }

    const fnName = frame?.funcName || 'Trie';
    const diagMsg = activeWord
      ? `Running ${fnName}("${activeWord}")${activeCharObj ? ` at char '${activeCharObj.val}'` : ''}; green double-rings mark complete words (is_end=True).`
      : `Prefix tree holds ${insertedWords.size} inserted word${insertedWords.size === 1 ? '' : 's'}.`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Prefix Trie Visualiser</span>` +
      `<div class="pt-rich-meta-pills">` +
      `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${flatNodes.length} nodes</span>` +
      (activeWord ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--accent);">${esc(fnName)}("${esc(activeWord)}")</span>` : '') +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live prefix trie tree">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar"><span>${esc(diagMsg)}</span></div>`
    );
  }

  // 8c. Live Union-Find (DSU) Component Forest Visualiser
  function detectAndRenderLiveDSU(frame, lcNum) {
    const dsuLcs = new Set([684, 685, 721, 547, 323, 261, 399, 765, 1319]);
    const pObj = findNamedList(frame, ['parent', 'p', 'uf', 'fa', 'roots']);
    const edgesObj = findNamedAnyList(frame, ['edges', 'connections', 'pairs']);
    if (!pObj || pObj.elements.length < 3 || pObj.elements.length > 14) return '';
    if (!dsuLcs.has(lcNum) && !(edgesObj && ['parent', 'uf', 'fa'].includes(pObj.name.toLowerCase()))) return '';

    const p = pObj.elements;
    const n = p.length;
    const oneIndexed = p.every((v) => Number.isInteger(v) && v >= 1 && v <= n) && p[0] !== 0;
    const zeroIndexed = p.every((v) => Number.isInteger(v) && v >= 0 && v < n);
    if (!oneIndexed && !zeroIndexed) return '';

    const offset = oneIndexed ? 1 : 0;
    const findRoot = (idx) => {
      let cur = idx;
      const seen = new Set();
      while (!seen.has(cur)) {
        seen.add(cur);
        const nxt = p[cur] - offset;
        if (nxt === cur || nxt < 0 || nxt >= n) break;
        cur = nxt;
      }
      return cur;
    };

    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const rt = findRoot(i);
      if (!groups.has(rt)) groups.set(rt, []);
      groups.get(rt).push(i);
    }

    const prims = extractPrimitivesMap(frame);
    const activeNodes = new Set();
    for (const k of ['x', 'y', 'u', 'v', 'a', 'b', 'px', 'py', 'pa', 'pb']) {
      if (Number.isInteger(prims[k])) activeNodes.add(prims[k] - offset);
    }

    const palette = ['var(--accent)', 'var(--success)', 'var(--warn, #d97706)', 'var(--violet, #7c3aed)', 'var(--danger, #dc2626)', 'var(--fg-secondary)'];
    const compColor = new Map();
    let ci = 0;
    for (const rt of groups.keys()) {
      compColor.set(rt, palette[ci % palette.length]);
      ci++;
    }

    const stepX = Math.min(54, Math.max(38, Math.floor(420 / n)));
    const padL = 28, padR = 28;
    const W = Math.max(300, padL + (n - 1) * stepX + padR);
    const H = 122;
    const nodeY = 74;

    let svg = `<defs><marker id="pt-dsu-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--fg-muted)"></path></marker></defs>`;

    for (let i = 0; i < n; i++) {
      const parentIdx = p[i] - offset;
      const x1 = padL + i * stepX;
      if (parentIdx !== i && parentIdx >= 0 && parentIdx < n) {
        const x2 = padL + parentIdx * stepX;
        const arcH = Math.max(20, 52 - Math.abs(parentIdx - i) * 5);
        svg += `<path d="M ${x1.toFixed(1)} ${nodeY - 15} Q ${((x1 + x2) / 2).toFixed(1)} ${arcH} ${x2.toFixed(1)} ${nodeY - 16}" fill="none" stroke="var(--fg-muted)" stroke-width="1.4" marker-end="url(#pt-dsu-arr)"></path>`;
      }
    }

    for (let i = 0; i < n; i++) {
      const cx = padL + i * stepX;
      const rt = findRoot(i);
      const col = compColor.get(rt);
      const isRoot = (p[i] - offset) === i;
      const isAct = activeNodes.has(i);
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${nodeY}" r="14" fill="${isAct ? `color-mix(in srgb, ${col} 24%, var(--surface))` : `color-mix(in srgb, ${col} 10%, var(--surface))`}" stroke="${col}" stroke-width="${isRoot || isAct ? 2.1 : 1.3}"></circle>` +
        (isRoot ? `<circle cx="${cx.toFixed(1)}" cy="${nodeY}" r="17.5" fill="none" stroke="${col}" stroke-width="0.9" stroke-dasharray="2.5 2"></circle>` : '') +
        `<text x="${cx.toFixed(1)}" y="${nodeY + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--fg)" font-family="var(--font-mono)">${i + offset}</text>` +
        `<text x="${cx.toFixed(1)}" y="${nodeY + 28}" text-anchor="middle" font-size="8.5" fill="${isRoot ? col : 'var(--fg-muted)'}" font-family="var(--font-mono)">${isRoot ? 'root' : `p=${p[i]}`}</text>`;
    }

    // Check if active edge (a, b) or (u, v) is already connected (cycle!)
    const uVal = prims.u !== undefined ? prims.u : prims.a;
    const vVal = prims.v !== undefined ? prims.v : prims.b;
    let cycleEdge = false;
    if (Number.isInteger(uVal) && Number.isInteger(vVal)) {
      const ui = uVal - offset, vi = vVal - offset;
      if (ui >= 0 && ui < n && vi >= 0 && vi < n && findRoot(ui) === findRoot(vi)) {
        cycleEdge = true;
      }
    }
    const diagCls = cycleEdge ? 'is-danger' : '';
    const diagMsg = cycleEdge
      ? `Redundant edge (${uVal}, ${vVal}): both nodes already belong to component root ${findRoot(uVal - offset) + offset}!`
      : `${groups.size} disjoint component${groups.size === 1 ? '' : 's'} across ${n} nodes (dashed rings mark component roots).`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Union-Find Forest: <code>${esc(pObj.name)}</code></span>` +
      `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${groups.size} components</span></div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 520)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live Union-Find forest">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar ${diagCls}"><span>${esc(diagMsg)}</span></div>`
    );
  }

  // 8d. Live 2D Coordinate Plane Visualiser (LC 1584, 149, 587, 973, 2013)
  function detectAndRenderLive2DPoints(frame, lcNum) {
    const geomLcs = new Set([149, 587, 973, 1584, 2013, 939]);
    const ptsObj = findNamedAnyList(frame, ['points', 'trees', 'pts', 'coords']);
    if (!ptsObj) return '';
    const pts = (ptsObj.elements || []).filter((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number');
    if (pts.length < 2 || pts.length > 24) return '';
    if (!geomLcs.has(lcNum) && !['points', 'trees', 'coords'].includes(ptsObj.name.toLowerCase())) return '';

    const prims = extractPrimitivesMap(frame);
    const visObj = findNamedAnyList(frame, ['vis', 'visited']);
    const lowerObj = findNamedAnyList(frame, ['lower', 'lo_hull', 'hull']);
    const upperObj = findNamedAnyList(frame, ['upper', 'up_hull']);
    const candPObj = findNamedAnyList(frame, ['p', 'pt', 'cur']);
    const iObj = pickNamedNumber(prims, ['i']);
    const jObj = pickNamedNumber(prims, ['j']);
    const bestObj = pickNamedNumber(prims, ['best', 'ans', 'res', 'cost']);

    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    if (lcNum === 973) { xs.push(0); ys.push(0); }
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const padX = Math.max(1, (maxX - minX) * 0.14);
    const padY = Math.max(1, (maxY - minY) * 0.18);
    const loX = minX - padX, hiX = maxX + padX;
    const loY = minY - padY, hiY = maxY + padY;

    const W = 380, H = 186, padL = 34, padR = 20, padT = 16, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = (x) => padL + ((x - loX) / Math.max(1e-6, hiX - loX)) * plotW;
    const yOf = (y) => padT + plotH - ((y - loY) / Math.max(1e-6, hiY - loY)) * plotH;

    let svg =
      `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" fill="var(--surface)" stroke="var(--border-col)" stroke-width="0.9"></rect>` +
      `<text x="${padL}" y="${H - 8}" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">x:${minX}</text>` +
      `<text x="${W - padR}" y="${H - 8}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">x:${maxX}</text>` +
      `<text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${maxY}</text>` +
      `<text x="${padL - 5}" y="${padT + plotH}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${minY}</text>`;

    // Convex hull polylines (LC 587)
    const drawPoly = (arrObj, col) => {
      if (!arrObj) return '';
      const valid = arrObj.elements.filter((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number');
      if (valid.length < 2) return '';
      const str = valid.map((p) => `${xOf(p[0]).toFixed(1)},${yOf(p[1]).toFixed(1)}`).join(' ');
      return `<polyline points="${str}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"></polyline>`;
    };
    svg += drawPoly(lowerObj, 'var(--accent)');
    svg += drawPoly(upperObj, 'var(--success)');

    // Active candidate pair edge (LC 149 collinear line or LC 1584 MST edge)
    const ci = iObj && Number.isInteger(iObj.val) && iObj.val >= 0 && iObj.val < pts.length ? iObj.val : null;
    const cj = jObj && Number.isInteger(jObj.val) && jObj.val >= 0 && jObj.val < pts.length ? jObj.val : null;
    let pairNote = '';
    if (ci !== null && cj !== null && ci !== cj) {
      const p1 = pts[ci], p2 = pts[cj];
      const dist = Math.abs(p1[0] - p2[0]) + Math.abs(p1[1] - p2[1]);
      svg +=
        `<line x1="${xOf(p1[0]).toFixed(1)}" y1="${yOf(p1[1]).toFixed(1)}" x2="${xOf(p2[0]).toFixed(1)}" y2="${yOf(p2[1]).toFixed(1)}" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="4 3"></line>` +
        (lcNum === 1584
          ? `<text x="${((xOf(p1[0]) + xOf(p2[0])) / 2).toFixed(1)}" y="${((yOf(p1[1]) + yOf(p2[1])) / 2 - 5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--accent)" font-family="var(--font-mono)">d=${dist}</text>`
          : '');
      pairNote = lcNum === 1584
        ? `Edge (${p1[0]},${p1[1]}) to (${p2[0]},${p2[1]}): Manhattan distance ${dist}.`
        : `Checking slope between P${ci}(${p1[0]},${p1[1]}) and P${cj}(${p2[0]},${p2[1]}).`;
    }

    // Origin rays for K Closest (LC 973)
    if (lcNum === 973) {
      const ox = xOf(0), oy = yOf(0);
      pts.forEach((p) => {
        svg += `<line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${xOf(p[0]).toFixed(1)}" y2="${yOf(p[1]).toFixed(1)}" stroke="var(--border-col)" stroke-width="1" stroke-dasharray="3 2"></line>`;
      });
      svg += `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="3.5" fill="var(--fg-muted)"></circle>`;
    }

    const candPt = candPObj && candPObj.elements.length === 2 && typeof candPObj.elements[0] === 'number' ? candPObj.elements : null;
    pts.forEach((p, idx) => {
      const cx = xOf(p[0]), cy = yOf(p[1]);
      const isVis = visObj && visObj.elements[idx] === true;
      const isCand = candPt && p[0] === candPt[0] && p[1] === candPt[1];
      const isPair = idx === ci || idx === cj;
      const col = isCand ? 'var(--warn, #d97706)' : isPair ? 'var(--accent)' : isVis ? 'var(--success)' : 'var(--fg)';
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isCand || isPair ? 5 : 3.8}" fill="${isCand || isPair || isVis ? col : 'var(--surface)'}" stroke="${col}" stroke-width="1.6"></circle>` +
        `<text x="${(cx + 6).toFixed(1)}" y="${(cy - 5).toFixed(1)}" font-size="8.5" font-weight="${isCand || isPair ? '700' : '500'}" fill="${isCand || isPair ? col : 'var(--fg-secondary)'}" font-family="var(--font-mono)">(${p[0]},${p[1]})</text>`;
    });

    const diagMsg = pairNote ||
      (lowerObj || upperObj
        ? `Convex hull chains: lower=${lowerObj ? lowerObj.elements.length : 0} pts (blue), upper=${upperObj ? upperObj.elements.length : 0} pts (green)${candPt ? `, testing (${candPt[0]},${candPt[1]})` : ''}.`
        : `Plotting ${pts.length} coordinates in 2D space.`);

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live 2D Coordinate Plane: <code>${esc(ptsObj.name)}</code></span>` +
      `<div class="pt-rich-meta-pills">` +
      (bestObj ? `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px; color:var(--success);">${esc(bestObj.name)}=${bestObj.val}</span>` : '') +
      `<span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${pts.length} pts</span>` +
      `</div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live 2D coordinate plane">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar"><span>${esc(diagMsg)}</span></div>`
    );
  }

  // 8e. Live Binary Bitmask Ribbon Visualiser
  function detectAndRenderLiveBitmask(frame, lcNum) {
    const bitLcs = new Set([847, 1125, 136, 137, 260, 190, 191, 201, 268, 338, 371]);
    const prims = extractPrimitivesMap(frame);
    const bitNames = ['mask', 'full_mask', 'new_mask', 'next_mask', 'bitmask', 'ones', 'twos', 'x', 'xor', 'res', 'ans', 'n'];
    const rows = [];
    for (const nm of bitNames) {
      for (const [k, v] of Object.entries(prims)) {
        if (k.toLowerCase() === nm && typeof v === 'number' && Number.isInteger(v)) {
          if (!rows.some((r) => r.name === k)) rows.push({ name: k, val: v });
        }
      }
      if (rows.length >= 4) break;
    }
    const hasExplicitMask = rows.some((r) => ['mask', 'full_mask', 'new_mask', 'next_mask', 'bitmask', 'ones', 'twos'].includes(r.name.toLowerCase()));
    if (!rows.length || (!bitLcs.has(lcNum) && !hasExplicitMask)) return '';

    const nVal = Number.isInteger(prims.n) && prims.n >= 2 && prims.n <= 12 ? prims.n : null;
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.val)));
    let bits = 8;
    if (nVal && prims.full_mask === (1 << nVal) - 1) bits = nVal;
    else if (maxAbs < 16) bits = 4;
    else if (maxAbs < 256) bits = 8;
    else bits = 12;

    const cell = 24, padL = 78, padR = 54, rowH = 26, padT = 18;
    const W = padL + bits * cell + padR;
    const H = padT + rows.length * rowH + 14;

    let svg = '';
    for (let b = bits - 1; b >= 0; b--) {
      const x = padL + (bits - 1 - b) * cell;
      svg += `<text x="${x + cell / 2}" y="12" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">b${b}</text>`;
    }

    rows.forEach((row, ri) => {
      const y = padT + ri * rowH;
      const unsigned = row.val >>> 0;
      svg += `<text x="${padL - 8}" y="${y + 15.5}" text-anchor="end" font-size="9.5" font-weight="650" fill="var(--fg-secondary)" font-family="var(--font-mono)">${esc(row.name)}</text>`;
      for (let b = bits - 1; b >= 0; b--) {
        const x = padL + (bits - 1 - b) * cell;
        const bit = (unsigned >>> b) & 1;
        svg +=
          `<rect x="${x + 1.5}" y="${y + 1}" width="${cell - 3}" height="20" rx="3.5" fill="${bit ? 'rgba(2, 132, 199, 0.24)' : 'var(--surface)'}" stroke="${bit ? 'var(--accent)' : 'var(--border-col)'}" stroke-width="${bit ? 1.5 : 0.9}"></rect>` +
          `<text x="${x + cell / 2}" y="${y + 15}" text-anchor="middle" font-size="10.5" font-weight="${bit ? '750' : '450'}" fill="${bit ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${bit}</text>`;
      }
      svg += `<text x="${padL + bits * cell + 8}" y="${y + 15.5}" font-size="9.5" font-weight="600" fill="var(--fg)" font-family="var(--font-mono)">= ${row.val}</text>`;
    });

    const maskRow = rows.find((r) => r.name.toLowerCase() === 'mask');
    const popcount = (x) => {
      let c = 0, v = x >>> 0;
      while (v) { v &= v - 1; c++; }
      return c;
    };
    const diagMsg = maskRow && nVal
      ? `Bitmask has ${popcount(maskRow.val)} / ${nVal} bits set${prims.u !== undefined ? `, current node u=${prims.u}` : ''}.`
      : `Live ${bits}-bit binary state for ${rows.map((r) => r.name).join(', ')}.`;

    return (
      `<div class="pt-rich-header">` +
      `<span class="pt-rich-title">Live Bitmask Ribbon Visualiser</span>` +
      `<div class="pt-rich-meta-pills"><span class="stat-pill tabular" style="font-size:10px; padding:1px 6px;">${bits}-bit view</span></div>` +
      `</div>` +
      `<div class="pt-rich-canvas-scroll">` +
      `<svg class="pt-live-area-svg" style="max-width:${Math.min(W, 480)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live binary bitmask state">${svg}</svg>` +
      `</div>` +
      `<div class="pt-live-diag-bar"><span>${esc(diagMsg)}</span></div>`
    );
  }

  function detectAndRenderLivePriorityVisual(frame, prevFrame) {
    const prob = B()?.currentProblem?.() || null;
    const lcNum = extractProblemLcNum(prob);
    const history = getActiveTraceHistory(frame);
    const ctxFrame = buildContextFrame(frame);

    const linkedList = detectAndRenderLiveLinkedList(ctxFrame, lcNum);
    if (linkedList) return linkedList;

    const trie = detectAndRenderLiveTrie(ctxFrame, lcNum, history);
    if (trie) return trie;

    const boardPuzzle = detectAndRenderLiveBoardPuzzle(ctxFrame, lcNum);
    if (boardPuzzle) return boardPuzzle;

    if (lcNum === 42) {
      const arr = findPrimaryNumericList(ctxFrame, ['height', 'heights', 'bars', 'elevation', 'nums']);
      if (arr && arr.elements.length >= 3) {
        return renderLiveTrappingRainHtml(arr.elements, ctxFrame, prevFrame, history);
      }
    }
    if (lcNum === 11) {
      const arr = findPrimaryNumericList(ctxFrame, ['height', 'heights', 'bars', 'nums']);
      if (arr && arr.elements.length >= 2) {
        return renderLiveContainerWaterHtml(arr.elements, ctxFrame, history);
      }
    }
    if (lcNum === 84) {
      const arr = findPrimaryNumericList(ctxFrame, ['heights', 'height', 'bars', 'nums']);
      if (arr && arr.elements.length >= 2) {
        return renderLiveHistogramHtml(arr.elements, ctxFrame);
      }
    }
    if ([121, 122, 123, 188, 309].includes(lcNum)) {
      const arr = findPrimaryNumericList(ctxFrame, ['prices', 'nums', 'arr']);
      if (arr && arr.elements.length >= 2) {
        return renderLiveStockHtml(arr.elements, ctxFrame);
      }
    }

    const intervals = detectAndRenderLiveIntervals(ctxFrame, lcNum);
    if (intervals) return intervals;

    const pts2D = detectAndRenderLive2DPoints(ctxFrame, lcNum);
    if (pts2D) return pts2D;

    const dsu = detectAndRenderLiveDSU(ctxFrame, lcNum);
    if (dsu) return dsu;

    const heap = detectAndRenderLiveHeap(ctxFrame, lcNum);
    if (heap) return heap;

    const mono = detectAndRenderLiveMonoStackDeque(ctxFrame, prevFrame, lcNum);
    if (mono) return mono;

    const bsearch = detectAndRenderLiveBinarySearch(ctxFrame, lcNum, history);
    if (bsearch) return bsearch;

    const bitmask = detectAndRenderLiveBitmask(ctxFrame, lcNum);
    if (bitmask) return bitmask;

    return '';
  }

  function detectAndRenderLive1DVisual(frame, prevFrame) {
    const prob = B()?.currentProblem?.() || null;
    const lcNum = extractProblemLcNum(prob);
    const history = getActiveTraceHistory(frame);
    const ctxFrame = buildContextFrame(frame);

    const strVis = detectAndRenderLiveStringVisual(ctxFrame, prevFrame, lcNum, history);
    if (strVis) return strVis;

    const dp1D = detectAndRenderLive1DDP(ctxFrame, prevFrame, lcNum);
    if (dp1D) return dp1D;

    // General 1D bar/window overlay when frame has a 1D numeric array and at least 2 active pointers (including slow/fast)
    const arr = findPrimaryNumericList(ctxFrame, ['nums', 'height', 'heights', 'arr', 'mountainArr', 'temperatures', 'piles', 'stones', 'prices']);
    if (arr && arr.elements.length >= 3 && arr.elements.length <= 20) {
      const prims = extractPrimitivesMap(ctxFrame);
      const ptrHits = [
        pickNamedNumber(prims, ['l', 'left', 'lo', 'low', 'start', 'slow']),
        pickNamedNumber(prims, ['r', 'right', 'hi', 'high', 'end', 'fast']),
        pickNamedNumber(prims, ['mid', 'm']),
        pickNamedNumber(prims, ['i', 'idx']),
        pickNamedNumber(prims, ['j']),
      ].filter((x) => x && Number.isInteger(x.val) && x.val >= 0 && x.val < arr.elements.length);
      const distinctNames = new Set(ptrHits.map((x) => x.name));
      if (distinctNames.size >= 2) {
        return renderLiveArrayWindowHtml(arr, ctxFrame);
      }
    }
    return '';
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
    const priorityVis = detectAndRenderLivePriorityVisual(frame, prevFrame);
    if (priorityVis) {
      renderRichContent(priorityVis);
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
    const live1D = detectAndRenderLive1DVisual(frame, prevFrame);
    if (live1D) {
      renderRichContent(live1D);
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
  let diagramUidCounter = 0;
  function nextDiagId(prefix) {
    return `${prefix}-${++diagramUidCounter}`;
  }

  function extractProblemLcNum(p) {
    if (!p) return null;
    if (Number.isInteger(p.lcNum)) return p.lcNum;
    const raw = String(p.leetcodeId || p.id || '').trim();
    const m = raw.match(/^(?:LC\s*|lc-)(\d+)$/i);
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
      v.length <= 12 &&
      Array.isArray(v[0]) &&
      v[0].length >= 2 &&
      v[0].length <= 14 &&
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
    const cell = opts.cellSize || (Math.max(R, C) >= 11 ? 21 : Math.max(R, C) >= 7 ? 24 : Math.max(R, C) >= 5 ? 30 : 36);
    const padX = opts.padX || 12;
    const padY = opts.padY || 12;
    const W = padX * 2 + C * cell;
    const H = padY * 2 + R * cell;
    let body = '';
    const DIR_ARROWS = { '1': '\u2192', '2': '\u2190', '3': '\u2193', '4': '\u2191' };

    const snakeSqOf = (r, c) => {
      const fromBottom = R - 1 - r;
      const offset = fromBottom % 2 === 0 ? c : C - 1 - c;
      return fromBottom * C + offset + 1;
    };
    const snakeCoordBySq = new Map();
    if (opts.mode === 'snakes') {
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          snakeCoordBySq.set(snakeSqOf(r, c), { r, c });
        }
      }
    }

    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const x = padX + c * cell;
        const y = padY + r * cell;
        const val = grid[r][c];
        const sVal = String(val);
        let displayVal = sVal;
        let fill = 'var(--surface-2)';
        let stroke = 'var(--border-col)';
        let txtCol = 'var(--fg)';
        let fw = '500';

        if (opts.mode === 'islands') {
          if (sVal === '1') {
            fill = 'rgba(21, 128, 61, 0.20)';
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
          } else if (sVal === '.') {
            displayVal = '';
          }
        } else if (opts.mode === 'flood' && opts.accentVal !== undefined && sVal === String(opts.accentVal)) {
          fill = 'rgba(2, 132, 199, 0.20)';
          stroke = 'var(--accent)';
          txtCol = 'var(--accent)';
          fw = '700';
        } else if (opts.mode === 'walls-gates') {
          if (Number(val) >= 2147483647) {
            displayVal = 'INF';
            txtCol = 'var(--fg-muted)';
          } else if (sVal === '-1') {
            fill = 'var(--fg)';
            txtCol = 'var(--surface)';
            fw = '700';
          } else if (sVal === '0') {
            fill = 'rgba(21, 128, 61, 0.22)';
            stroke = 'var(--success)';
            txtCol = 'var(--success)';
            fw = '700';
          } else {
            fill = 'rgba(2, 132, 199, 0.12)';
            txtCol = 'var(--accent)';
            fw = '650';
          }
        } else if (opts.mode === 'surrounded') {
          if (sVal === 'O') {
            fill = 'rgba(21, 128, 61, 0.18)';
            stroke = 'var(--success)';
            txtCol = 'var(--success)';
            fw = '700';
          } else {
            txtCol = 'var(--fg-muted)';
          }
        } else if (opts.mode === 'directions') {
          displayVal = DIR_ARROWS[sVal] || sVal;
          fw = '700';
        } else if (opts.mode === 'quad') {
          if (sVal === '1') {
            fill = 'rgba(2, 132, 199, 0.18)';
            stroke = 'var(--accent)';
            txtCol = 'var(--accent)';
            fw = '700';
          } else {
            fill = 'var(--surface)';
            txtCol = 'var(--fg-muted)';
          }
        } else if (opts.mode === 'snakes') {
          const sq = snakeSqOf(r, c);
          const dest = Number(val);
          fill = (r + c) % 2 === 0 ? 'var(--surface)' : 'var(--surface-2)';
          displayVal = String(sq);
          txtCol = 'var(--fg-muted)';
          if (dest > 0 && dest !== sq) {
            const isLadder = dest > sq;
            fill = isLadder ? 'rgba(21, 128, 61, 0.18)' : 'rgba(220, 38, 38, 0.16)';
            stroke = isLadder ? 'var(--success)' : 'var(--danger, #dc2626)';
            txtCol = isLadder ? 'var(--success)' : 'var(--danger, #dc2626)';
            fw = '700';
            displayVal = `${sq}\u2192${dest}`;
          }
        }

        if (opts.highlightSet && opts.highlightSet.has(`${r},${c}`)) {
          fill = 'rgba(2, 132, 199, 0.22)';
          stroke = 'var(--accent)';
          txtCol = 'var(--accent)';
          fw = '700';
        }
        if (opts.dangerSet && opts.dangerSet.has(`${r},${c}`)) {
          fill = 'rgba(220, 38, 38, 0.18)';
          stroke = 'var(--danger, #dc2626)';
          txtCol = 'var(--danger, #dc2626)';
          fw = '700';
        }

        const fz = displayVal.length >= 4 ? Math.max(8, cell <= 24 ? 8 : 9) : displayVal.length === 3 ? (cell <= 24 ? 8.5 : 9.5) : cell <= 21 ? 9.5 : cell <= 24 ? 10 : 12;
        body +=
          `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${fill}" stroke="${stroke}" stroke-width="1" rx="3"></rect>` +
          `<text x="${x + cell / 2}" y="${y + cell / 2 + 3.5}" text-anchor="middle" font-size="${fz}" font-weight="${fw}" fill="${txtCol}" font-family="var(--font-mono)">${esc(displayVal)}</text>`;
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

    if (opts.mode === 'quad' && R >= 2 && C >= 2 && R % 2 === 0 && C % 2 === 0) {
      const mx = padX + (C / 2) * cell;
      const my = padY + (R / 2) * cell;
      body +=
        `<line x1="${mx}" y1="${padY}" x2="${mx}" y2="${padY + R * cell}" stroke="var(--fg)" stroke-width="1.8"></line>` +
        `<line x1="${padX}" y1="${my}" x2="${padX + C * cell}" y2="${my}" stroke="var(--fg)" stroke-width="1.8"></line>`;
    }

    if (opts.mode === 'snakes') {
      const ladId = nextDiagId('prob-lad');
      const snkId = nextDiagId('prob-snk');
      body +=
        `<defs>` +
        `<marker id="${ladId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--success)"></path></marker>` +
        `<marker id="${snkId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--danger, #dc2626)"></path></marker>` +
        `</defs>`;
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          const dest = Number(grid[r][c]);
          const sq = snakeSqOf(r, c);
          if (dest > 0 && dest !== sq && snakeCoordBySq.has(dest)) {
            const dst = snakeCoordBySq.get(dest);
            const x1 = padX + c * cell + cell / 2;
            const y1 = padY + r * cell + cell / 2;
            const x2 = padX + dst.c * cell + cell / 2;
            const y2 = padY + dst.r * cell + cell / 2;
            const isLadder = dest > sq;
            const cx = (x1 + x2) / 2 + (isLadder ? -14 : 14);
            const cy = (y1 + y2) / 2;
            body += `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${isLadder ? 'var(--success)' : 'var(--danger, #dc2626)'}" stroke-width="1.6" stroke-opacity="0.72" ${isLadder ? '' : 'stroke-dasharray="4 2"'} marker-end="url(#${isLadder ? ladId : snkId})"></path>`;
          }
        }
      }
    }

    if (opts.pathCells && opts.pathCells.length >= 2) {
      const pMarkerId = nextDiagId('prob-path-arr');
      const d = opts.pathCells.map(([r, c], idx) => `${idx === 0 ? 'M' : 'L'} ${(padX + c * cell + cell / 2).toFixed(1)} ${(padY + r * cell + cell / 2).toFixed(1)}`).join(' ');
      body +=
        `<defs><marker id="${pMarkerId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>` +
        `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-opacity="0.72" marker-end="url(#${pMarkerId})"></path>`;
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
      const spiralMarkerId = nextDiagId('prob-spiral-arr');
      body +=
        `<defs><marker id="${spiralMarkerId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>` +
        `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-opacity="0.72" marker-end="url(#${spiralMarkerId})"></path>`;
    }

    if (opts.pacificLabels) {
      body +=
        `<text x="${W / 2}" y="9" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--accent)">Pacific Ocean</text>` +
        `<text x="${W / 2}" y="${H - 3}" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--success)">Atlantic Ocean</text>`;
    }

    const maxW = Math.min(W, opts.maxWidth || (C >= 10 ? 380 : 320));
    return `<svg class="prob-diagram-svg" style="max-width:${maxW}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || '2D grid diagram')}">${body}</svg>`;
  }

  function findMinimaxGridPath(grid, edgeCostFn) {
    const R = grid.length;
    const C = grid[0].length;
    const dist = Array.from({ length: R }, () => new Array(C).fill(Infinity));
    const prev = Array.from({ length: R }, () => new Array(C).fill(null));
    const used = Array.from({ length: R }, () => new Array(C).fill(false));
    dist[0][0] = edgeCostFn(0, 0, 0, 0, true);
    for (let step = 0; step < R * C; step++) {
      let br = -1, bc = -1, best = Infinity;
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          if (!used[r][c] && dist[r][c] < best) {
            best = dist[r][c];
            br = r;
            bc = c;
          }
        }
      }
      if (br < 0) break;
      used[br][bc] = true;
      if (br === R - 1 && bc === C - 1) break;
      for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const nr = br + dr, nc = bc + dc;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C || used[nr][nc]) continue;
        const cand = Math.max(dist[br][bc], edgeCostFn(br, bc, nr, nc, false));
        if (cand < dist[nr][nc]) {
          dist[nr][nc] = cand;
          prev[nr][nc] = [br, bc];
        }
      }
    }
    const path = [];
    let cur = [R - 1, C - 1];
    while (cur) {
      path.push(cur);
      cur = prev[cur[0]][cur[1]];
    }
    path.reverse();
    return { cost: dist[R - 1][C - 1], path };
  }

  function renderMatrixDiagramHtml(lcNum, vars, parsedOut, tcArgs) {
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

    if ((lcNum === 51 || lcNum === 52) && typeof vars.n === 'number') {
      const N = Math.min(6, Math.max(1, vars.n));
      if (N < 4) return '';
      if (lcNum === 52 && N === 4) {
        const b1 = ['.Q..', '...Q', 'Q...', '..Q.'].map((r) => r.split(''));
        const b2 = ['..Q.', 'Q...', '...Q', '.Q..'].map((r) => r.split(''));
        return (
          `<div class="prob-example-diagram" data-diagram-kind="n-queens">` +
          `<div class="prob-diagram-pair">` +
          `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Solution 1</span>${renderMatrixSvgCore(b1, { mode: 'queens', cellSize: 28, maxWidth: 150 })}</div>` +
          `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Solution 2</span>${renderMatrixSvgCore(b2, { mode: 'queens', cellSize: 28, maxWidth: 150 })}</div>` +
          `</div>` +
          `<div class="prob-diagram-caption">Two distinct valid 4-Queens placements with no attacking rows, columns, or diagonals</div>` +
          `</div>`
        );
      }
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

    const grid =
      vars.matrix ||
      vars.grid ||
      vars.board ||
      vars.obstacleGrid ||
      vars.heights ||
      vars.image ||
      vars.rooms ||
      vars.mat ||
      (isMatrix2DVal(tcArgs?.[0]) ? tcArgs[0] : null);
    if (!isMatrix2DVal(grid)) return '';

    if (lcNum === 54) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="spiral-matrix">` +
        renderMatrixSvgCore(grid, { spiralOverlay: true, aria: 'Spiral Matrix traversal path' }) +
        `<div class="prob-diagram-caption">Clockwise spiral traversal order through all ${grid.length * grid[0].length} cells</div>` +
        `</div>`
      );
    }

    if (lcNum === 130) {
      const R = grid.length, C = grid[0].length;
      const safe = new Set();
      const q = [];
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          if ((r === 0 || r === R - 1 || c === 0 || c === C - 1) && String(grid[r][c]) === 'O') {
            safe.add(`${r},${c}`);
            q.push([r, c]);
          }
        }
      }
      while (q.length) {
        const [r, c] = q.shift();
        for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const nr = r + dr, nc = c + dc;
          const k = `${nr},${nc}`;
          if (nr >= 0 && nr < R && nc >= 0 && nc < C && !safe.has(k) && String(grid[nr][nc]) === 'O') {
            safe.add(k);
            q.push([nr, nc]);
          }
        }
      }
      const captured = new Set();
      const after = grid.map((row, r) =>
        row.map((val, c) => {
          if (String(val) === 'O' && !safe.has(`${r},${c}`)) {
            captured.add(`${r},${c}`);
            return 'X';
          }
          return val;
        })
      );
      return (
        `<div class="prob-example-diagram" data-diagram-kind="surrounded-regions">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Before</span>${renderMatrixSvgCore(grid, { mode: 'surrounded', dangerSet: captured, cellSize: 28, maxWidth: 156 })}</div>` +
        `<span class="prob-diagram-pair-arrow" aria-hidden="true">&#8594;</span>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">After</span>${renderMatrixSvgCore(after, { mode: 'surrounded', cellSize: 28, maxWidth: 156 })}</div>` +
        `</div>` +
        `<div class="prob-diagram-caption">Red surrounded O cells are captured to X; border-connected green O cells remain safe</div>` +
        `</div>`
      );
    }

    if ((lcNum === 48 || lcNum === 73 || lcNum === 733 || lcNum === 289 || lcNum === 286 || lcNum === 542) && isMatrix2DVal(parsedOut)) {
      const mode = lcNum === 73 ? 'zeroes' : lcNum === 733 ? 'flood' : lcNum === 286 ? 'walls-gates' : '';
      const accentVal = lcNum === 733 ? vars.color : undefined;
      const caption = lcNum === 48
        ? '90-degree clockwise in-place rotation'
        : lcNum === 73
        ? 'Rows and columns containing a 0 are set to 0'
        : lcNum === 733
        ? `Flood fill from (${vars.sr ?? 0}, ${vars.sc ?? 0}) to colour ${vars.color ?? 2}`
        : lcNum === 286
        ? 'Green = gate (0), dark = wall (-1), INF cells fill with shortest distance to nearest gate'
        : lcNum === 542
        ? 'Each cell stores its shortest distance to the nearest 0'
        : 'Next generation state update';
      return (
        `<div class="prob-example-diagram" data-diagram-kind="matrix-transform">` +
        `<div class="prob-diagram-pair">` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">Before</span>${renderMatrixSvgCore(grid, { mode, cellSize: 30, maxWidth: 165 })}</div>` +
        `<span class="prob-diagram-pair-arrow" aria-hidden="true">&#8594;</span>` +
        `<div class="prob-diagram-pair-col"><span class="prob-diagram-pair-label">After</span>${renderMatrixSvgCore(parsedOut, { mode, accentVal, cellSize: 30, maxWidth: 165 })}</div>` +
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
      const pathCells = [];
      let r = R - 1, c = C - 1;
      hi.add(`${r},${c}`);
      pathCells.push([r, c]);
      while (r > 0 || c > 0) {
        if (r === 0) c--;
        else if (c === 0) r--;
        else if (dp[r - 1][c] <= dp[r][c - 1]) r--;
        else c--;
        hi.add(`${r},${c}`);
        pathCells.push([r, c]);
      }
      pathCells.reverse();
      return (
        `<div class="prob-example-diagram" data-diagram-kind="min-path-grid">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, pathCells, aria: 'Minimum Path Sum grid' }) +
        `<div class="prob-diagram-caption">Highlighted path achieves minimum sum = ${dp[R - 1][C - 1]}</div>` +
        `</div>`
      );
    }

    if (lcNum === 1631 || lcNum === 778) {
      const { cost, path } = findMinimaxGridPath(grid, (r1, c1, r2, c2, isStart) => {
        if (lcNum === 778) return Number(grid[r2][c2]) || 0;
        if (isStart) return 0;
        return Math.abs((Number(grid[r2][c2]) || 0) - (Number(grid[r1][c1]) || 0));
      });
      const hi = new Set(path.map(([r, c]) => `${r},${c}`));
      const caption = lcNum === 1631
        ? `Optimal path from top-left to bottom-right has minimum effort = ${cost}`
        : `Optimal swim route from (0,0) to bottom-right completes at time t = ${cost}`;
      return (
        `<div class="prob-example-diagram" data-diagram-kind="minimax-path-grid">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, pathCells: path, aria: 'Optimal minimax grid path' }) +
        `<div class="prob-diagram-caption">${caption}</div>` +
        `</div>`
      );
    }

    if (lcNum === 221) {
      const R = grid.length, C = grid[0].length;
      const dp = Array.from({ length: R }, () => new Array(C).fill(0));
      let bestSide = 0, bestR = 0, bestC = 0;
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          if (String(grid[r][c]) === '1') {
            dp[r][c] = r === 0 || c === 0 ? 1 : Math.min(dp[r - 1][c], dp[r][c - 1], dp[r - 1][c - 1]) + 1;
            if (dp[r][c] > bestSide) {
              bestSide = dp[r][c];
              bestR = r;
              bestC = c;
            }
          }
        }
      }
      const hi = new Set();
      for (let r = bestR - bestSide + 1; r <= bestR; r++) {
        for (let c = bestC - bestSide + 1; c <= bestC; c++) {
          if (r >= 0 && c >= 0) hi.add(`${r},${c}`);
        }
      }
      return (
        `<div class="prob-example-diagram" data-diagram-kind="maximal-square">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, aria: `Maximal Square area ${bestSide * bestSide}` }) +
        `<div class="prob-diagram-caption">Highlighted maximal square of 1s: ${bestSide} x ${bestSide} (area = ${bestSide * bestSide})</div>` +
        `</div>`
      );
    }

    if (lcNum === 79 && typeof vars.word === 'string' && vars.word.length >= 2) {
      const R = grid.length, C = grid[0].length, target = vars.word;
      const used = Array.from({ length: R }, () => new Array(C).fill(false));
      let matched = null;
      const dfs = (r, c, idx, path) => {
        if (matched) return;
        if (String(grid[r][c]) !== target[idx]) return;
        path.push([r, c]);
        if (idx === target.length - 1) {
          matched = path.slice();
          return;
        }
        used[r][c] = true;
        for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < R && nc >= 0 && nc < C && !used[nr][nc]) dfs(nr, nc, idx + 1, path);
        }
        used[r][c] = false;
        path.pop();
      };
      for (let r = 0; r < R && !matched; r++) {
        for (let c = 0; c < C && !matched; c++) dfs(r, c, 0, []);
      }
      const hi = new Set((matched || []).map(([r, c]) => `${r},${c}`));
      return (
        `<div class="prob-example-diagram" data-diagram-kind="word-search">` +
        renderMatrixSvgCore(grid, { highlightSet: hi, pathCells: matched || undefined, aria: `Word Search board for ${target}` }) +
        `<div class="prob-diagram-caption">${matched ? `Highlighted adjacent path spells "${esc(target)}"` : `No adjacent cell path spells "${esc(target)}"`}</div>` +
        `</div>`
      );
    }

    if (lcNum === 695) {
      const R = grid.length, C = grid[0].length;
      const seen = Array.from({ length: R }, () => new Array(C).fill(false));
      let bestComp = [];
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          if (seen[r][c] || String(grid[r][c]) !== '1') continue;
          const comp = [];
          const q = [[r, c]];
          seen[r][c] = true;
          while (q.length) {
            const [cr, cc] = q.shift();
            comp.push([cr, cc]);
            for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
              const nr = cr + dr, nc = cc + dc;
              if (nr >= 0 && nr < R && nc >= 0 && nc < C && !seen[nr][nc] && String(grid[nr][nc]) === '1') {
                seen[nr][nc] = true;
                q.push([nr, nc]);
              }
            }
          }
          if (comp.length > bestComp.length) bestComp = comp;
        }
      }
      const hi = new Set(bestComp.map(([r, c]) => `${r},${c}`));
      return (
        `<div class="prob-example-diagram" data-diagram-kind="max-island">` +
        renderMatrixSvgCore(grid, { mode: 'islands', highlightSet: hi, aria: `Max Area of Island grid with max area ${bestComp.length}` }) +
        `<div class="prob-diagram-caption">Blue = largest connected island (area = ${bestComp.length}), green = other islands</div>` +
        `</div>`
      );
    }

    if (lcNum === 909) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="snakes-ladders">` +
        renderMatrixSvgCore(grid, { mode: 'snakes', cellSize: 42, maxWidth: 320, aria: 'Snakes and Ladders board' }) +
        `<div class="prob-diagram-caption">Boustrophedon board 1..${grid.length * grid[0].length}: green arrows = ladders up, red dashed = snakes down</div>` +
        `</div>`
      );
    }

    if (lcNum === 1368) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="direction-grid">` +
        renderMatrixSvgCore(grid, { mode: 'directions', aria: 'Directional arrows grid' }) +
        `<div class="prob-diagram-caption">Cell arrows show free directions (1 = right, 2 = left, 3 = down, 4 = up); changing an arrow costs 1</div>` +
        `</div>`
      );
    }

    if (lcNum === 427) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="quad-tree">` +
        renderMatrixSvgCore(grid, { mode: 'quad', aria: 'Quad Tree grid with quadrant crosshairs' }) +
        `<div class="prob-diagram-caption">Dividers split the grid into topLeft, topRight, bottomLeft, and bottomRight quadrants</div>` +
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

    const mode = lcNum === 200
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

  function buildBalancedBstLevelOrder(nums) {
    if (!Array.isArray(nums) || !nums.length) return [];
    function buildNode(l, r) {
      if (l > r) return null;
      const m = Math.floor((l + r) / 2);
      return { val: nums[m], left: buildNode(l, m - 1), right: buildNode(m + 1, r) };
    }
    const root = buildNode(0, nums.length - 1);
    const out = [];
    const q = [root];
    while (q.length) {
      const cur = q.shift();
      if (!cur) {
        out.push(null);
      } else {
        out.push(cur.val);
        q.push(cur.left, cur.right);
      }
    }
    while (out.length && out[out.length - 1] === null) out.pop();
    return out;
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
    const extraRight = opts.rightSideView || opts.nextRightPointers ? 46 : 0;
    const padY = 22;
    const W = Math.max(150, (nodes.length - 1) * stepX + padX * 2) + extraRight;
    const H = maxDepth * stepY + padY * 2 + 6;
    nodes.forEach((e) => {
      posById.set(e.node.id, { x: padX + e.slot * stepX, y: padY + e.depth * stepY });
    });

    const byDepth = new Map();
    nodes.forEach((e) => {
      if (!byDepth.has(e.depth)) byDepth.set(e.depth, []);
      byDepth.get(e.depth).push(e);
    });
    const rightMostIds = new Set();
    if (opts.rightSideView) {
      byDepth.forEach((row) => {
        row.sort((a, b) => a.slot - b.slot);
        rightMostIds.add(row[row.length - 1].node.id);
      });
    }

    const hiVals = opts.highlightVals || new Set();
    let edgesSvg = '';
    if (opts.symmetryAxis && posById.has(root.id)) {
      const rx = posById.get(root.id).x;
      edgesSvg += `<line x1="${rx.toFixed(1)}" y1="6" x2="${rx.toFixed(1)}" y2="${H - 6}" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.55"></line>`;
    }

    edges.forEach(([a, b]) => {
      const p1 = posById.get(a.id);
      const p2 = posById.get(b.id);
      if (p1 && p2) {
        edgesSvg += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.4" opacity="0.72"></line>`;
      }
    });

    if (opts.nextRightPointers) {
      const mId = nextDiagId('prob-nr-arr');
      edgesSvg += `<defs><marker id="${mId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>`;
      byDepth.forEach((row) => {
        row.sort((a, b) => a.slot - b.slot);
        for (let i = 0; i < row.length; i++) {
          const p1 = posById.get(row[i].node.id);
          if (i < row.length - 1) {
            const p2 = posById.get(row[i + 1].node.id);
            edgesSvg += `<line x1="${(p1.x + 14).toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${(p2.x - 15).toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2" marker-end="url(#${mId})"></line>`;
          } else {
            const endX = Math.min(W - 18, p1.x + 34);
            edgesSvg +=
              `<line x1="${(p1.x + 14).toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${(endX - 6).toFixed(1)}" y2="${p1.y.toFixed(1)}" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="3 2" marker-end="url(#${mId})"></line>` +
              `<text x="${(endX + 6).toFixed(1)}" y="${(p1.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="650" fill="var(--fg-muted)" font-family="var(--font-mono)">#</text>`;
          }
        }
      });
    }

    if (opts.rightSideView) {
      const mId = nextDiagId('prob-rsv-arr');
      edgesSvg += `<defs><marker id="${mId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker></defs>`;
      byDepth.forEach((row) => {
        const last = row[row.length - 1];
        const pt = posById.get(last.node.id);
        edgesSvg += `<line x1="${(W - 8).toFixed(1)}" y1="${pt.y.toFixed(1)}" x2="${(pt.x + 17).toFixed(1)}" y2="${pt.y.toFixed(1)}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 2" marker-end="url(#${mId})"></line>`;
      });
    }

    let nodesSvg = '';
    nodes.forEach((e) => {
      const pt = posById.get(e.node.id);
      const isHi = e.isGood || hiVals.has(e.node.val) || rightMostIds.has(e.node.id);
      nodesSvg +=
        (isHi ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="var(--surface)"></circle>` : '') +
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="${isHi ? 'rgba(2, 132, 199, 0.20)' : 'var(--surface)'}" stroke="${isHi ? 'var(--accent)' : 'var(--fg-muted)'}" stroke-width="${isHi ? '2' : '1.4'}"></circle>` +
        `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="${isHi ? '700' : '600'}" fill="${isHi ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(e.node.val)}</text>`;
    });

    const maxW = Math.min(W, opts.maxWidth || 360);
    return `<svg class="prob-diagram-svg" style="max-width:${maxW}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || 'Binary tree diagram')}">${edgesSvg}${nodesSvg}</svg>`;
  }

  function renderTreeDiagramHtml(lcNum, vars, parsedOut, tcArgs) {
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

    if ((lcNum === 105 || lcNum === 106) && Array.isArray(parsedOut) && parsedOut.length && parsedOut.length <= 31) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-construct">` +
        renderSingleTreeSvg(parsedOut, { aria: 'Constructed binary tree diagram' }) +
        `<div class="prob-diagram-caption">${lcNum === 105 ? 'Reconstructed binary tree from preorder and inorder traversals' : 'Reconstructed binary tree from inorder and postorder traversals'}</div>` +
        `</div>`
      );
    }

    if (lcNum === 108 && Array.isArray(vars.nums) && vars.nums.length >= 2 && vars.nums.length <= 15) {
      const bstArr = buildBalancedBstLevelOrder(vars.nums);
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-bst">` +
        renderSingleTreeSvg(bstArr, { aria: 'Height-balanced BST constructed from sorted array' }) +
        `<div class="prob-diagram-caption">Height-balanced BST constructed by picking middle elements as roots</div>` +
        `</div>`
      );
    }

    if (lcNum === 173 && Array.isArray(tcArgs?.[1]?.[0]?.[0])) {
      const bstArr = tcArgs[1][0][0];
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-bst">` +
        renderSingleTreeSvg(bstArr, { aria: 'Binary Search Tree Iterator structure' }) +
        `<div class="prob-diagram-caption">BST iterated in ascending in-order sequence</div>` +
        `</div>`
      );
    }

    const rootArr = vars.root || (Array.isArray(tcArgs?.[0]) && (lcNum === 199 || lcNum === 101 || lcNum === 104 || lcNum === 114 || lcNum === 117) ? tcArgs[0] : null);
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

    if (lcNum === 114) {
      const rootNode = buildLeetCodeTreeFromLevelOrder(rootArr);
      const flatVals = [];
      (function pre(node) {
        if (!node) return;
        flatVals.push(node.val);
        pre(node.left);
        pre(node.right);
      })(rootNode);
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-flatten">` +
        `<div style="display:flex; flex-direction:column; gap:6px; align-items:center;">` +
        `<span class="prob-diagram-pair-label">Original Binary Tree</span>${renderSingleTreeSvg(rootArr, { maxWidth: 240 })}` +
        `<span class="prob-diagram-pair-label">Flattened Right-Pointer Linked List (Pre-order)</span>${renderSingleLinkedListSvg(flatVals)}` +
        `</div>` +
        `</div>`
      );
    }

    if (lcNum === 117) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-next-right">` +
        renderSingleTreeSvg(rootArr, { nextRightPointers: true, aria: 'Binary tree with next-right pointers populated' }) +
        `<div class="prob-diagram-caption">Dashed blue arrows show populated next-right pointers across each level (ending in # / null)</div>` +
        `</div>`
      );
    }

    if (lcNum === 199) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="tree-right-view">` +
        renderSingleTreeSvg(rootArr, { rightSideView: true, aria: 'Binary Tree Right Side View' }) +
        `<div class="prob-diagram-caption">Blue highlighted nodes are visible when viewing the tree from the right side</div>` +
        `</div>`
      );
    }

    const highlightVals = new Set();
    if ((lcNum === 235 || lcNum === 236) && vars.p !== undefined && vars.q !== undefined) {
      highlightVals.add(vars.p);
      highlightVals.add(vars.q);
    }
    const markGood = lcNum === 1448;
    const symmetryAxis = lcNum === 101;
    const caption = markGood
      ? 'Highlighted nodes are good nodes (no ancestor has a greater value)'
      : symmetryAxis
      ? 'Dashed centre line marks the vertical mirror axis'
      : highlightVals.size
      ? `Highlighted target nodes: p = ${vars.p}, q = ${vars.q}`
      : '';

    return (
      `<div class="prob-example-diagram" data-diagram-kind="tree">` +
      renderSingleTreeSvg(rootArr, { highlightVals, markGood, symmetryAxis, aria: 'Binary tree example diagram' }) +
      (caption ? `<div class="prob-diagram-caption">${esc(caption)}</div>` : '') +
      `</div>`
    );
  }

  function renderRandomPointerListSvg(pairs) {
    if (!Array.isArray(pairs) || !pairs.length || pairs.length > 8) return '';
    const n = pairs.length;
    const boxW = 40;
    const boxH = 26;
    const gap = 24;
    const padX = 16;
    const topSpace = 44;
    const y = topSpace;
    const midY = y + boxH / 2;
    const W = padX * 2 + n * boxW + (n - 1) * gap + 44;
    const H = topSpace + boxH + 30;
    const nextId = nextDiagId('prob-rnd-next');
    const arcId = nextDiagId('prob-rnd-arc');
    let svg =
      `<defs>` +
      `<marker id="${nextId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-muted)"></path></marker>` +
      `<marker id="${arcId}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)"></path></marker>` +
      `</defs>`;

    for (let i = 0; i < n; i++) {
      const [val, rndIdx] = Array.isArray(pairs[i]) ? pairs[i] : [pairs[i], null];
      const x = padX + i * (boxW + gap);
      const cx = x + boxW / 2;
      svg +=
        `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="var(--surface-2)" stroke="var(--border-col)" stroke-width="1.2"></rect>` +
        `<text x="${cx}" y="${midY + 4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--fg)" font-family="var(--font-mono)">${esc(val)}</text>` +
        `<text x="${cx}" y="${y + boxH + 14}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">idx ${i}</text>`;
      if (i < n - 1) {
        svg += `<line x1="${x + boxW}" y1="${midY}" x2="${x + boxW + gap - 2}" y2="${midY}" stroke="var(--fg-muted)" stroke-width="1.3" marker-end="url(#${nextId})"></line>`;
      }
      if (Number.isInteger(rndIdx) && rndIdx >= 0 && rndIdx < n) {
        const tx = padX + rndIdx * (boxW + gap) + boxW / 2;
        if (rndIdx === i) {
          svg += `<path d="M ${cx - 8} ${y} C ${cx - 16} ${y - 24}, ${cx + 16} ${y - 24}, ${cx + 8} ${y - 2}" fill="none" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="3 2" marker-end="url(#${arcId})"></path>`;
        } else {
          const span = Math.abs(rndIdx - i);
          const peakY = Math.max(8, y - 14 - span * 6);
          const ctrlX = (cx + tx) / 2;
          svg += `<path d="M ${cx} ${y} Q ${ctrlX.toFixed(1)} ${peakY.toFixed(1)}, ${tx} ${y - 2}" fill="none" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="3 2" marker-end="url(#${arcId})"></path>`;
        }
      } else {
        svg +=
          `<line x1="${cx}" y1="${y}" x2="${cx}" y2="${y - 12}" stroke="var(--fg-muted)" stroke-width="1" stroke-dasharray="2 2"></line>` +
          `<text x="${cx}" y="${y - 15}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">null</text>`;
      }
    }
    const lastX = padX + (n - 1) * (boxW + gap) + boxW;
    svg +=
      `<line x1="${lastX}" y1="${midY}" x2="${lastX + 14}" y2="${midY}" stroke="var(--fg-muted)" stroke-width="1.2" marker-end="url(#${nextId})"></line>` +
      `<text x="${lastX + 28}" y="${midY + 3.5}" text-anchor="middle" font-size="10" fill="var(--fg-muted)" font-family="var(--font-mono)">null</text>`;

    return (
      `<div class="prob-example-diagram" data-diagram-kind="linked-list-random">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 400)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Linked list with random pointers">${svg}</svg>` +
      `<div class="prob-diagram-caption">Solid arrows = next pointers, dashed blue arcs = random pointers</div>` +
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
    const markerId = nextDiagId('prob-ll-arr');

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
    if (lcNum === 2 && Array.isArray(vars.l1) && Array.isArray(vars.l2)) {
      const n1 = vars.l1.slice().reverse().join('');
      const n2 = vars.l2.slice().reverse().join('');
      const ns = Array.isArray(parsedOut) ? parsedOut.slice().reverse().join('') : '';
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-add">` +
        `<div style="display:flex; flex-direction:column; gap:3px; align-items:center;">` +
        `<div class="prob-diagram-pair-label">l1 (reverse digits)</div>${renderSingleLinkedListSvg(vars.l1)}` +
        `<div class="prob-diagram-pair-label">+ l2 (reverse digits)</div>${renderSingleLinkedListSvg(vars.l2)}` +
        (Array.isArray(parsedOut) && parsedOut.length ? `<div class="prob-diagram-pair-label">= Sum</div>${renderSingleLinkedListSvg(parsedOut)}` : '') +
        `</div>` +
        (ns ? `<div class="prob-diagram-caption">${esc(n1)} + ${esc(n2)} = ${esc(ns)} (stored least-significant digit first)</div>` : '') +
        `</div>`
      );
    }
    if (lcNum === 23 && Array.isArray(vars.lists) && vars.lists.length) {
      const nonEmpty = vars.lists.filter((l) => Array.isArray(l) && l.length);
      if (!nonEmpty.length || nonEmpty.length > 5) return '';
      const rowsHtml = nonEmpty
        .map((l, idx) => `<div class="prob-diagram-pair-label">List ${idx + 1}</div>${renderSingleLinkedListSvg(l)}`)
        .join('');
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-merge-k">` +
        `<div style="display:flex; flex-direction:column; gap:3px; align-items:center;">` +
        rowsHtml +
        (Array.isArray(parsedOut) && parsedOut.length ? `<div class="prob-diagram-pair-label">Merged Output</div>${renderSingleLinkedListSvg(parsedOut)}` : '') +
        `</div></div>`
      );
    }
    if (lcNum === 21 && Array.isArray(vars.list1) && Array.isArray(vars.list2)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-merge">` +
        `<div style="display:flex; flex-direction:column; gap:4px; align-items:center;">` +
        `<div class="prob-diagram-pair-label">list1</div>${renderSingleLinkedListSvg(vars.list1)}` +
        `<div class="prob-diagram-pair-label">list2</div>${renderSingleLinkedListSvg(vars.list2)}` +
        (Array.isArray(parsedOut) && parsedOut.length ? `<div class="prob-diagram-pair-label">Merged</div>${renderSingleLinkedListSvg(parsedOut)}` : '') +
        `</div></div>`
      );
    }
    if (lcNum === 138 && Array.isArray(vars.head) && vars.head.length && Array.isArray(vars.head[0])) {
      return renderRandomPointerListSvg(vars.head);
    }
    const head = vars.head || vars.l1;
    if (!Array.isArray(head) || !head.length || head.length > 12) return '';
    if (lcNum === 141 && Number.isInteger(vars.pos)) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-cycle">` +
        renderSingleLinkedListSvg(head, { cyclePos: vars.pos }) +
        `<div class="prob-diagram-caption">${vars.pos >= 0 ? `Tail loops back to node index ${vars.pos} (value ${head[vars.pos]})` : 'No cycle (tail points to null)'}</div>` +
        `</div>`
      );
    }
    if (lcNum === 19 && Number.isInteger(vars.n) && vars.n >= 1 && vars.n <= head.length) {
      const remIdx = head.length - vars.n;
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-remove">` +
        renderSingleLinkedListSvg(head, { removeIdx: remIdx }) +
        `<div class="prob-diagram-caption">Highlighted node (value ${head[remIdx]}) is removed (${vars.n} from end)</div>` +
        `</div>`
      );
    }
    if ((lcNum === 206 || lcNum === 143 || lcNum === 92 || lcNum === 25 || lcNum === 61) && Array.isArray(parsedOut) && parsedOut.length) {
      return (
        `<div class="prob-example-diagram" data-diagram-kind="linked-list-transform">` +
        `<div style="display:flex; flex-direction:column; gap:4px; align-items:center;">` +
        `<div class="prob-diagram-pair-label">Before</div>${renderSingleLinkedListSvg(head)}` +
        `<div class="prob-diagram-pair-label">After</div>${renderSingleLinkedListSvg(parsedOut)}` +
        `</div></div>`
      );
    }
    return (
      `<div class="prob-example-diagram" data-diagram-kind="linked-list">` +
      renderSingleLinkedListSvg(head) +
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

  function renderSkylineSvg(buildings, outKeypoints) {
    if (!Array.isArray(buildings) || !buildings.length || buildings.length > 10) return '';
    if (!buildings.every((b) => Array.isArray(b) && b.length === 3 && b.every((x) => typeof x === 'number'))) return '';
    const minX = Math.min(0, ...buildings.map((b) => b[0]));
    const maxX = Math.max(1, ...buildings.map((b) => b[1]));
    const maxH = Math.max(1, ...buildings.map((b) => b[2]));
    const spanX = Math.max(1, maxX - minX);
    const W = 388, H = 186, padL = 34, padR = 18, padT = 18, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = (v) => padL + ((v - minX) / spanX) * plotW;
    const yOf = (v) => padT + plotH - (v / maxH) * plotH;
    const baseY = yOf(0);

    // Compute exact skyline keypoints from buildings
    const xs = Array.from(new Set(buildings.flatMap((b) => [b[0], b[1]]))).sort((a, b) => a - b);
    const kps = [];
    let prevH = 0;
    for (const x of xs) {
      let h = 0;
      for (const [l, r, bh] of buildings) {
        if (l <= x && x < r) h = Math.max(h, bh);
      }
      if (h !== prevH) {
        kps.push([x, h]);
        prevH = h;
      }
    }
    const useKps = Array.isArray(outKeypoints) && outKeypoints.length && outKeypoints.every((k) => Array.isArray(k) && k.length === 2)
      ? outKeypoints
      : kps;

    const palette = [
      ['rgba(2, 132, 199, 0.16)', 'var(--accent)'],
      ['rgba(21, 128, 61, 0.16)', 'var(--success)'],
      ['rgba(124, 58, 237, 0.16)', 'var(--violet, #7c3aed)'],
      ['rgba(217, 119, 6, 0.16)', 'var(--warn, #d97706)'],
      ['rgba(220, 38, 38, 0.12)', 'var(--danger, #dc2626)'],
    ];
    let svg = '';
    const yTicks = Array.from(new Set([0, Math.round(maxH / 2), maxH]));
    yTicks.forEach((t) => {
      const y = yOf(t);
      svg +=
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-width="0.9" opacity="0.6"></line>` +
        `<text x="${padL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });

    buildings.forEach(([l, r, h], idx) => {
      const [fill, stroke] = palette[idx % palette.length];
      const bx = xOf(l), bw = Math.max(2, xOf(r) - bx), by = yOf(h), bh = baseY - by;
      svg += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1" stroke-opacity="0.55" rx="1.5"></rect>`;
    });

    if (useKps.length) {
      let d = `M ${xOf(useKps[0][0]).toFixed(1)} ${baseY.toFixed(1)} L ${xOf(useKps[0][0]).toFixed(1)} ${yOf(useKps[0][1]).toFixed(1)}`;
      for (let i = 1; i < useKps.length; i++) {
        const px = xOf(useKps[i][0]).toFixed(1);
        const prevY = yOf(useKps[i - 1][1]).toFixed(1);
        const curY = yOf(useKps[i][1]).toFixed(1);
        d += ` L ${px} ${prevY} L ${px} ${curY}`;
      }
      svg += `<path d="${d}" fill="none" stroke="var(--danger, #dc2626)" stroke-width="2.4" stroke-linejoin="round"></path>`;
      useKps.forEach(([kx, ky]) => {
        svg += `<circle cx="${xOf(kx).toFixed(1)}" cy="${yOf(ky).toFixed(1)}" r="3.2" fill="var(--danger, #dc2626)" stroke="var(--surface)" stroke-width="1.2"></circle>`;
      });
    }

    svg +=
      `<line x1="${padL}" y1="${padT - 4}" x2="${padL}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR + 4}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;
    const xTicks = Array.from(new Set([minX, Math.round((minX + maxX) / 2), maxX]));
    xTicks.forEach((t) => {
      svg += `<text x="${xOf(t).toFixed(1)}" y="${(baseY + 14).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });

    return (
      `<div class="prob-example-diagram" data-diagram-kind="skyline">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="The Skyline Problem buildings and contour keypoints">${svg}</svg>` +
      `<div class="prob-diagram-caption">Shaded boxes = buildings, red stepped line and dots = ${useKps.length} skyline key points</div>` +
      `</div>`
    );
  }

  function renderFallingSquaresSvg(positions) {
    if (!Array.isArray(positions) || !positions.length || positions.length > 8) return '';
    if (!positions.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number')) return '';
    const placed = [];
    const maxHeights = [];
    let bestH = 0;
    for (const [l, side] of positions) {
      const r = l + side;
      let base = 0;
      for (const sq of placed) {
        if (Math.max(l, sq.l) < Math.min(r, sq.r)) {
          base = Math.max(base, sq.top);
        }
      }
      const top = base + side;
      placed.push({ l, r, base, top, side });
      bestH = Math.max(bestH, top);
      maxHeights.push(bestH);
    }
    const minX = Math.min(0, ...placed.map((s) => s.l));
    const maxX = Math.max(1, ...placed.map((s) => s.r));
    const maxY = Math.max(1, bestH);
    const W = 350, H = 176, padL = 34, padR = 18, padT = 18, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const scale = Math.min(plotW / Math.max(1, maxX - minX), plotH / maxY);
    const xOf = (v) => padL + (v - minX) * scale;
    const yOf = (v) => padT + plotH - v * scale;
    const baseY = yOf(0);
    const palette = [
      ['rgba(2, 132, 199, 0.22)', 'var(--accent)'],
      ['rgba(21, 128, 61, 0.22)', 'var(--success)'],
      ['rgba(217, 119, 6, 0.22)', 'var(--warn, #d97706)'],
      ['rgba(124, 58, 237, 0.22)', 'var(--violet, #7c3aed)'],
    ];
    let svg = '';
    const yTicks = Array.from(new Set([0, Math.round(maxY / 2), maxY]));
    yTicks.forEach((t) => {
      const y = yOf(t);
      svg +=
        `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border-col)" stroke-width="0.9" opacity="0.6"></line>` +
        `<text x="${padL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });
    placed.forEach((sq, idx) => {
      const [fill, stroke] = palette[idx % palette.length];
      const x = xOf(sq.l), w = Math.max(6, xOf(sq.r) - x), y = yOf(sq.top), h = Math.max(6, yOf(sq.base) - y);
      svg +=
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" rx="2"></rect>` +
        `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${stroke}" font-family="var(--font-mono)">#${idx + 1}</text>`;
    });
    svg +=
      `<line x1="${padL}" y1="${padT - 4}" x2="${padL}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${W - padR}" y2="${baseY.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;
    const xTicks = Array.from(new Set(placed.flatMap((s) => [s.l, s.r]))).sort((a, b) => a - b);
    xTicks.slice(0, 8).forEach((t) => {
      svg += `<text x="${xOf(t).toFixed(1)}" y="${(baseY + 14).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="falling-squares">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Falling squares stacked heights ${maxHeights.join(', ')}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Drop sequence #1..#${placed.length}: running max heights = [${maxHeights.join(', ')}]</div>` +
      `</div>`
    );
  }

  function computeConvexHullPoints(pts) {
    const uniq = Array.from(new Map(pts.map((p) => [`${p[0]},${p[1]}`, p])).values())
      .sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
    if (uniq.length <= 2) return uniq;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of uniq) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) < 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = uniq.length - 1; i >= 0; i--) {
      const p = uniq[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) < 0) upper.pop();
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function renderCoordinatePlaneSvg(lcNum, vars, tcArgs) {
    let pts = [];
    let queryPt = null;
    let squarePolys = [];
    if (lcNum === 2013 && Array.isArray(tcArgs) && Array.isArray(tcArgs[0]) && Array.isArray(tcArgs[1])) {
      const ops = tcArgs[0];
      const args = tcArgs[1];
      const freq = new Map();
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        const a = args[i]?.[0];
        if (!Array.isArray(a) || a.length !== 2) continue;
        if (op === 'add') {
          const k = `${a[0]},${a[1]}`;
          if (!freq.has(k)) pts.push(a);
          freq.set(k, (freq.get(k) || 0) + 1);
        } else if (op === 'count' && !squarePolys.length) {
          // Find first query that forms at least one axis-aligned square
          const found = [];
          for (const p of pts) {
            const dx = Math.abs(p[0] - a[0]);
            const dy = Math.abs(p[1] - a[1]);
            if (dx > 0 && dx === dy && freq.has(`${a[0]},${p[1]}`) && freq.has(`${p[0]},${a[1]}`)) {
              found.push([a, [a[0], p[1]], p, [p[0], a[1]]]);
            }
          }
          if (found.length) {
            queryPt = a;
            squarePolys = found;
          }
        }
      }
      if (!pts.length) return '';
    } else {
      pts = vars.points || vars.trees || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : []);
      if (!Array.isArray(pts) || pts.length < 2 || pts.length > 16) return '';
      if (!pts.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number')) return '';
    }

    const allPts = queryPt ? [...pts, queryPt] : [...pts];
    if (lcNum === 973) allPts.push([0, 0]);
    const xs = allPts.map((p) => p[0]);
    const ys = allPts.map((p) => p[1]);
    let minX = Math.min(...xs), maxX = Math.max(...xs);
    let minY = Math.min(...ys), maxY = Math.max(...ys);
    if (minX === maxX) { minX -= 1; maxX += 1; }
    if (minY === maxY) { minY -= 1; maxY += 1; }
    const padXSpan = (maxX - minX) * 0.14;
    const padYSpan = (maxY - minY) * 0.18;
    minX -= padXSpan; maxX += padXSpan;
    minY -= padYSpan; maxY += padYSpan;

    const W = 360, H = 198, pad = 38;
    const sx = (v) => pad + ((v - minX) / Math.max(1e-6, maxX - minX)) * (W - pad * 2);
    const sy = (v) => H - pad - ((v - minY) / Math.max(1e-6, maxY - minY)) * (H - pad * 2);

    let svg = '';
    // Draw axes if 0 is within range
    if (minX <= 0 && maxX >= 0) {
      svg += `<line x1="${sx(0).toFixed(1)}" y1="${pad - 6}" x2="${sx(0).toFixed(1)}" y2="${H - pad + 6}" stroke="var(--border-col)" stroke-width="1.3"></line>`;
    }
    if (minY <= 0 && maxY >= 0) {
      svg += `<line x1="${pad - 6}" y1="${sy(0).toFixed(1)}" x2="${W - pad + 6}" y2="${sy(0).toFixed(1)}" stroke="var(--border-col)" stroke-width="1.3"></line>`;
    }

    const hiSet = new Set();
    let caption = '';

    if (lcNum === 149) {
      let bestLine = [];
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const [x1, y1] = pts[i], [x2, y2] = pts[j];
          const group = [];
          for (let k = 0; k < pts.length; k++) {
            const [x3, y3] = pts[k];
            if ((y2 - y1) * (x3 - x1) === (y3 - y1) * (x2 - x1)) group.push(pts[k]);
          }
          if (group.length > bestLine.length) bestLine = group;
        }
      }
      bestLine.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
      bestLine.forEach((p) => hiSet.add(`${p[0]},${p[1]}`));
      if (bestLine.length >= 2) {
        const a = bestLine[0], b = bestLine[bestLine.length - 1];
        svg += `<line x1="${sx(a[0]).toFixed(1)}" y1="${sy(a[1]).toFixed(1)}" x2="${sx(b[0]).toFixed(1)}" y2="${sy(b[1]).toFixed(1)}" stroke="var(--accent)" stroke-width="2.2" stroke-opacity="0.82"></line>`;
      }
      caption = `Blue line connects the ${bestLine.length} collinear points on the same straight line`;
    } else if (lcNum === 587) {
      const hull = computeConvexHullPoints(pts);
      hull.forEach((p) => hiSet.add(`${p[0]},${p[1]}`));
      if (hull.length >= 2) {
        const polyPts = hull.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
        svg += `<polygon points="${polyPts}" fill="rgba(21, 128, 61, 0.14)" stroke="var(--success)" stroke-width="2" stroke-linejoin="round"></polygon>`;
      }
      caption = `Green perimeter fence encloses all ${pts.length} trees (${hull.length} boundary trees on the convex hull)`;
    } else if (lcNum === 973) {
      const k = Number.isInteger(vars.k) ? vars.k : 1;
      const ranked = pts.map((p) => ({ p, d2: p[0] * p[0] + p[1] * p[1] })).sort((a, b) => a.d2 - b.d2);
      ranked.slice(0, k).forEach((item) => hiSet.add(`${item.p[0]},${item.p[1]}`));
      const ox = sx(0), oy = sy(0);
      ranked.forEach(({ p, d2 }) => {
        const isHi = hiSet.has(`${p[0]},${p[1]}`);
        const px = sx(p[0]), py = sy(p[1]);
        svg +=
          `<line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${isHi ? 'var(--accent)' : 'var(--fg-muted)'}" stroke-width="${isHi ? '1.8' : '1.1'}" stroke-dasharray="3 2"></line>` +
          `<text x="${((ox + px) / 2).toFixed(1)}" y="${((oy + py) / 2 - 4).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="${isHi ? '700' : '500'}" fill="${isHi ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">\u221A${d2}</text>`;
      });
      svg +=
        `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="3.5" fill="var(--fg-muted)"></circle>` +
        `<text x="${(ox + 16).toFixed(1)}" y="${(oy + 12).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">(0,0)</text>`;
      caption = `Blue highlighted point${k > 1 ? 's are' : ' is'} the ${k} closest to origin (0, 0) by Euclidean distance`;
    } else if (lcNum === 2013) {
      squarePolys.forEach((sq) => {
        const poly = sq.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
        svg += `<polygon points="${poly}" fill="rgba(2, 132, 199, 0.14)" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="4 2"></polygon>`;
      });
      if (queryPt) {
        const qx = sx(queryPt[0]), qy = sy(queryPt[1]);
        svg +=
          `<circle cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="5" fill="var(--danger, #dc2626)" stroke="var(--surface)" stroke-width="1.3"></circle>` +
          `<text x="${qx.toFixed(1)}" y="${(qy - 8).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">query (${queryPt[0]},${queryPt[1]})</text>`;
      }
      caption = 'Blue dashed polygon shows axis-aligned square formed with the red query point';
    }

    pts.forEach((p) => {
      const cx = sx(p[0]), cy = sy(p[1]);
      const isHi = hiSet.has(`${p[0]},${p[1]}`);
      const col = lcNum === 587 && isHi ? 'var(--success)' : isHi ? 'var(--accent)' : 'var(--fg)';
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isHi ? 4.8 : 3.8}" fill="${col}" stroke="var(--surface)" stroke-width="1.2"></circle>` +
        `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isHi ? '650' : '500'}" fill="${isHi ? col : 'var(--fg-secondary)'}" font-family="var(--font-mono)">(${p[0]},${p[1]})</text>`;
    });

    return (
      `<div class="prob-example-diagram" data-diagram-kind="coord-plane">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="2D coordinate plane diagram">${svg}</svg>` +
      `<div class="prob-diagram-caption">${esc(caption)}</div>` +
      `</div>`
    );
  }

  function renderPhoneKeypadSvg(digits) {
    const keys = [
      ['1', ''], ['2', 'abc'], ['3', 'def'],
      ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'],
      ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'],
    ];
    const active = new Set(String(digits || '').split(''));
    const cellW = 66, cellH = 40, gap = 8, pad = 12;
    const W = pad * 2 + 3 * cellW + 2 * gap;
    const H = pad * 2 + 3 * cellH + 2 * gap;
    let svg = '';
    keys.forEach(([num, letters], idx) => {
      const r = Math.floor(idx / 3), c = idx % 3;
      const x = pad + c * (cellW + gap), y = pad + r * (cellH + gap);
      const isOn = active.has(num);
      svg +=
        `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="8" fill="${isOn ? 'rgba(2, 132, 199, 0.20)' : 'var(--surface-2)'}" stroke="${isOn ? 'var(--accent)' : 'var(--border-col)'}" stroke-width="${isOn ? '1.8' : '1.1'}"></rect>` +
        `<text x="${x + cellW / 2}" y="${y + 17}" text-anchor="middle" font-size="13" font-weight="700" fill="${isOn ? 'var(--accent)' : 'var(--fg)'}" font-family="var(--font-mono)">${num}</text>` +
        `<text x="${x + cellW / 2}" y="${y + 32}" text-anchor="middle" font-size="9.5" font-weight="${isOn ? '650' : '500'}" fill="${isOn ? 'var(--accent)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${letters || '\u00A0'}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="phone-keypad">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Telephone keypad highlighting digits ${esc(digits)}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Telephone digit-to-letter mapping${digits ? ` (pressed: "${esc(digits)}")` : ''}</div>` +
      `</div>`
    );
  }

  function renderZigzagSvg(str, numRows) {
    if (typeof str !== 'string' || !str.length || str.length > 24 || !Number.isInteger(numRows) || numRows < 2 || numRows > 6) return '';
    const coords = [];
    let r = 0, c = 0, down = true;
    for (let i = 0; i < str.length; i++) {
      coords.push({ ch: str[i], r, c });
      if (down) {
        if (r === numRows - 1) { down = false; r--; c++; }
        else r++;
      } else {
        if (r === 0) { down = true; r++; }
        else { r--; c++; }
      }
    }
    const maxC = Math.max(...coords.map((p) => p.c));
    const cell = 28, padX = 16, padY = 14;
    const W = padX * 2 + (maxC + 1) * cell;
    const H = padY * 2 + numRows * cell;
    const pathD = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(padX + p.c * cell + cell / 2).toFixed(1)} ${(padY + p.r * cell + cell / 2).toFixed(1)}`).join(' ');
    let svg = `<path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-opacity="0.35" stroke-linejoin="round"></path>`;
    coords.forEach((p) => {
      const x = padX + p.c * cell + 3;
      const y = padY + p.r * cell + 3;
      svg +=
        `<rect x="${x}" y="${y}" width="${cell - 6}" height="${cell - 6}" rx="5" fill="var(--surface-2)" stroke="var(--border-col)" stroke-width="1.1"></rect>` +
        `<text x="${x + (cell - 6) / 2}" y="${y + (cell - 6) / 2 + 4}" text-anchor="middle" font-size="11.5" font-weight="650" fill="var(--fg)" font-family="var(--font-mono)">${esc(p.ch)}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="zigzag">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 380)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Zigzag layout across ${numRows} rows">${svg}</svg>` +
      `<div class="prob-diagram-caption">Written top-to-bottom then diagonally up across ${numRows} rows; read row by row</div>` +
      `</div>`
    );
  }

  function renderCutStickSvg(n, cuts) {
    if (!Number.isInteger(n) || n < 2 || n > 100 || !isNumArray(cuts)) return '';
    const cutSet = new Set(cuts);
    const W = 360, H = 82, padL = 22, padR = 22;
    const barW = W - padL - padR;
    const xOf = (v) => padL + (v / n) * barW;
    const yTop = 28, barH = 22;
    let svg = `<rect x="${padL}" y="${yTop}" width="${barW}" height="${barH}" rx="4" fill="rgba(217, 119, 6, 0.16)" stroke="var(--warn, #d97706)" stroke-width="1.5"></rect>`;
    for (let i = 0; i <= n; i++) {
      const x = xOf(i);
      const isCut = cutSet.has(i);
      if (isCut) {
        svg +=
          `<line x1="${x.toFixed(1)}" y1="${yTop - 10}" x2="${x.toFixed(1)}" y2="${yTop + barH + 8}" stroke="var(--danger, #dc2626)" stroke-width="2" stroke-dasharray="3 2"></line>` +
          `<circle cx="${x.toFixed(1)}" cy="${yTop - 12}" r="3.5" fill="var(--danger, #dc2626)"></circle>`;
      } else if (n <= 20 || i === 0 || i === n) {
        svg += `<line x1="${x.toFixed(1)}" y1="${yTop + barH - 6}" x2="${x.toFixed(1)}" y2="${yTop + barH}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
      }
      if (n <= 15 || isCut || i === 0 || i === n) {
        svg += `<text x="${x.toFixed(1)}" y="${yTop + barH + 20}" text-anchor="middle" font-size="9.5" font-weight="${isCut ? '700' : '400'}" fill="${isCut ? 'var(--danger, #dc2626)' : 'var(--fg-muted)'}" font-family="var(--font-mono)">${i}</text>`;
      }
    }
    return (
      `<div class="prob-example-diagram" data-diagram-kind="cut-stick">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Wooden stick of length ${n} with cuts at ${cuts.join(', ')}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Stick length ${n}; red dashed lines mark required cut positions [${cuts.slice().sort((a, b) => a - b).join(', ')}]</div>` +
      `</div>`
    );
  }

  function renderJobSchedulingSvg(starts, ends, profits) {
    if (!isNumArray(starts) || !isNumArray(ends) || !isNumArray(profits)) return '';
    const n = Math.min(starts.length, ends.length, profits.length);
    if (n < 2 || n > 10) return '';
    const jobs = Array.from({ length: n }, (_, i) => ({ idx: i, s: starts[i], e: ends[i], p: profits[i] }))
      .sort((a, b) => (a.e !== b.e ? a.e - b.e : a.s - b.s));
    const dp = new Array(n + 1).fill(0);
    const take = new Array(n).fill(false);
    const prevIdx = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let pIdx = 0;
      for (let j = i - 1; j >= 0; j--) {
        if (jobs[j].e <= jobs[i].s) { pIdx = j + 1; break; }
      }
      prevIdx[i] = pIdx;
      const withCur = jobs[i].p + dp[pIdx];
      if (withCur >= dp[i]) {
        dp[i + 1] = withCur;
        take[i] = true;
      } else {
        dp[i + 1] = dp[i];
      }
    }
    const chosen = new Set();
    let cur = n;
    while (cur > 0) {
      if (take[cur - 1]) {
        chosen.add(jobs[cur - 1].idx);
        cur = prevIdx[cur - 1];
      } else {
        cur--;
      }
    }
    const minT = Math.min(...starts), maxT = Math.max(...ends);
    const span = Math.max(1, maxT - minT);
    const W = 380, padL = 22, padR = 22, rowH = 24, topPad = 14;
    const H = topPad + n * rowH + 28;
    const xOf = (v) => padL + ((v - minT) / span) * (W - padL - padR);
    let svg = '';
    for (let i = 0; i < n; i++) {
      const x1 = xOf(starts[i]), x2 = Math.max(x1 + 26, xOf(ends[i]));
      const y = topPad + i * rowH;
      const isWin = chosen.has(i);
      svg +=
        `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="17" rx="5" fill="${isWin ? 'rgba(21, 128, 61, 0.22)' : 'var(--surface-2)'}" stroke="${isWin ? 'var(--success)' : 'var(--border-col)'}" stroke-width="${isWin ? '1.8' : '1.1'}"></rect>` +
        `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${y + 12}" text-anchor="middle" font-size="9.5" font-weight="${isWin ? '700' : '500'}" fill="${isWin ? 'var(--success)' : 'var(--fg)'}" font-family="var(--font-mono)">[${starts[i]},${ends[i]}] +${profits[i]}</text>`;
    }
    const axisY = H - 16;
    svg += `<line x1="${padL}" y1="${axisY}" x2="${W - padR}" y2="${axisY}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
    Array.from(new Set([minT, Math.round((minT + maxT) / 2), maxT])).forEach((t) => {
      svg += `<text x="${xOf(t).toFixed(1)}" y="${axisY + 12}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="job-schedule">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Job scheduling intervals with max profit ${dp[n]}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Green highlighted non-overlapping jobs achieve maximum profit = ${dp[n]}</div>` +
      `</div>`
    );
  }

  function renderMountainSvg(arr, target) {
    if (!isNumArray(arr) || arr.length < 3 || arr.length > 18) return '';
    const n = arr.length;
    const minV = Math.min(0, ...arr), maxV = Math.max(1, ...arr);
    const span = Math.max(1, maxV - minV);
    let peakIdx = 0;
    for (let i = 1; i < n; i++) if (arr[i] > arr[peakIdx]) peakIdx = i;
    const targetIdx = typeof target === 'number' ? arr.indexOf(target) : -1;

    const W = 350, H = 148, padL = 28, padR = 20, padT = 22, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = (i) => padL + (i / (n - 1)) * plotW;
    const yOf = (v) => padT + plotH - ((v - minV) / span) * plotH;
    const baseY = padT + plotH;

    const linePts = arr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const areaPts = `${xOf(0).toFixed(1)},${baseY.toFixed(1)} ${linePts} ${xOf(n - 1).toFixed(1)},${baseY.toFixed(1)}`;
    let svg =
      `<polygon points="${areaPts}" fill="rgba(2, 132, 199, 0.14)"></polygon>` +
      `<polyline points="${linePts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"></polyline>` +
      `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
    arr.forEach((v, i) => {
      const cx = xOf(i), cy = yOf(v);
      const isPeak = i === peakIdx;
      const isTgt = i === targetIdx;
      const col = isTgt ? 'var(--success)' : isPeak ? 'var(--warn, #d97706)' : 'var(--accent)';
      svg +=
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isPeak || isTgt ? 4.5 : 3}" fill="${isPeak || isTgt ? col : 'var(--surface)'}" stroke="${col}" stroke-width="1.6"></circle>` +
        `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isPeak || isTgt ? '700' : '500'}" fill="${isPeak || isTgt ? col : 'var(--fg-secondary)'}" font-family="var(--font-mono)">${v}</text>` +
        `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">${i}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="mountain">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mountain array profile with peak at index ${peakIdx}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Peak at index ${peakIdx} (value ${arr[peakIdx]})${targetIdx >= 0 ? `; first target ${target} at index ${targetIdx}` : typeof target === 'number' ? `; target ${target} not present` : ''}</div>` +
      `</div>`
    );
  }

  function renderCarFleetSvg(target, positions, speeds) {
    if (typeof target !== 'number' || !isNumArray(positions) || !isNumArray(speeds)) return '';
    const n = Math.min(positions.length, speeds.length);
    if (n < 2 || n > 8) return '';
    const cars = Array.from({ length: n }, (_, i) => ({ pos: positions[i], spd: speeds[i], t: (target - positions[i]) / Math.max(1e-6, speeds[i]) }))
      .sort((a, b) => b.pos - a.pos);
    let fleets = 0, slowT = -1;
    const fleetOf = new Map();
    cars.forEach((car, i) => {
      if (car.t > slowT) {
        fleets++;
        slowT = car.t;
      }
      fleetOf.set(i, fleets - 1);
      car.arriveT = slowT;
    });
    const maxT = Math.max(1, ...cars.map((c) => c.arriveT));
    const W = 360, H = 160, padL = 34, padR = 24, padT = 18, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const xOf = (t) => padL + (t / maxT) * plotW;
    const yOf = (p) => padT + plotH - (p / Math.max(1, target)) * plotH;
    const colors = ['var(--accent)', 'var(--success)', 'var(--violet, #7c3aed)', 'var(--warn, #d97706)', 'var(--danger, #dc2626)'];

    let svg =
      `<line x1="${padL}" y1="${yOf(target).toFixed(1)}" x2="${W - padR}" y2="${yOf(target).toFixed(1)}" stroke="var(--danger, #dc2626)" stroke-width="1.5" stroke-dasharray="4 3"></line>` +
      `<text x="${W - padR}" y="${(yOf(target) - 5).toFixed(1)}" text-anchor="end" font-size="9" font-weight="650" fill="var(--danger, #dc2626)" font-family="var(--font-mono)">target = ${target}</text>` +
      `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--fg-muted)" stroke-width="1.2"></line>` +
      `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--fg-muted)" stroke-width="1.2"></line>`;

    cars.forEach((car, i) => {
      const col = colors[fleetOf.get(i) % colors.length];
      svg +=
        `<line x1="${xOf(0).toFixed(1)}" y1="${yOf(car.pos).toFixed(1)}" x2="${xOf(car.arriveT).toFixed(1)}" y2="${yOf(target).toFixed(1)}" stroke="${col}" stroke-width="1.8" opacity="0.86"></line>` +
        `<circle cx="${xOf(0).toFixed(1)}" cy="${yOf(car.pos).toFixed(1)}" r="3.2" fill="${col}"></circle>` +
        `<text x="${padL - 6}" y="${(yOf(car.pos) + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${car.pos}</text>`;
    });
    svg += `<text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="var(--fg-muted)" font-family="var(--font-mono)">time t (0 .. ${Number(maxT.toFixed(1))})</text>`;

    return (
      `<div class="prob-example-diagram" data-diagram-kind="car-fleet">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Car fleet position vs time trajectories forming ${fleets} fleets">${svg}</svg>` +
      `<div class="prob-diagram-caption">Position-vs-time trajectories coloured by fleet (${fleets} fleet${fleets === 1 ? '' : 's'} reach target ${target})</div>` +
      `</div>`
    );
  }

  function renderTrieSvg(words) {
    const clean = (words || []).filter((w) => typeof w === 'string' && w.length >= 1 && w.length <= 10).slice(0, 6);
    if (!clean.length) return '';
    let uid = 1;
    const root = { id: uid++, ch: 'root', end: false, children: new Map() };
    for (const w of clean) {
      let cur = root;
      for (const ch of w) {
        if (!cur.children.has(ch)) cur.children.set(ch, { id: uid++, ch, end: false, children: new Map() });
        cur = cur.children.get(ch);
      }
      cur.end = true;
    }
    const nodes = [];
    const edges = [];
    let slot = 0, maxDepth = 0;
    function layout(node, depth) {
      maxDepth = Math.max(maxDepth, depth);
      const kids = Array.from(node.children.values());
      if (!kids.length) {
        const entry = { node, depth, slot: slot++ };
        nodes.push(entry);
        return entry.slot;
      }
      const kidSlots = kids.map((k) => {
        edges.push([node, k]);
        return layout(k, depth + 1);
      });
      const avg = (kidSlots[0] + kidSlots[kidSlots.length - 1]) / 2;
      nodes.push({ node, depth, slot: avg });
      return avg;
    }
    layout(root, 0);
    const stepX = Math.max(36, Math.min(54, Math.floor(240 / Math.max(1, slot))));
    const stepY = 38;
    const padX = 28, padY = 20;
    const W = Math.max(180, Math.max(1, slot - 1) * stepX + padX * 2);
    const H = maxDepth * stepY + padY * 2 + 8;
    const pos = new Map();
    nodes.forEach((e) => pos.set(e.node.id, { x: padX + e.slot * stepX, y: padY + e.depth * stepY }));
    let svg = '';
    edges.forEach(([a, b]) => {
      const p1 = pos.get(a.id), p2 = pos.get(b.id);
      svg += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="var(--fg-muted)" stroke-width="1.3" opacity="0.72"></line>`;
    });
    nodes.forEach(({ node }) => {
      const pt = pos.get(node.id);
      const isRoot = node === root;
      const r = isRoot ? 15 : 12;
      svg +=
        (node.end ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${r}" fill="var(--surface)"></circle>` : '') +
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${r}" fill="${node.end ? 'rgba(21, 128, 61, 0.20)' : isRoot ? 'var(--surface-2)' : 'var(--surface)'}" stroke="${node.end ? 'var(--success)' : 'var(--fg-muted)'}" stroke-width="${node.end ? '2' : '1.3'}"></circle>` +
        (node.end ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${r - 3.2}" fill="none" stroke="var(--success)" stroke-width="0.9"></circle>` : '') +
        `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="${isRoot ? 9 : 11}" font-weight="${node.end ? '700' : '600'}" fill="${node.end ? 'var(--success)' : 'var(--fg)'}" font-family="var(--font-mono)">${esc(node.ch)}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="trie">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 340)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Prefix trie containing ${esc(clean.join(', '))}">${svg}</svg>` +
      `<div class="prob-diagram-caption">Prefix tree for [${clean.map((w) => `"${esc(w)}"`).join(', ')}]; double-ringed green nodes mark end of word</div>` +
      `</div>`
    );
  }

  function renderInterleavingSvg(s1, s2, s3) {
    if (typeof s1 !== 'string' || typeof s2 !== 'string' || typeof s3 !== 'string') return '';
    if (s1.length + s2.length !== s3.length || s3.length < 2 || s3.length > 16) return '';
    const m = s1.length, n = s2.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(false));
    dp[0][0] = true;
    for (let i = 0; i <= m; i++) {
      for (let j = 0; j <= n; j++) {
        if (i > 0 && dp[i - 1][j] && s1[i - 1] === s3[i + j - 1]) dp[i][j] = true;
        if (j > 0 && dp[i][j - 1] && s2[j - 1] === s3[i + j - 1]) dp[i][j] = true;
      }
    }
    if (!dp[m][n]) return '';
    const src = [];
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && dp[i - 1][j] && s1[i - 1] === s3[i + j - 1]) {
        src.push(1);
        i--;
      } else {
        src.push(2);
        j--;
      }
    }
    src.reverse();
    const cell = 24, gap = 3, padX = 14, padY = 14;
    const W = padX * 2 + s3.length * (cell + gap) - gap;
    const H = padY * 2 + cell + 16;
    let svg = '';
    for (let k = 0; k < s3.length; k++) {
      const x = padX + k * (cell + gap);
      const from1 = src[k] === 1;
      svg +=
        `<rect x="${x}" y="${padY}" width="${cell}" height="${cell}" rx="5" fill="${from1 ? 'rgba(2, 132, 199, 0.20)' : 'rgba(21, 128, 61, 0.20)'}" stroke="${from1 ? 'var(--accent)' : 'var(--success)'}" stroke-width="1.3"></rect>` +
        `<text x="${x + cell / 2}" y="${padY + cell / 2 + 4}" text-anchor="middle" font-size="11.5" font-weight="650" fill="${from1 ? 'var(--accent)' : 'var(--success)'}" font-family="var(--font-mono)">${esc(s3[k])}</text>` +
        `<text x="${x + cell / 2}" y="${padY + cell + 12}" text-anchor="middle" font-size="8.5" fill="var(--fg-muted)" font-family="var(--font-mono)">s${src[k]}</text>`;
    }
    return (
      `<div class="prob-example-diagram" data-diagram-kind="interleaving">` +
      `<svg class="prob-diagram-svg" style="max-width:${Math.min(W, 380)}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Interleaving string colour breakdown">${svg}</svg>` +
      `<div class="prob-diagram-caption">Blue blocks come in order from s1 ("${esc(s1)}"), green blocks from s2 ("${esc(s2)}")</div>` +
      `</div>`
    );
  }

  function renderCalendarSvg(tcArgs) {
    if (!Array.isArray(tcArgs) || !Array.isArray(tcArgs[0]) || !Array.isArray(tcArgs[1])) return '';
    const ops = tcArgs[0], args = tcArgs[1];
    const booked = [];
    const attempts = [];
    for (let i = 0; i < ops.length; i++) {
      if (ops[i] === 'book' && Array.isArray(args[i]) && args[i].length === 2) {
        const [s, e] = args[i];
        const ok = booked.every(([bs, be]) => e <= bs || s >= be);
        if (ok) booked.push([s, e]);
        attempts.push({ s, e, ok });
      }
    }
    if (!attempts.length || attempts.length > 8) return '';
    const minV = Math.min(...attempts.map((a) => a.s));
    const maxV = Math.max(...attempts.map((a) => a.e));
    const span = Math.max(1, maxV - minV);
    const W = 360, padL = 22, padR = 22, rowH = 22, topPad = 14;
    const H = topPad + attempts.length * rowH + 26;
    const xOf = (v) => padL + ((v - minV) / span) * (W - padL - padR);
    let svg = '';
    attempts.forEach((a, idx) => {
      const x1 = xOf(a.s), x2 = Math.max(x1 + 22, xOf(a.e)), y = topPad + idx * rowH;
      svg +=
        `<rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="15" rx="4" fill="${a.ok ? 'rgba(21, 128, 61, 0.20)' : 'rgba(220, 38, 38, 0.16)'}" stroke="${a.ok ? 'var(--success)' : 'var(--danger, #dc2626)'}" stroke-width="1.4" ${a.ok ? '' : 'stroke-dasharray="3 2"'}></rect>` +
        `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${y + 11}" text-anchor="middle" font-size="9.5" font-weight="650" fill="${a.ok ? 'var(--success)' : 'var(--danger, #dc2626)'}" font-family="var(--font-mono)">[${a.s},${a.e}) ${a.ok ? 'OK' : 'conflict'}</text>`;
    });
    const axisY = H - 14;
    svg += `<line x1="${padL}" y1="${axisY}" x2="${W - padR}" y2="${axisY}" stroke="var(--fg-muted)" stroke-width="1"></line>`;
    Array.from(new Set([minV, Math.round((minV + maxV) / 2), maxV])).forEach((t) => {
      svg += `<text x="${xOf(t).toFixed(1)}" y="${axisY + 11}" text-anchor="middle" font-size="9.5" fill="var(--fg-muted)" font-family="var(--font-mono)">${t}</text>`;
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="calendar-intervals">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calendar booking timeline">${svg}</svg>` +
      `<div class="prob-diagram-caption">Green = booked without overlap, red dashed = rejected double-booking</div>` +
      `</div>`
    );
  }

  function renderBusRoutesSvg(routes, source, target) {
    if (!Array.isArray(routes) || !routes.length || routes.length > 5) return '';
    const W = 370, rowH = 34, padL = 62, padR = 16, padT = 14;
    const H = padT * 2 + routes.length * rowH;
    const stopCounts = new Map();
    routes.forEach((rt) => (rt || []).forEach((s) => stopCounts.set(s, (stopCounts.get(s) || 0) + 1)));
    const colors = ['var(--accent)', 'var(--success)', 'var(--violet, #7c3aed)', 'var(--warn, #d97706)', 'var(--danger, #dc2626)'];
    let svg = '';
    routes.forEach((rt, rIdx) => {
      if (!Array.isArray(rt) || !rt.length) return;
      const y = padT + rIdx * rowH + rowH / 2;
      const col = colors[rIdx % colors.length];
      svg += `<text x="10" y="${y + 4}" font-size="9.5" font-weight="650" fill="${col}" font-family="var(--font-mono)">Bus ${rIdx}</text>`;
      const stops = rt.slice(0, 6);
      const step = Math.min(62, Math.floor((W - padL - padR - 20) / Math.max(1, stops.length - 1)));
      if (stops.length >= 2) {
        svg += `<line x1="${padL + 12}" y1="${y}" x2="${padL + 12 + (stops.length - 1) * step}" y2="${y}" stroke="${col}" stroke-width="2" stroke-opacity="0.55"></line>`;
      }
      stops.forEach((st, sIdx) => {
        const cx = padL + 12 + sIdx * step;
        const isSrc = st === source, isDst = st === target, isTransfer = (stopCounts.get(st) || 0) >= 2;
        const fill = isSrc ? 'rgba(2, 132, 199, 0.24)' : isDst ? 'rgba(21, 128, 61, 0.24)' : isTransfer ? 'rgba(217, 119, 6, 0.22)' : 'var(--surface)';
        const stroke = isSrc ? 'var(--accent)' : isDst ? 'var(--success)' : isTransfer ? 'var(--warn, #d97706)' : col;
        svg +=
          `<circle cx="${cx}" cy="${y}" r="11" fill="var(--surface)"></circle>` +
          `<circle cx="${cx}" cy="${y}" r="11" fill="${fill}" stroke="${stroke}" stroke-width="${isSrc || isDst || isTransfer ? '2' : '1.3'}"></circle>` +
          `<text x="${cx}" y="${y + 3.5}" text-anchor="middle" font-size="9.5" font-weight="650" fill="var(--fg)" font-family="var(--font-mono)">${esc(st)}</text>`;
      });
    });
    return (
      `<div class="prob-example-diagram" data-diagram-kind="bus-routes">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bus routes transit diagram">${svg}</svg>` +
      `<div class="prob-diagram-caption">Blue = source (${esc(source)}), green = target (${esc(target)}), amber = shared transfer stops</div>` +
      `</div>`
    );
  }

  function renderGraphDiagramHtml(lcNum, vars, parsedOut) {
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

    if (lcNum === 815 && Array.isArray(vars.routes)) {
      return renderBusRoutesSvg(vars.routes, vars.source, vars.target);
    }

    const nodes = [];
    const edges = [];
    let directed = true;
    const dangerEdges = new Set();
    const accentNodes = new Set();
    const successNodes = new Set();
    const nodeColorOverride = new Map();
    let caption = '';

    const edgeKey = (u, v, isDir) => (isDir ? `${u}->${v}` : String(u) < String(v) ? `${u}-${v}` : `${v}-${u}`);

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
      if (vars.src !== undefined) accentNodes.add(vars.src);
      if (vars.dst !== undefined) successNodes.add(vars.dst);
      caption = `Weighted flight graph (blue = src ${vars.src}, green = dst ${vars.dst})`;
    } else if (Array.isArray(vars.times) && vars.times.length) {
      const nodeSet = new Set();
      if (Number.isInteger(vars.n)) for (let i = 1; i <= vars.n && i <= 10; i++) nodeSet.add(i);
      vars.times.forEach((t) => {
        if (Array.isArray(t) && t.length >= 3) {
          nodeSet.add(t[0]);
          nodeSet.add(t[1]);
          edges.push({ from: t[0], to: t[1], label: String(t[2]) });
        }
      });
      nodes.push(...Array.from(nodeSet).sort((a, b) => a - b));
      if (vars.k !== undefined) accentNodes.add(vars.k);
      caption = `Directed weighted network starting from source node k = ${vars.k}`;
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
      caption = 'Arrows point from prerequisite course to dependent course';
    } else if (Array.isArray(vars.tickets) && vars.tickets.length) {
      const nodeSet = new Set();
      vars.tickets.forEach((tk) => {
        if (Array.isArray(tk) && tk.length >= 2) {
          nodeSet.add(String(tk[0]));
          nodeSet.add(String(tk[1]));
          edges.push({ from: String(tk[0]), to: String(tk[1]), label: '' });
        }
      });
      nodes.push(...Array.from(nodeSet));
      accentNodes.add('JFK');
      caption = 'Directed flight ticket graph starting from JFK';
    } else if (Array.isArray(vars.pairs) && vars.pairs.length) {
      const nodeSet = new Set();
      vars.pairs.forEach((pr) => {
        if (Array.isArray(pr) && pr.length >= 2) {
          nodeSet.add(pr[0]);
          nodeSet.add(pr[1]);
          edges.push({ from: pr[0], to: pr[1], label: '' });
        }
      });
      nodes.push(...Array.from(nodeSet).sort((a, b) => a - b));
      caption = 'Directed Eulerian path graph formed by pairs [start, end]';
    } else if (Array.isArray(vars.equations) && Array.isArray(vars.values) && vars.equations.length) {
      const nodeSet = new Set();
      vars.equations.forEach((eq, idx) => {
        if (Array.isArray(eq) && eq.length >= 2) {
          nodeSet.add(String(eq[0]));
          nodeSet.add(String(eq[1]));
          edges.push({ from: String(eq[0]), to: String(eq[1]), label: String(vars.values[idx] ?? '') });
        }
      });
      nodes.push(...Array.from(nodeSet));
      caption = 'Weighted ratio graph: edge a -> b with weight v represents a / b = v';
    } else if (Array.isArray(vars.adjList) && vars.adjList.length) {
      directed = false;
      const seenEdge = new Set();
      vars.adjList.forEach((nbrs, idx) => {
        const u = idx + 1;
        nodes.push(u);
        if (Array.isArray(nbrs)) {
          nbrs.forEach((v) => {
            const key = edgeKey(u, v, false);
            if (!seenEdge.has(key)) {
              seenEdge.add(key);
              edges.push({ from: u, to: v, label: '' });
            }
          });
        }
      });
      caption = 'Undirected graph adjacency structure';
    } else if (Array.isArray(vars.graph) && vars.graph.length) {
      directed = false;
      const seenEdge = new Set();
      vars.graph.forEach((nbrs, u) => {
        nodes.push(u);
        if (Array.isArray(nbrs)) {
          nbrs.forEach((v) => {
            const key = edgeKey(u, v, false);
            if (!seenEdge.has(key)) {
              seenEdge.add(key);
              edges.push({ from: u, to: v, label: '' });
            }
          });
        }
      });
      if (lcNum === 785) {
        const colour = new Map();
        let bipartite = true;
        for (const start of nodes) {
          if (colour.has(start)) continue;
          colour.set(start, 0);
          const q = [start];
          while (q.length) {
            const u = q.shift();
            for (const v of (vars.graph[u] || [])) {
              if (!colour.has(v)) {
                colour.set(v, 1 - colour.get(u));
                q.push(v);
              } else if (colour.get(v) === colour.get(u)) {
                bipartite = false;
                dangerEdges.add(edgeKey(u, v, false));
              }
            }
          }
        }
        nodes.forEach((u) => {
          if (colour.get(u) === 0) accentNodes.add(u);
          else successNodes.add(u);
        });
        caption = bipartite
          ? 'Valid 2-colouring: every edge connects blue (Set A) to green (Set B)'
          : 'Not bipartite: red edge(s) link two nodes forced into the same colour group';
      } else {
        caption = 'Undirected graph to traverse visiting every node';
      }
    } else if ((Array.isArray(vars.edges) && vars.edges.length) || (Array.isArray(vars.connections) && vars.connections.length)) {
      directed = false;
      const rawEdges = vars.edges || vars.connections;
      const nodeSet = new Set();
      const baseZero = lcNum !== 684;
      if (Number.isInteger(vars.n)) {
        for (let i = 0; i < vars.n && i < 10; i++) nodeSet.add(baseZero ? i : i + 1);
      }
      rawEdges.forEach((e) => {
        if (Array.isArray(e) && e.length >= 2) {
          nodeSet.add(e[0]);
          nodeSet.add(e[1]);
          edges.push({ from: e[0], to: e[1], label: '' });
        }
      });
      nodes.push(...Array.from(nodeSet).sort((a, b) => a - b));

      if (lcNum === 684 || lcNum === 261) {
        const parent = new Map(nodes.map((u) => [u, u]));
        const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
        edges.forEach((e) => {
          const ra = find(e.from), rb = find(e.to);
          if (ra === rb) dangerEdges.add(edgeKey(e.from, e.to, false));
          else parent.set(ra, rb);
        });
        caption = lcNum === 684
          ? 'Red highlighted edge completes a cycle and is the redundant connection'
          : dangerEdges.size
          ? 'Contains a cycle (red edge), so this graph is not a valid tree'
          : 'Connected and acyclic, forming a valid tree';
      } else if (lcNum === 1192) {
        if (Array.isArray(parsedOut)) {
          parsedOut.forEach((br) => {
            if (Array.isArray(br) && br.length === 2) dangerEdges.add(edgeKey(br[0], br[1], false));
          });
        }
        caption = 'Red dashed edge(s) are critical bridges whose removal disconnects the network';
      } else if (lcNum === 310) {
        if (Array.isArray(parsedOut)) parsedOut.forEach((r) => accentNodes.add(r));
        caption = `Blue highlighted centre node(s) [${Array.isArray(parsedOut) ? parsedOut.join(', ') : ''}] yield minimum height trees`;
      } else if (lcNum === 323) {
        const adj = new Map(nodes.map((u) => [u, []]));
        edges.forEach((e) => { adj.get(e.from)?.push(e.to); adj.get(e.to)?.push(e.from); });
        const seen = new Set();
        const compCols = ['var(--accent)', 'var(--success)', 'var(--violet, #7c3aed)', 'var(--warn, #d97706)'];
        let compCount = 0;
        for (const u of nodes) {
          if (seen.has(u)) continue;
          const col = compCols[compCount % compCols.length];
          compCount++;
          const q = [u];
          seen.add(u);
          while (q.length) {
            const cur = q.shift();
            nodeColorOverride.set(cur, col);
            for (const nxt of (adj.get(cur) || [])) {
              if (!seen.has(nxt)) { seen.add(nxt); q.push(nxt); }
            }
          }
        }
        caption = `${compCount} distinct connected component${compCount === 1 ? '' : 's'} shown by node colour`;
      } else {
        caption = 'Undirected graph structure';
      }
    } else {
      return '';
    }

    if (nodes.length < 2 || nodes.length > 10) return '';
    const W = 336;
    const H = 176;
    const cx = W / 2;
    const cy = H / 2;
    const pos = new Map();

    // Put single high-degree hub at centre for star graphs (LC 847 Ex 1, LC 310 Ex 1)
    const deg = new Map(nodes.map((u) => [u, 0]));
    edges.forEach((e) => { deg.set(e.from, (deg.get(e.from) || 0) + 1); deg.set(e.to, (deg.get(e.to) || 0) + 1); });
    const hub = nodes.length >= 4 ? nodes.find((u) => deg.get(u) === nodes.length - 1 && edges.length === nodes.length - 1) : undefined;
    if (hub !== undefined) {
      pos.set(hub, { x: cx, y: cy });
      const rim = nodes.filter((u) => u !== hub);
      rim.forEach((id, i) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / rim.length;
        pos.set(id, { x: cx + 92 * Math.cos(ang), y: cy + 56 * Math.sin(ang) });
      });
    } else {
      const rad = Math.min(112, Math.max(58, nodes.length * 17));
      const radY = 56;
      nodes.forEach((id, i) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
        pos.set(id, { x: cx + rad * Math.cos(ang), y: cy + radY * Math.sin(ang) });
      });
    }

    const markerId = nextDiagId('prob-gr-arr');
    const dangerMarkerId = nextDiagId('prob-gr-darr');
    let svg = directed
      ? `<defs>` +
        `<marker id="${markerId}" viewBox="0 0 10 10" refX="21" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-muted)"></path></marker>` +
        `<marker id="${dangerMarkerId}" viewBox="0 0 10 10" refX="21" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--danger, #dc2626)"></path></marker>` +
        `</defs>`
      : '';

    const dirPairs = new Set(edges.map((e) => `${e.from}->${e.to}`));
    edges.forEach((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return;
      const isDanger = dangerEdges.has(edgeKey(e.from, e.to, directed));
      const stroke = isDanger ? 'var(--danger, #dc2626)' : 'var(--fg-muted)';
      const sw = isDanger ? '2.2' : '1.4';
      const dash = isDanger && lcNum === 1192 ? 'stroke-dasharray="4 2"' : '';
      const hasReverse = directed && dirPairs.has(`${e.to}->${e.from}`);
      if (hasReverse) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = (-dy / len) * 16, ny = (dx / len) * 16;
        const qx = (a.x + b.x) / 2 + nx, qy = (a.y + b.y) / 2 + ny;
        svg += `<path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${qx.toFixed(1)} ${qy.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${sw}" ${dash} marker-end="url(#${isDanger ? dangerMarkerId : markerId})"></path>`;
      } else {
        svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" ${dash} ${directed ? `marker-end="url(#${isDanger ? dangerMarkerId : markerId})"` : ''}></line>`;
      }
      if (e.label) {
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 4;
        const lw = Math.max(24, e.label.length * 6.5 + 10);
        svg +=
          `<rect x="${(mx - lw / 2).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="${lw.toFixed(1)}" height="14" rx="4" fill="var(--surface)" stroke="var(--border-col)" stroke-width="0.8"></rect>` +
          `<text x="${mx.toFixed(1)}" y="${(my + 1).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="650" fill="var(--accent)" font-family="var(--font-mono)">${esc(e.label)}</text>`;
      }
    });

    const isStringNodes = nodes.some((id) => String(id).length >= 3);
    nodes.forEach((id) => {
      const pt = pos.get(id);
      const isAcc = accentNodes.has(id);
      const isSuc = successNodes.has(id);
      const customCol = nodeColorOverride.get(id);
      const fill = isAcc ? 'rgba(2, 132, 199, 0.20)' : isSuc ? 'rgba(21, 128, 61, 0.20)' : 'var(--surface)';
      const stroke = customCol || (isAcc ? 'var(--accent)' : isSuc ? 'var(--success)' : 'var(--fg-muted)');
      const txtCol = customCol || (isAcc ? 'var(--accent)' : isSuc ? 'var(--success)' : 'var(--fg)');
      if (isStringNodes) {
        const pw = Math.max(36, String(id).length * 7.5 + 14);
        svg +=
          `<rect x="${(pt.x - pw / 2).toFixed(1)}" y="${(pt.y - 12).toFixed(1)}" width="${pw.toFixed(1)}" height="24" rx="12" fill="var(--surface)"></rect>` +
          `<rect x="${(pt.x - pw / 2).toFixed(1)}" y="${(pt.y - 12).toFixed(1)}" width="${pw.toFixed(1)}" height="24" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="${isAcc || isSuc ? '2' : '1.4'}"></rect>` +
          `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="650" fill="${txtCol}" font-family="var(--font-mono)">${esc(id)}</text>`;
      } else {
        svg +=
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="var(--surface)"></circle>` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="13.5" fill="${fill}" stroke="${stroke}" stroke-width="${isAcc || isSuc || customCol ? '2' : '1.4'}"></circle>` +
          `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="650" fill="${txtCol}" font-family="var(--font-mono)">${esc(id)}</text>`;
      }
    });

    return (
      `<div class="prob-example-diagram" data-diagram-kind="graph">` +
      `<svg class="prob-diagram-svg" style="max-width:${W}px;" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graph example diagram">${svg}</svg>` +
      `<div class="prob-diagram-caption">${esc(caption)}</div>` +
      `</div>`
    );
  }

  function buildExampleDiagramHtml(p, ex, idx) {
    if (!p || p.isSql || !ex) return '';
    const lcNum = extractProblemLcNum(p);
    const allowSecond = new Set([
      6, 11, 42, 48, 54, 84, 141, 149, 200, 226, 261, 310, 323, 332, 542, 587, 684, 699, 778, 785, 847, 973, 1368, 1547, 1631,
    ]).has(lcNum);
    if (idx > 0 && !(idx === 1 && allowSecond)) return '';

    const vars = parseNamedAssignments(ex.input || '');
    const tcArgs = p.testCases?.[idx]?.args;
    const parsedOut = safeParseLiteral(String(ex.output ?? ''));
    const tags = new Set((p.tags || []).map((t) => String(t).toLowerCase()));
    const sig = String(p.starterCode?.python || '').toLowerCase();

    // 1. Bespoke geometric / visual interactive diagrams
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
    if (lcNum === 218) {
      const b = vars.buildings || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      return renderSkylineSvg(b, parsedOut);
    }
    if (lcNum === 699) {
      const pos = vars.positions || (Array.isArray(tcArgs?.[0]) ? tcArgs[0] : null);
      return renderFallingSquaresSvg(pos);
    }
    if ([149, 587, 973, 2013].includes(lcNum)) {
      return renderCoordinatePlaneSvg(lcNum, vars, tcArgs);
    }
    if (lcNum === 17) {
      const dig = vars.digits !== undefined ? vars.digits : tcArgs?.[0];
      return renderPhoneKeypadSvg(dig);
    }
    if (lcNum === 6) {
      return renderZigzagSvg(vars.s ?? tcArgs?.[0], vars.numRows ?? tcArgs?.[1]);
    }
    if (lcNum === 1547) {
      return renderCutStickSvg(vars.n ?? tcArgs?.[0], vars.cuts ?? tcArgs?.[1]);
    }
    if (lcNum === 1235) {
      return renderJobSchedulingSvg(vars.startTime ?? tcArgs?.[0], vars.endTime ?? tcArgs?.[1], vars.profit ?? tcArgs?.[2]);
    }
    if (lcNum === 1095) {
      const mArr = vars.mountainArr || vars.array || tcArgs?.[1];
      const tgt = vars.target !== undefined ? vars.target : tcArgs?.[0];
      return renderMountainSvg(mArr, tgt);
    }
    if (lcNum === 853) {
      const tgt = vars.target !== undefined ? vars.target : tcArgs?.[0];
      const pos = vars.position || tcArgs?.[1];
      const spd = vars.speed || tcArgs?.[2];
      return renderCarFleetSvg(tgt, pos, spd);
    }
    if ((lcNum === 208 || lcNum === 211) && Array.isArray(tcArgs?.[0]) && Array.isArray(tcArgs?.[1])) {
      const words = [];
      tcArgs[0].forEach((op, i) => {
        if ((op === 'insert' || op === 'addWord') && typeof tcArgs[1][i]?.[0] === 'string') {
          words.push(tcArgs[1][i][0]);
        }
      });
      return renderTrieSvg(words);
    }
    if (lcNum === 97) {
      return renderInterleavingSvg(vars.s1 ?? tcArgs?.[0], vars.s2 ?? tcArgs?.[1], vars.s3 ?? tcArgs?.[2]);
    }
    if (lcNum === 729) {
      return renderCalendarSvg(tcArgs);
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
    if (
      [133, 207, 210, 261, 310, 323, 332, 399, 684, 743, 785, 787, 815, 847, 1192, 1584, 2097].includes(lcNum) ||
      Array.isArray(vars.flights) ||
      Array.isArray(vars.prerequisites) ||
      Array.isArray(vars.adjList) ||
      Array.isArray(vars.times) ||
      Array.isArray(vars.tickets) ||
      Array.isArray(vars.connections) ||
      Array.isArray(vars.routes)
    ) {
      const gHtml = renderGraphDiagramHtml(lcNum, vars, parsedOut);
      if (gHtml) return gHtml;
    }

    // 5. Binary Trees
    if (
      [105, 106, 108, 173, 199].includes(lcNum) ||
      sig.includes('treenode') ||
      tags.has('binary tree') ||
      tags.has('binary search tree') ||
      Array.isArray(vars.root)
    ) {
      const tHtml = renderTreeDiagramHtml(lcNum, vars, parsedOut, tcArgs);
      if (tHtml) return tHtml;
    }

    // 6. Linked Lists
    if (
      lcNum === 23 ||
      sig.includes('listnode') ||
      tags.has('linked list') ||
      Array.isArray(vars.head) ||
      (Array.isArray(vars.list1) && Array.isArray(vars.list2))
    ) {
      const llHtml = renderLinkedListDiagramHtml(lcNum, vars, parsedOut);
      if (llHtml) return llHtml;
    }

    // 7. 2D Matrices, Grids & N-Queens
    if (
      [36, 48, 51, 52, 54, 62, 63, 64, 73, 74, 79, 130, 200, 212, 221, 240, 286, 289, 329, 417, 427, 542, 695, 733, 778, 909, 994, 1368, 1631].includes(lcNum) ||
      isMatrix2DVal(vars.matrix || vars.grid || vars.board || vars.obstacleGrid || vars.image || vars.rooms || vars.mat)
    ) {
      const mHtml = renderMatrixDiagramHtml(lcNum, vars, parsedOut, tcArgs);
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
