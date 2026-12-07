# AGENT.md: Algo Studio Developer and AI Agent Handoff Guide

Read this document in full before modifying any code, curriculum data, tests, or build scripts in Algo Studio (`https://github.com/elim316/algo-studio`, live offline PWA at `https://elim316.github.io/algo-studio/`). Whenever you ship a new feature, endpoint, invariant, or curriculum change, update this file and `README.md` before pushing so the next human or AI agent can pick up seamlessly.

## 1. Project Overview and Core Principles

Algo Studio is a zero-dependency, offline-first coding interview workbench for Software Engineer (SWE) and Forward Deployed Engineer (FDE) preparation. It delivers 406 runnable problems across 6 structured courses with live execution, an interactive Python Tutor memory visualiser, a 20-criterion rubric scorer, spaced-repetition scheduling, pressure recall drills, mock interview and OA simulators, empirical Big-O plotting, a dot-grid whiteboard scratchpad, and optional private GitHub Gist sync.

Hard engineering principles:
- Zero external runtime dependencies: pure Python 3 standard library on the backend and vanilla HTML, CSS, and JavaScript on the frontend (no pip installs, no npm build pipelines, no React/Vite bundlers).
- Three deployment modes from one codebase:
  1. Auto-updating offline Progressive Web App (`https://elim316.github.io/algo-studio/`), built on every push to `main` by `.github/workflows/deploy-pages.yml` running `python3 build_single_html.py --pwa-dir dist`.
  2. Single-file offline HTML (`AlgoStudio.html`), built via `python3 build_single_html.py` for zero-terminal ChromeOS or desktop `file://` execution via Pyodide WebAssembly (`v0.27.2`) and `localStorage`.
  3. Local Python 3 HTTP server (`python3 launch_app.py` or `./start.sh`, default `http://127.0.0.1:8788`), storing state in `data/progress.json` with optional Go compilation and live auto-reload.
- Privacy first: user progress, drafts, submissions, whiteboards, API keys, and Gist tokens stay strictly local (browser `localStorage` in PWA/`file://` mode or git-ignored `data/` with `0o600` permissions in local server mode). Never commit secrets, personal email addresses, or user progress files.

## 2. Owner Style and Editorial Rules

- Use British English across all UI copy, comments, and documentation (visualiser, customisable, synchronised, centralised, personalise, modelling, behaviour, colour, practise as verb).
- Avoid em dashes, en dashes, and middle-dot separators in prose and UI labels (use colons, commas, slashes, or parentheses instead).
- Avoid decorative emojis in headers, badges, or documentation. Keep only clean inline vector SVG icons and minimal functional toolbar symbols (`🌙`/`☀️`, `◫`, `⚠`, `⛶`, `↵`, `↗`, `●`).
- Keep UI animations crisp and functional (`ease-out` entrances, faster exits, no bouncy utility motion, no `transition: all` in CSS, and full `prefers-reduced-motion` support).

## 3. Repository Architecture and File Map

Core backend and curriculum modules (pure Python 3 stdlib):
- `server.py`: Threading HTTP server (`AlgoStudioHandler`), Python/TypeScript/Go code runner, `sys.settrace` Python Tutor frame tracer, partial execution up to `SyntaxError` (`_build_partial_executable_python`), 5-axis / 20-criterion AST rubric analyser (`analyse_user_code`, `analyse_curated_code`), approach checker, FDE stress tester, offline AST and optional live Gemini 2.5 Co-Pilot, spaced-repetition analytics, atomic progress persistence (`data/progress.json`), and auto-reload file watcher (`_watch_self`).
- `curriculum_data.py`: Assembles the 120-day SWE/FDE curriculum (`PROBLEMS`, `PROBLEMS_BY_DAY`, `PHASES`, `ALL_TAGS`, `EDGE_CASE_PLAYBOOK`, `EDGE_CASE_RESOURCES`) across 16 progressive phases and 86 topics. All 120 days are distinct runnable problems (15 multi-language Python/Go/TS days from `problems_part1.py` and `problems_part2.py`, 59 hydrated from `curated_catalog.json` including Day 115 SQLite 3, and 46 bespoke problems from `curriculum_extra_46.py`).
- `problems_part1.py` and `problems_part2.py`: Detailed multi-language problems (Python, Go, TypeScript) with full test suites, progressive hints, mental-model pivots, and optimal reference implementations.
- `curriculum_extra_46.py`: 46 bespoke runnable coding problems completing the 120-day list with zero placeholder days.
- `edge_cases_data.py`: 9-domain edge-case playbook (35 algorithmic traps), verified reference links, and 146 expanded hidden test cases across core engines.
- `curated_hidden_58.py`: 290 verified categorised hidden edge-case tests for the 58 curated-hydrated coding days (every coding day has at least 5 hidden edge cases).
- `adversarial_tests.py`: 2,528+ reference-verified adversarial hidden test cases (`EXTRA_DAILY_TESTS` merged by `curriculum_data.py` bringing the 120-day suite to 1,530+ cases including 25 on Day 12, and `EXTRA_CURATED_TESTS` merged by `curated_lists.py` bringing the 236 Python curated problems to 2,474+ cases with revealable hidden edge cases and automatic first-failing-case trace capture).
- `curated_catalog.json` and `curated_lists.py`: 286 unique runnable problems backing `LeetCode Top 150`, `Grind 75`, `Grind 70 (Core)`, `NeetCode 150`, and `SQL 50`. Includes Python harnesses for `ListNode`, `TreeNode`, Graph `Node`, `QuadTree`, and class-design APIs, plus live `sqlite3` execution with MySQL-compatible scalar helpers.
- `algo_studio_v3.py`: Shared v2.4 engine powering Empirical Big-O Scaling Benchmarks (`run_complexity_benchmark`), Think-Aloud Interview Communication Grading (`grade_think_aloud_transcript`), and Private GitHub Gist Sync (`sync_github_gist_local`). Runs identically in CPython 3 and inside Pyodide WebAssembly.

Frontend assets (`public/`):
- `public/index.html`: Complete workbench UI (HTML, CSS, and primary client logic) including the top course and problem selector, Code Editor with dual Python Tutor gutter SVG arrows and breakpoints, shared 200-step Undo/Redo history stack, Test Console and Line Debugger, Resizable Python Tutor Memory Visualiser (`#live-visualiser-card`) with in-place code editing (`#pt-inline-editor`), Guided Coaching and 20-criterion rubric scorecard (`#pane-coach`), Optimal Walkthrough and Spaced Repetition (`#pane-walkthrough`), and the collapsible Right-Hand AI Co-Pilot Sidebar (`#copilot-dock`).
- `public/studio_v2.js`: Curated lists engine (`window.StudioV2` <-> `window.AlgoStudioBridge`), Tab 5 (`#pane-lists`) NeetCode 150 and SQL 50 SVG prerequisite graphs, Tab 2 Pressure Recall Drills (Line Recall, Token Blitz, Blind Master), 4-stage 45-minute Mock Interview and 75-minute 3-question OA simulators, Multi-Approach Trade-Off Matrix, Editor Find/Replace (`Ctrl+F`/`Ctrl+H`) and Go to Line (`Ctrl+G`), and 5-mode Copy for AI prompt builder.
- `public/studio_v3.js`: v2.4 UI extensions including theme-adaptive Problem Statement & Example SVG Diagrams (`buildExampleDiagramHtml` / `renderProblemExampleDiagrams` across 45/120 daily and 107/286 curated problems), plus live step-by-step execution visualisers above the Python Tutor heap (`onVisualiserFrame` -> Binary Trees `depth < 6`, Horizontal Linked List chains with cycle detection and LRU Cache slots, Prefix Tries, N-Queens/Sudoku boards, Trapping Rain Water with overcount/negative-water/undercount diagnostics, Container With Most Water, Histograms, Stock Charts, Interval Timelines and Skyline Sweep Lines, 2D Coordinate Planes for Convex Hull/MST/Collinear Points, Union-Find component forests, Binary Heap and Two-Heap balance trees, Monotonic Stack resolution arcs and Sliding-Window Deques, Index and Answer-Space Binary Search gauges, Bitmask ribbons, 2D Matrix/DP grids, Adjacency Graphs, String Sliding Window / Need-vs-Window / KMP / Bracket Stack tapes, 1D DP / Prefix strips, and general 1D pointer windows), per-problem dot-grid Whiteboard Scratchpad (`progress.whiteboards`), Empirical Big-O Scaling Plotter, 30-Second Pattern Recognition Flash Drills (`progress.flashDrillStats`), Think-Aloud Web Speech API recorder and 4-pillar grader, and Private GitHub Gist Sync panel.
- `public/favicon.svg`: Vector app icon.

Browser bundling, launchers, and CI:
- `build_single_html.py`: Bundles `public/*`, gzipped curriculum/catalog JSON, Python backend modules, `pyodide_shim.py`, and the browser fetch interceptor (`BROWSER_RUNTIME_JS`) into either standalone `AlgoStudio.html` or the offline Service Worker PWA under `dist/`.
- `pyodide_shim.py`: In-process Python execution shim for Pyodide WebAssembly. Intercepts `subprocess.run` calls to Python and executes scripts safely in-process under a `sys.settrace` deadline guard (4s max) so no OS subprocesses are required in the browser.
- `launch_app.py`, `start.sh`, `Algo Studio.bat`, `Algo Studio.command`, `install-chromebook-app.sh`: Cross-platform offline desktop launchers binding to `127.0.0.1:8788` (with automatic port fallback and Chromium `--app` mode).
- `.github/workflows/deploy-pages.yml`: Two-job GitHub Actions pipeline (`build` -> `deploy`, `cancel-in-progress: false`) deploying `dist/` to GitHub Pages on every push to `main`.
- `test_server.py`: Hermetic unit and HTTP API test suite. Always swaps `server.PROGRESS_PATH` to a temporary directory so live user progress is never touched.

## 4. HTTP API Surface

All JSON responses set `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. In PWA and `AlgoStudio.html` mode, `BROWSER_RUNTIME_JS` inside `build_single_html.py` intercepts these exact routes via `window.fetch` and dispatches compute-heavy routes into Pyodide (`pyodide_shim.py`).

GET routes:
- `GET /api/health`: Returns `{"ok": true, "app": "algo-studio"}`.
- `GET /api/state`: Returns `progress` (`load_progress(auto_advance=False)`), `phases`, `tags`, `spacedRepetition`, `edgeCasePlaybook`, `edgeCaseResources`, and all 120 `problems`.
- `GET /api/curated`: Returns the 286-problem catalog, course groupings, and prerequisite DAG definitions.
- `GET /api/export-progress`: Downloads formatted `algo-studio-progress.json` (never includes API keys or Gist tokens).
- `GET /api/gemini-key/status`: Returns `{ configured, masked, source }` without exposing the raw key.
- `GET /api/gist-sync/status`: Returns private Gist sync configuration and last sync timestamp.

POST routes (4 MiB JSON object body cap):
- `POST /api/run`: Runs user code against problem tests or `customTestArgs`, captures Python Tutor `tracedCode` frames, saves draft and failed attempts only (never auto-marks solved).
- `POST /api/optimal-trace`: Runs real `sys.settrace` tracing on the reference optimal solution for a selected test case (`tcIdx`).
- `POST /api/approach-check`: Evaluates pre-code approach notes against problem invariants and expected complexity.
- `POST /api/stress-test`: Executes FDE boundary, reversed/adversarial, and scale throughput stress tests.
- `POST /api/complexity-bench`: Runs empirical multi-size timing benchmarks to fit and plot observed Big-O growth.
- `POST /api/grade-think-aloud`: Evaluates spoken/typed interview narration across 4 communication pillars.
- `POST /api/analyse`: Runs the 5-axis, 20-criterion AST rubric grader (`100/100` total) with per-criterion evidence, `howToImprove`, and `targetLine` jump links.
- `POST /api/chat`: Offline AST + Visual Storyboard tutor, or live Gemini 2.5 diagnosis when a personal API key is configured.
- `POST /api/gemini-key`: Saves (with `0o600` permissions) or clears a personal Gemini API key in local mode.
- `POST /api/gist-sync`: Performs `status`, `push`, `pull`, or `merge` against a private GitHub Gist.
- `POST /api/progress`: Thread-safe mutation endpoint for `activeCourse`, `courseProblemId`, `currentDay`, `draft`/`draftsBatch`, `note`, `layoutSizes`, `revealHiddenDay`, `appendChatTurn`/`clearChat`, `toggleBookmark`, `savePressureScore`, `saveInterviewRecord`, `saveOaRecord`, `whiteboardStrokes`, `saveFlashDrillStats`, `saveAcceptedSubmission`, `toggleSolvedCurated`, `markSolved`, and `unmarkSolved`.

## 5. Critical Invariants (Do Not Break)

State persistence and progress sync:
- `GET /api/state` must ALWAYS call `load_progress(auto_advance=False)`. Never auto-skip past solved problems on load; always restore the exact `progress["lastVisited"]` (`{ course, day, problemId, visitedAt }`) so users can freely revisit or redo solved questions.
- `POST /api/run` must save drafts and increment `failedAttemptsByDay` on failure, and must NEVER auto-mark a problem solved. Solved status changes only on explicit `Submit`, manual `Mark Solved`/`Remove Solved`, or Tab 3 spaced-repetition ratings.
- Clicking `Submit` stays on the current problem by default (`advanceToNext: false`); advancing is opt-in via `Submit & Next`.
- Draft auto-save (`scheduleDraftSave`) and unload/blur flush (`flushDraftSaveNow`) must only fire when `state.initialized && state.draftDirty`, and must never send `currentDay`.
- Bidirectional solved sync: solving or unsolving by `lcNum` keeps `solvedDays` and `solvedLcIds` synchronised across all 6 courses.
- Passed submissions (`progress["submissions"]`): accept ONLY verified passed-and-submitted code (`allPassed === true && passed === total`, enforced by `_sanitize_accepted_submission` in `server.py` and mirrored in `build_single_html.py`). Keys are canonical (`lc:<num>`, `day:<n>`, or `id:<pid>`) so submissions follow problems across courses. `Practise Again` resets the editor to starter code without deleting solved status or past submissions.
- Always mirror any `POST /api/progress` or `/api/*` contract change in BOTH `server.py` AND `BROWSER_RUNTIME_JS` inside `build_single_html.py` so GitHub Pages PWA, `AlgoStudio.html`, and local server mode stay at 100% feature parity.

Python runner, curriculum, and rubric invariants:
- In `curated_lists.py`, when injecting `math` helpers into user globals, always guard with `not hasattr(_builtins, _k)` so `math.pow` never shadows Python's 3-argument built-in `pow(base, exp, mod)`.
- Every coding problem in the 120-day plan must remain runnable with at least 5 verified hidden edge cases, 100% passing reference solutions, and `100/100` on the 20-criterion rubric (`analyse_user_code`).
- Keep the shared 200-step per-document Undo/Redo stack (`Ctrl+Z`/`Cmd+Z`, `Ctrl+Shift+Z`, `Ctrl+Y`) synchronised between the main `#code-editor` and Python Tutor's inline `#pt-inline-editor`.

UI and visualiser invariants:
- Tab 3 optimal solution `<pre id="solution-code-display">` must use `.solution-code-pre` (`display: block; white-space: pre;`), never `.example-item` (flex column breaks inline syntax-highlight `<span>` tokens onto separate lines).
- In the Python Tutor visualiser (`#live-visualiser-card`), never set CSS `width: 100%; height: 100%` on `.pt-arrows-svg`. Reset inline `svg.style.width` and `svg.style.height` to `0px` before reading `stage.scrollWidth` and `stage.scrollHeight`, then assign explicit pixel dimensions. Keep `.pt-stage-wrap` left column sized to `max-content` so cubic Bezier pointer arrows stay aligned during horizontal scrolling.
- Tab 1's pane ID is `workbench` (`#pane-workbench`); `Jump to Line N` buttons in the Guided Coaching improvement plan must call `switchTab('workbench')`.
- Any new UI code or styles must pass `prefers-reduced-motion`, avoid `transition: all`, and work cleanly in both Light Mode and Dark Mode.

Security invariants:
- `_exec_single_sql` in `curated_lists.py` must keep the 2.5s `set_progress_handler` timeout and `set_authorizer` blocking `ATTACH`, `PRAGMA`, `VACUUM`, and stacked `executescript`.
- `safe_subprocess_env()` must strip server secrets (`GEMINI_API_KEY`, tokens) before spawning user-code subprocesses.
- Keep `_MAX_REQUEST_BODY_BYTES` (4 MiB) and strict JSON object validation in `_read_json_body()`.
- Keep `0o600` file permissions on `data/progress.json`, `data/.gemini_api_key`, and `data/.github_gist_sync.json`, and use atomic temp-file + `os.replace()` writes under `_PROGRESS_LOCK`.
- Keep path-traversal verification (`target.is_relative_to(public_root)`) on static file serving in `do_GET()`.

## 6. Local Development, Build, and Verification Workflow

Run locally in server mode:
```bash
./start.sh
# or directly:
python3 server.py --host 127.0.0.1 --port 8788
```

After ANY edit to Python modules, curriculum data, or `public/*` assets, rebuild the standalone and PWA bundles and run the full verification checklist:
```bash
# 1. Rebuild single-file offline HTML and GitHub Pages PWA bundle
python3 build_single_html.py
python3 build_single_html.py --pwa-dir dist

# 2. Syntax-check frontend JavaScript (standalone files and generated bundles)
node --check public/studio_v2.js
node --check public/studio_v3.js
node --check dist/sw.js

# 3. Run the full hermetic backend and API test suite
python3 test_server.py -v
```

Testing tip:
- When writing loopback HTTP tests against `127.0.0.1`, use `http.client.HTTPConnection` instead of `urllib.request.urlopen` so environment proxy variables do not intercept localhost traffic.
- Never overwrite `data/progress.json` during tests; redirect `server.PROGRESS_PATH` (or `ALGO_STUDIO_DATA_DIR`) to a temporary directory.

Deploying updates:
- Commit changes (including rebuilt `AlgoStudio.html`, leaving git-ignored `dist/` and `data/` untracked) and push to `main`.
- GitHub Actions (`.github/workflows/deploy-pages.yml`) automatically runs `python3 build_single_html.py --pwa-dir dist` and publishes the updated offline PWA to `https://elim316.github.io/algo-studio/`.
- Existing PWA installs automatically detect the new Service Worker build hash on next online load and surface a 1-click `Update Now` banner without forcing users to re-download the Pyodide WebAssembly cache.
