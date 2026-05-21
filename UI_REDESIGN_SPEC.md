# UI Redesign Spec — AI Meeting Assistant v2
# Sprint 1 — UI/UX Only · Execution guide for Claude Code

> **Read this together with:** `CLAUDE.md`, `BLUEPRINT.md`, `AGENT_CHECKLIST.md`
> **Do NOT touch in this sprint:** any ML/LLM/algorithm code in `native/`, `packages/core-ts/src/pipeline/`, or `apps/desktop/src-tauri/src/ffi/`
> **Scope:** Only UI files under `apps/desktop/src/` and TypeScript styling

---

## 1. Design Philosophy (Non-Negotiable)

The redesign exists for one reason: **make AMA usable for non-technical users**.

```
RULE-UI-01  ZERO CONFIGURATION
            App opens → user can record immediately.
            No model picker, no quantization choice, no GPU layer slider
            on the main screen.

RULE-UI-02  PROGRESSIVE DISCLOSURE
            Advanced controls (model size, context window, threads, etc.)
            live ONLY in a separate "Advanced Settings" screen.
            That screen is accessed via a single "Advanced →" link in
            Preferences, never from the main nav.

RULE-UI-03  VECTOR-FIRST
            No raster images. No .png, .jpg, .webp, .gif, .ico
            (except favicon if mandatory for platform).
            All icons: Tabler Icons (web font, already in CLAUDE.md)
            All graphics: SVG or CSS-only
            All animations: CSS transitions/keyframes or SVG stroke math

RULE-UI-04  TWO-WEIGHT TYPOGRAPHY
            Only font-weight 400 (regular) and 500 (medium).
            Never 600, 700, 800, 900. Heavy text fights the minimal aesthetic.

RULE-UI-05  STATUS BAR HONESTY
            The text "local · 100% on-device" appears in the status bar
            on every screen. Always. This is a trust signal, not decoration.
```

---

## 2. Design Tokens — Implementation

### 2.1 Create `apps/desktop/src/styles/tokens.css`

```css
:root {
  /* Surfaces */
  --bg-base:       #0e0f14;
  --bg-surface:    #16171e;
  --bg-surface-2:  #1e2029;
  --bg-surface-3:  #252733;

  /* Borders */
  --border:        rgba(255,255,255,0.07);
  --border-strong: rgba(255,255,255,0.13);

  /* Text */
  --text-primary:  #e8eaf0;
  --text-secondary:#7a7f94;
  --text-hint:     #4a4f62;

  /* Accents (semantic — do not use for decoration) */
  --accent:        #6c63ff;
  --accent-dim:    rgba(108,99,255,0.18);
  --teal:          #1dc99e;
  --teal-dim:      rgba(29,201,158,0.12);
  --amber:         #f5a623;
  --red:           #ff5f5f;
  --green:         #4cd87a;
  --green-dim:     rgba(76,216,122,0.10);

  /* Geometry */
  --radius-xs: 5px;
  --radius-sm: 8px;
  --radius-md: 12px;

  /* Type */
  --font:     -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-mono:'SF Mono', 'Fira Code', monospace;
}

:root[data-theme="light"] {
  --bg-base:       #f4f5f9;
  --bg-surface:    #ffffff;
  --bg-surface-2:  #eef0f6;
  --bg-surface-3:  #e4e6ef;
  --border:        rgba(0,0,0,0.07);
  --border-strong: rgba(0,0,0,0.13);
  --text-primary:  #1a1b26;
  --text-secondary:#6b7080;
  --text-hint:     #9ea3b4;
  --accent:        #5248e0;
  --accent-dim:    rgba(82,72,224,0.10);
  --teal:          #0f9e75;
  --teal-dim:      rgba(15,158,117,0.10);
  --amber:         #c47d0a;
  --red:           #e03c3c;
  --green:         #2a9e4f;
  --green-dim:     rgba(42,158,79,0.10);
}

body {
  background: var(--bg-base);
  color: var(--text-primary);
  font-family: var(--font);
  transition: background 0.3s, color 0.3s;
}
```

### 2.2 Theme persistence

Store in `apps/desktop/src/store/themeStore.ts` (Zustand):

```typescript
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ThemeState {
  theme: 'dark' | 'light';
  toggle: () => void;
  apply:  () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      toggle: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        set({ theme: next });
        document.documentElement.setAttribute('data-theme', next);
      },
      apply: () => {
        document.documentElement.setAttribute('data-theme', get().theme);
      },
    }),
    { name: 'ama-theme' }
  )
);
```

Call `useThemeStore.getState().apply()` once in `main.tsx` before render.

---

## 3. Layout Structure

```
apps/desktop/src/
├── App.tsx                       (shell + routing)
├── styles/
│   ├── tokens.css                (design tokens — section 2.1)
│   └── global.css                (reset, scrollbar, focus rings)
├── components/
│   ├── shell/
│   │   ├── Titlebar.tsx          (window dots + theme toggle)
│   │   ├── Sidebar.tsx           (vertical nav, 56px wide)
│   │   └── StatusBar.tsx         ("local · 100% on-device" + state)
│   ├── recording/
│   │   ├── RecordingScreen.tsx
│   │   ├── MicRing.tsx           (SVG ring + button)
│   │   ├── Waveform.tsx          (CSS bars, JS-driven heights)
│   │   ├── StatsRow.tsx          (duration · chunks · speech ratio)
│   │   └── ChunkStrip.tsx        (chunk progress pills)
│   ├── transcript/
│   │   ├── TranscriptScreen.tsx
│   │   ├── SegmentBubble.tsx     (editable, low-conf underline)
│   │   ├── SpeakerAvatar.tsx     (CSS initials circle)
│   │   └── ActionTag.tsx
│   ├── summary/
│   │   ├── SummaryScreen.tsx
│   │   ├── KeywordChips.tsx
│   │   ├── ClusterCard.tsx
│   │   └── FinalMinutesBox.tsx
│   ├── settings/
│   │   ├── SettingsScreen.tsx    (main — user-facing only)
│   │   ├── AdvancedScreen.tsx    (hidden, accessed via link)
│   │   ├── SettingRow.tsx
│   │   ├── Toggle.tsx
│   │   └── BadgeValue.tsx
│   └── shared/
│       ├── Icon.tsx              (wraps Tabler icon font)
│       └── ThemeToggle.tsx
└── hooks/
    ├── usePipelineState.ts
    └── useKeyboardShortcuts.ts   (Cmd/Ctrl+Z for transcript undo)
```

---

## 4. Screen Specifications

### 4.1 Shell (always present)

**Titlebar** — 40px height
```
Left:   Three window dots (red/yellow/green) — 11px circles, gap 6px
Center: "AI Meeting Assistant" — 12px medium, color text-secondary, letter-spacing 0.04em
Right:  Theme toggle pill — icon + label "Light" or "Dark"
        background: bg-surface-2
        border: 0.5px solid border
        border-radius: 20px
        padding: 3px 10px
```

**Sidebar** — 56px width, full height between titlebar and status bar
```
Layout: flex-column, padding 16px 0, gap 4px
Items (in order):
  1. Recording      (ti-microphone)
  2. Transcript     (ti-file-text)
  3. Summary        (ti-sparkles)
     [spacer — flex: 1]
  4. Settings       (ti-settings)

Each item: 36px × 36px, border-radius 8px
  Default:    background transparent, color text-secondary
  Hover:      background bg-surface-2, color text-primary
  Active:     background accent-dim, color accent
```

**Status bar** — 30px height
```
Left:  status dot (6px circle) + state text (11px, text-secondary)
       States:
         idle       → gray dot
         recording  → red dot, blinking animation (1.4s ease)
         processing → amber dot
         summarizing → accent dot
Right: "local · 100% on-device" badge
       background: bg-surface-2
       border: 0.5px solid border
       padding: 2px 8px
       font-size: 10px
       color: text-secondary
```

### 4.2 Recording Screen

Center stage element is a 120px SVG ring with a 72px circular mic button inside.

```tsx
// MicRing.tsx
<div style={{ position: 'relative', width: 120, height: 120 }}>
  <svg width="120" height="120" viewBox="0 0 120 120"
       style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
    <circle cx="60" cy="60" r="54"
            fill="none" stroke="var(--border-strong)" strokeWidth="2"/>
    <circle cx="60" cy="60" r="54"
            fill="none" stroke="var(--accent)" strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="339"
            strokeDashoffset={isRecording ? animatedOffset : 339}
            style={{ transition: 'stroke-dashoffset 0.4s ease' }}/>
  </svg>

  <button onClick={toggleRecord}
          style={{
            position: 'absolute', inset: 24,
            width: 72, height: 72, borderRadius: '50%',
            background: isRecording ? 'var(--red)' : 'var(--accent)',
            border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontSize: 26,
            animation: isRecording ? 'micPulse 2s ease-in-out infinite' : 'none',
          }}>
    <i className={`ti ${isRecording ? 'ti-player-stop' : 'ti-microphone'}`}/>
  </button>
</div>
```

**Stats row** below the ring — 3 items with vertical dividers
```
Duration:      00:00      (22px, font-variant-numeric: tabular-nums, letter-spacing: -0.02em)
Chunks:        0          (22px)
Speech ratio:  —  or 64%  (22px)

Each label below: 11px, text-secondary
Dividers: 0.5px × 32px, color border-strong
Gap between items: 32px
```

**Waveform** below stats — 48px tall, full width
```
40 vertical bars, gap 3px
Each bar: flex 1, background accent, border-radius 2px
Base opacity: 0.25
When recording: JS updates height every 120ms (4px to 40px), opacity 0.9 if height > 20px
```

**Chunk strip** at bottom — separator line, 10px padding
```
Label "Chunks" (11px, text-secondary)
Then horizontal scrollable row of pills:
  Done    → background teal-dim, color teal, border 0.5px rgba(teal, 0.25)
  Active  → background accent-dim, color accent, border 0.5px rgba(accent, 0.3)
  Pending → background bg-surface-2, color text-secondary, border 0.5px border
Pill: font-size 10px, padding 2px 8px, border-radius 20px
```

### 4.3 Transcript Screen

Scrollable list of segment bubbles.

```tsx
// SegmentBubble.tsx
interface Segment {
  id: string;
  speakerInitials: string;     // "SC" for Somchai
  speakerColor: 'a' | 'b' | 'c'; // assigns avatar palette
  speakerName: string;
  timestamp: string;            // "0:18"
  text: string;
  confidence: number;           // 0-1
  isActionItem: boolean;
  source: 'stt' | 'user_edited';
}

<div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
  <SpeakerAvatar initials={s.speakerInitials} variant={s.speakerColor}/>

  <div style={{ flex: 1 }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
      <span style={{ fontSize: 11, fontWeight: 500 }}>{s.speakerName}</span>
      <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{s.timestamp}</span>
      {s.confidence < 0.7 && (
        <span style={{
          fontSize: 9, padding: '1px 5px', borderRadius: 3,
          background: 'rgba(245,166,35,0.12)', color: 'var(--amber)',
          border: '0.5px solid rgba(245,166,35,0.25)',
        }}>low confidence</span>
      )}
    </div>

    <div contentEditable
         className={s.confidence < 0.7 ? 'seg-text low-conf' : 'seg-text'}
         onBlur={(e) => handleEdit(s.id, e.currentTarget.textContent)}>
      {s.text}
    </div>

    {s.isActionItem && <ActionTag />}
  </div>
</div>
```

**SpeakerAvatar** — pure CSS, no image
```css
.avatar {
  width: 28px; height: 28px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 10px; font-weight: 500;
  flex-shrink: 0;
}
.avatar-a { background: var(--accent-dim);                color: var(--accent); }
.avatar-b { background: var(--teal-dim);                  color: var(--teal); }
.avatar-c { background: rgba(245,166,35,0.12);            color: var(--amber); }
.avatar-d { background: rgba(255,95,95,0.12);             color: var(--red); }
.avatar-e { background: rgba(76,216,122,0.10);            color: var(--green); }
```

**Segment text bubble**
```css
.seg-text {
  font-size: 13px; line-height: 1.65;
  background: var(--bg-surface-2);
  border: 0.5px solid var(--border);
  border-radius: 5px;
  padding: 8px 11px;
  cursor: text;
  transition: border-color 0.15s;
  outline: none;
}
.seg-text:hover { border-color: var(--border-strong); }
.seg-text:focus { border-color: var(--accent); }
.seg-text.low-conf .ul-word {
  text-decoration: underline;
  text-decoration-color: var(--amber);
  text-underline-offset: 3px;
}
```

**Critical behavior** (write tests for this):
```
- When user edits → mark source='user_edited'
- When STT delivers new transcription for same segment_id → check source first
- If source === 'user_edited' → DO NOT overwrite text
- Cmd/Ctrl+Z → revert to original STT text, set source back to 'stt'
```

**ActionTag** — appears below segment if isActionItem
```css
.action-tag {
  display: inline-block; margin-top: 5px;
  font-size: 10px; padding: 1px 7px; border-radius: 3px;
  background: var(--green-dim); color: var(--green);
  border: 0.5px solid rgba(76,216,122,0.2);
}
```

### 4.4 Summary Screen

Three sections stacked vertically: Keywords, Topic clusters, Final minutes.

**KeywordChips** — flex-wrap row of pills
```css
.kw-chip {
  font-size: 11px; padding: 3px 9px; border-radius: 20px;
  background: var(--accent-dim); color: var(--accent);
  border: 0.5px solid rgba(108,99,255,0.25);
}
```

**ClusterCard** — one per topic
```css
.cluster-card {
  background: var(--bg-surface);
  border: 0.5px solid var(--border);
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 6px;
}
.cluster-label {
  font-size: 10px; font-weight: 500; letter-spacing: 0.06em;
  color: var(--text-secondary);
  text-transform: uppercase; margin-bottom: 7px;
}
.cluster-text { font-size: 13px; line-height: 1.6; }
```

**FinalMinutesBox** — accent-tinted highlight box
```css
.final-box {
  background: var(--accent-dim);
  border: 0.5px solid rgba(108,99,255,0.3);
  border-radius: 8px;
  padding: 14px 16px;
}
.final-label {
  font-size: 10px; font-weight: 500; letter-spacing: 0.06em;
  color: var(--accent); margin-bottom: 7px;
}
.final-text { font-size: 13px; line-height: 1.65; }
```

### 4.5 Settings Screen (User-Facing Only)

Section labels followed by stacked rows. Each row has name + description + control.

```tsx
// Sections in order:
// 1. Language        (primary language, preserve English terms)
// 2. Processing      (chunk interval, noise suppression, auto-summarise)
// 3. Storage         (save raw audio)
// 4. Models          (badges only, with "Advanced →" link)
```

**SettingRow**
```css
.setting-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 11px 14px;
  background: var(--bg-surface);
  border: 0.5px solid var(--border);
  border-radius: 8px;
  margin-bottom: 5px;
}
.setting-name { font-size: 13px; color: var(--text-primary); }
.setting-desc { font-size: 11px; color: var(--text-secondary); margin-top: 2px; }
```

**Toggle switch**
```css
.toggle {
  width: 34px; height: 20px; border-radius: 10px;
  background: var(--border-strong); position: relative;
  cursor: pointer; transition: background 0.2s;
  border: none;
}
.toggle.on { background: var(--accent); }
.toggle::after {
  content: ''; position: absolute;
  width: 14px; height: 14px; border-radius: 50%;
  background: #fff; top: 3px; left: 3px;
  transition: transform 0.2s;
}
.toggle.on::after { transform: translateX(14px); }
```

**BadgeValue** — read-only display (e.g., "Whisper base", "30 s")
```css
.badge-count {
  font-size: 11px; padding: 2px 8px; border-radius: 20px;
  background: var(--bg-surface-2); color: var(--text-secondary);
  border: 0.5px solid var(--border);
}
```

**Models section special layout**
```tsx
<div className="section-header">
  <span className="section-label">Models</span>
  <a className="adv-link" onClick={() => navigate('/advanced')}>
    Advanced <i className="ti ti-arrow-right" />
  </a>
</div>
<SettingRow
  name="Speech-to-text"
  description="Auto-selected for your device"
  control={<BadgeValue>Whisper base</BadgeValue>}
/>
<SettingRow
  name="Language model"
  description="Auto-selected for your device"
  control={<BadgeValue>Qwen 1.5B</BadgeValue>}
/>
```

### 4.6 Advanced Settings Screen (Hidden)

Accessed only via the "Advanced →" link in Settings. Not in sidebar nav.

```
Layout:
  Top: Back button "← Back to Preferences" + warning banner
  Body: Stacked sections

Warning banner:
  background: rgba(245,166,35,0.08)
  border: 0.5px solid rgba(245,166,35,0.2)
  border-radius: 8px
  padding: 10px 12px
  font-size: 12px, color: var(--amber)
  icon: ti-alert-triangle (16px, inline)
  text: "These settings affect performance and stability.
         Default values are auto-selected for your device."

Sections:
  1. Speech-to-text model     (radio: tiny / base [recommended] / small)
  2. Language model           (radio: 0.5B / 1.5B [recommended] / Phi-3)
  3. Hardware acceleration    (select: Auto / Metal / Vulkan / CPU)
  4. Context window           (select: 1024 / 2048 / 4096 / 8192)
  5. Threads                  (select: Auto / 1 / 2 / 4 / 8)

Footer:
  [Reset to recommended] button — secondary style
  No "Save" button — changes apply on selection
```

Radio option layout (one per model choice):
```css
.radio-option {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px;
  background: var(--bg-surface);
  border: 0.5px solid var(--border);
  border-radius: 8px;
  margin-bottom: 4px;
  cursor: pointer;
}
.radio-option.selected {
  border-color: var(--accent);
  background: var(--accent-dim);
}
.radio-dot {
  width: 14px; height: 14px; border-radius: 50%;
  border: 1.5px solid var(--border-strong);
}
.radio-option.selected .radio-dot {
  border-color: var(--accent);
  border-width: 4px;
}
.radio-label  { font-size: 13px; }
.radio-detail { font-size: 11px; color: var(--text-secondary); margin-top: 2px; }
.radio-tag    { margin-left: auto; }    /* "recommended" badge */
```

---

## 5. Animation Reference

All animations are CSS or SVG math — no JS animation libraries.

```css
/* Mic button pulse during recording */
@keyframes micPulse {
  0%,100% { box-shadow: 0 0 0 0    rgba(255,95,95,0); }
  50%      { box-shadow: 0 0 0 14px rgba(255,95,95,0.12); }
}

/* Status dot blink for recording state */
@keyframes blink {
  0%,100% { opacity: 1; }
  50%      { opacity: 0.3; }
}

/* SVG ring sweep — via stroke-dashoffset, JS updates value */
.ring-fill {
  transition: stroke-dashoffset 0.4s ease;
}

/* Theme transition — applied to body */
body {
  transition: background 0.3s, color 0.3s;
}

/* No transitions on:
   - layout properties (width, height, padding)
   - flex/grid changes
   These cause jank during streaming.
*/
```

---

## 6. Accessibility Requirements

```
- Every icon-only button has aria-label
- Color is never the sole carrier of meaning
  (low-confidence uses underline AND badge, not just yellow)
- Focus rings on all interactive elements:
    outline: 2px solid var(--accent);
    outline-offset: 2px;
- Theme toggle: Cmd/Ctrl+Shift+L keyboard shortcut
- Screen reader: aria-live="polite" on status bar text
- Min font size: 11px (use 10px only for badges with high contrast)
- Min touch target: 36×36px (sidebar buttons, toggles)
```

---

## 7. Implementation Checklist (Sprint 1)

Mark `[x]` in `AGENT_CHECKLIST.md` as each item completes.

```
P-UI-01  Design tokens
  [ ] Create apps/desktop/src/styles/tokens.css (section 2.1)
  [ ] Create apps/desktop/src/styles/global.css (reset + scrollbars)
  [ ] Import both in main.tsx
  [ ] Create themeStore.ts with persist middleware (section 2.2)
  [ ] Call themeStore.apply() before React render

P-UI-02  Shell components
  [ ] Titlebar.tsx — dots + title + theme toggle
  [ ] Sidebar.tsx — 4 nav items + spacer
  [ ] StatusBar.tsx — state dot + text + "local · 100% on-device" badge
  [ ] App.tsx — wire up shell + router

P-UI-03  Recording screen
  [ ] MicRing.tsx — SVG ring with stroke-dashoffset
  [ ] Waveform.tsx — 40 CSS bars with JS-driven heights
  [ ] StatsRow.tsx — duration/chunks/speech-ratio
  [ ] ChunkStrip.tsx — done/active/pending pills
  [ ] RecordingScreen.tsx — assemble all above

P-UI-04  Transcript screen
  [ ] SpeakerAvatar.tsx — CSS initials circle (5 color variants)
  [ ] SegmentBubble.tsx — editable, low-conf detection
  [ ] ActionTag.tsx — green badge
  [ ] TranscriptScreen.tsx — scroll list + edit handler
  [ ] CRITICAL: write test — user-edited segments survive STT update

P-UI-05  Summary screen
  [ ] KeywordChips.tsx — flex-wrap pills
  [ ] ClusterCard.tsx — topic label + body
  [ ] FinalMinutesBox.tsx — accent-tinted highlight box
  [ ] SummaryScreen.tsx — assemble in order

P-UI-06  Settings (user-facing)
  [ ] SettingRow.tsx — name + desc + control slot
  [ ] Toggle.tsx — animated switch
  [ ] BadgeValue.tsx — read-only display
  [ ] SettingsScreen.tsx — 4 sections (Language/Processing/Storage/Models)
  [ ] "Advanced →" link wired to /advanced route

P-UI-07  Advanced settings (hidden screen)
  [ ] Warning banner component
  [ ] Radio option component (selected state with accent border)
  [ ] AdvancedScreen.tsx — 5 sections with radio/select
  [ ] "Reset to recommended" button
  [ ] No save button — apply on change

P-UI-08  Polish
  [ ] Cmd/Ctrl+Z keyboard shortcut for transcript undo
  [ ] Cmd/Ctrl+Shift+L keyboard shortcut for theme toggle
  [ ] Theme persists across app restart (verify by reload)
  [ ] All animations work in both themes
  [ ] Run pnpm --filter desktop tsc --noEmit → zero errors
```

---

## 8. Acceptance Criteria

Sprint 1 is complete when ALL of the following are true:

```
[ ] All P-UI-01 through P-UI-08 items checked off in AGENT_CHECKLIST.md
[ ] pnpm --filter desktop build → succeeds with zero errors
[ ] pnpm --filter desktop tsc --noEmit → zero errors
[ ] App launches: cargo tauri dev → no console errors
[ ] Theme toggle works: dark ↔ light, persists across restart
[ ] Sidebar nav switches all 4 main screens correctly
[ ] Recording button toggles state (mock data OK at this stage)
[ ] Transcript: user edit on a segment is NOT overwritten by subsequent STT data
   (verify with unit test: mark segment source='user_edited', call updateFromSTT,
    assert text unchanged)
[ ] Status bar shows "local · 100% on-device" on every screen
[ ] Sidebar does NOT contain "Advanced" — only accessible via Settings link
[ ] No raster images in apps/desktop/src/ (grep for .png .jpg .webp .gif → empty)
[ ] No font-weight 600/700/800/900 used anywhere (grep verification)
```

---

## 9. What NOT to Touch in Sprint 1

These are explicitly out of scope and will be handled in later sprints:

```
✗ native/vad/        — VAD algorithm (Sprint 2)
✗ native/rnnoise/    — Noise suppression
✗ native/whisper/    — STT model
✗ native/llama/      — LLM
✗ apps/desktop/src-tauri/src/ffi/  — Rust FFI bindings
✗ apps/desktop/src-tauri/src/pipeline.rs  — Pipeline orchestration
✗ packages/core-ts/src/pipeline/   — YAKE, K-Means, summarizer logic
✗ tools/benchmark.py  — Performance benchmarks
✗ AGENT_CHECKLIST.md P1, P2, P3, P4 items (those are non-UI phases)
```

Touching any of these in Sprint 1 is a scope violation. Report it instead of attempting.

---

*UI_REDESIGN_SPEC.md v1.0 — Sprint 1 only*
*Reference mockup: see chat artifact for visual reference*
*Next sprint: ML/LLM/NLP optimizations (see UI_OPTIMIZATION_SPEC.md Parts 2-4)*

