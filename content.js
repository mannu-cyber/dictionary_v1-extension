/**
 * content.js — Shabdh Word Intelligence
 *
 * Responsibilities:
 *   1. Detect text selection via mouseup
 *   2. Show floating "Shabdh" trigger button near cursor
 *   3. On click → message background.js → render Shadow DOM panel
 *   4. Display: Definition+POS, Synonyms, Antonyms, Hindi meaning
 *   5. Works on standard pages AND in-browser PDFs (all_frames: true)
 */

(() => {
  'use strict';

  /* ── Guard against double-injection in same frame ───────────────── */
  if (window.__shabdhLoaded) return;
  window.__shabdhLoaded = true;

  /* ── Constants ──────────────────────────────────────────────────── */
  const HOST_TAG       = 'shabdh-root';
  const MAX_SEL_LEN    = 80;   // ignore multi-sentence drags
  const TRIGGER_DX     = 12;   // px offset from cursor X
  const TRIGGER_DY     = 24;   // px offset from cursor Y

  /* ── Module state ───────────────────────────────────────────────── */
  let triggerEl  = null;
  let hostEl     = null;
  let shadow     = null;
  let pendingWord = '';
  let cursorX = 0, cursorY = 0;

  /* ════════════════════════════════════════════════════════════════
     SHADOW DOM CSS  —  Deep Navy + Saffron / Hindi-scholar palette
     ════════════════════════════════════════════════════════════════ */
  const SHADOW_CSS = `
    @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=DM+Sans:wght@300;400;500;600&family=Noto+Sans+Devanagari:wght@400;600&display=swap');

    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    /* ── Design tokens ──────────────────────────────────────────── */
    :host {
      --navy:        #0D1B2A;
      --navy-mid:    #162032;
      --navy-light:  #1E2D40;
      --navy-border: #243347;
      --saffron:     #F4A127;
      --saffron-dim: #C47D10;
      --gold:        #E8C87A;
      --cream:       #F8F3E8;
      --cream-dim:   #EDE4CC;
      --white:       #FFFFFF;
      --text-main:   #EEE8DA;
      --text-dim:    #8FA3B8;
      --text-faint:  #556878;
      --green:       #4CAF84;
      --green-bg:    rgba(76,175,132,0.12);
      --green-bdr:   rgba(76,175,132,0.30);
      --red:         #F07070;
      --red-bg:      rgba(240,112,112,0.10);
      --red-bdr:     rgba(240,112,112,0.28);
      --radius-lg:   16px;
      --radius-md:   10px;
      --radius-sm:   6px;
    }

    /* ── Backdrop / Overlay ─────────────────────────────────────── */
    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(5, 12, 20, 0.50);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      animation: fadeIn 0.2s ease;
    }
    @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }

    /* ── Panel card ─────────────────────────────────────────────── */
    .panel {
      position: relative;
      width: min(540px, calc(100vw - 28px));
      max-height: min(640px, calc(100vh - 48px));
      background: var(--navy);
      border: 1px solid var(--navy-border);
      border-radius: var(--radius-lg);
      box-shadow:
        0 0 0 1px rgba(244,161,39,0.10),
        0 32px 80px rgba(0,0,0,0.70),
        0 8px 24px rgba(0,0,0,0.40);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: slideUp 0.26s cubic-bezier(0.22,1.4,0.36,1);
      font-family: 'DM Sans', system-ui, sans-serif;
    }
    @keyframes slideUp {
      from { opacity: 0; transform: translateY(20px) scale(0.96) }
      to   { opacity: 1; transform: translateY(0px)  scale(1)    }
    }

    /* Saffron accent line */
    .panel-accent {
      height: 3px;
      background: linear-gradient(90deg,
        transparent 0%, var(--saffron-dim) 20%,
        var(--saffron) 50%, var(--saffron-dim) 80%,
        transparent 100%);
      flex-shrink: 0;
    }

    /* ── Header ─────────────────────────────────────────────────── */
    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      padding: 18px 20px 14px;
      border-bottom: 1px solid var(--navy-border);
      flex-shrink: 0;
      gap: 12px;
    }

    .word-col { flex: 1; min-width: 0; }

    .word-text {
      font-family: 'DM Serif Display', Georgia, serif;
      font-size: 28px;
      line-height: 1.1;
      color: var(--cream);
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .phonetic {
      font-size: 12.5px;
      color: var(--saffron);
      margin-top: 3px;
      letter-spacing: 0.03em;
      font-style: italic;
      font-weight: 300;
    }

    .header-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
      flex-shrink: 0;
    }

    .close-btn {
      all: unset;
      cursor: pointer;
      width: 30px;
      height: 30px;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-faint);
      transition: background 0.15s, color 0.15s;
    }
    .close-btn:hover { background: var(--navy-light); color: var(--text-main); }

    .brand-badge {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--saffron-dim);
      padding: 2px 8px;
      border: 1px solid rgba(244,161,39,0.20);
      border-radius: 20px;
    }

    /* ── Scrollable body ─────────────────────────────────────────── */
    .body {
      flex: 1;
      overflow-y: auto;
      padding: 16px 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 18px;
      scrollbar-width: thin;
      scrollbar-color: var(--navy-border) transparent;
    }
    .body::-webkit-scrollbar       { width: 4px; }
    .body::-webkit-scrollbar-track { background: transparent; }
    .body::-webkit-scrollbar-thumb { background: var(--navy-border); border-radius: 4px; }

    /* ── Section wrapper ─────────────────────────────────────────── */
    .section { display: flex; flex-direction: column; gap: 8px; }

    .section-label {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .section-label::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--navy-border);
    }

    /* ── Part of speech tag ──────────────────────────────────────── */
    .pos-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 10px;
      border-radius: 20px;
      background: rgba(244,161,39,0.10);
      border: 1px solid rgba(244,161,39,0.22);
      font-size: 11px;
      font-style: italic;
      font-weight: 400;
      color: var(--gold);
      letter-spacing: 0.02em;
    }

    /* ── Definition list ─────────────────────────────────────────── */
    .meaning-block { display: flex; flex-direction: column; gap: 6px; }
    .meaning-block + .meaning-block {
      margin-top: 2px;
      padding-top: 12px;
      border-top: 1px dashed var(--navy-border);
    }

    .def-item {
      display: flex;
      gap: 9px;
      align-items: flex-start;
    }
    .def-num {
      min-width: 18px;
      font-size: 12px;
      font-weight: 600;
      color: var(--saffron-dim);
      padding-top: 2px;
      font-family: 'DM Serif Display', Georgia, serif;
    }
    .def-content { display: flex; flex-direction: column; gap: 3px; }
    .def-text {
      font-size: 14px;
      line-height: 1.72;
      color: var(--text-main);
      font-weight: 400;
    }
    .def-example {
      font-size: 12.5px;
      font-style: italic;
      color: var(--text-faint);
      line-height: 1.6;
    }
    .def-example::before { content: '"'; color: var(--text-dim); }
    .def-example::after  { content: '"'; color: var(--text-dim); }

    /* ── Chip rows (synonyms / antonyms) ─────────────────────────── */
    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .chip {
      font-size: 12.5px;
      padding: 4px 12px;
      border-radius: 20px;
      font-family: 'DM Sans', sans-serif;
      font-weight: 500;
      cursor: default;
      transition: transform 0.12s ease, filter 0.12s ease;
      letter-spacing: 0.01em;
    }
    .chip:hover { transform: translateY(-1px); filter: brightness(1.12); }

    .chip-syn {
      background: var(--green-bg);
      border: 1px solid var(--green-bdr);
      color: var(--green);
    }
    .chip-ant {
      background: var(--red-bg);
      border: 1px solid var(--red-bdr);
      color: var(--red);
    }

    /* ── Hindi block ─────────────────────────────────────────────── */
    .hindi-card {
      background: var(--navy-light);
      border: 1px solid var(--navy-border);
      border-left: 3px solid var(--saffron);
      border-radius: var(--radius-md);
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .hindi-primary {
      font-family: 'Noto Sans Devanagari', 'Mangal', sans-serif;
      font-size: 24px;
      font-weight: 600;
      color: var(--gold);
      letter-spacing: 0.02em;
      line-height: 1.5;
    }
    .hindi-alternates {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 2px;
    }
    .hindi-alt {
      font-family: 'Noto Sans Devanagari', 'Mangal', sans-serif;
      font-size: 14px;
      color: var(--text-dim);
      padding: 2px 10px;
      border: 1px solid var(--navy-border);
      border-radius: 20px;
      background: var(--navy-mid);
    }

    /* ── Loading state ───────────────────────────────────────────── */
    .loading {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 48px 0;
      color: var(--text-faint);
      font-size: 13px;
      letter-spacing: 0.03em;
    }
    .loader {
      width: 36px;
      height: 36px;
      border: 2.5px solid var(--navy-border);
      border-top-color: var(--saffron);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg) } }
    .loader-dot {
      width: 6px;
      height: 6px;
      background: var(--saffron);
      border-radius: 50%;
      position: absolute;
      top: -1px;
      left: 50%;
      transform: translateX(-50%);
    }

    /* ── Error states ────────────────────────────────────────────── */
    .error-card {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding: 12px 14px;
      background: var(--red-bg);
      border: 1px solid var(--red-bdr);
      border-radius: var(--radius-md);
      color: var(--red);
      font-size: 13px;
      line-height: 1.6;
      animation: fadeIn 0.2s ease;
    }
    .error-card svg { flex-shrink: 0; margin-top: 1px; }

    .inline-unavail {
      font-size: 12px;
      font-style: italic;
      color: var(--text-faint);
    }

    /* ── Footer ──────────────────────────────────────────────────── */
    .footer {
      padding: 10px 20px;
      border-top: 1px solid var(--navy-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
      background: var(--navy-mid);
    }
    .footer-hint {
      font-size: 11px;
      color: var(--text-faint);
      letter-spacing: 0.03em;
    }
    .copy-btn {
      all: unset;
      cursor: pointer;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--saffron-dim);
      padding: 4px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid rgba(244,161,39,0.20);
      transition: background 0.15s, color 0.15s, border-color 0.15s;
    }
    .copy-btn:hover { background: rgba(244,161,39,0.08); color: var(--saffron); border-color: rgba(244,161,39,0.35); }
    .copy-btn.copied { color: var(--green); border-color: var(--green-bdr); }
  `;

  /* ════════════════════════════════════════════════════════════════
     TRIGGER BUTTON  (floats near selection)
     ════════════════════════════════════════════════════════════════ */
  function createTrigger() {
    const btn = document.createElement('button');
    btn.setAttribute('aria-label', 'Look up with Shabdh');
    Object.assign(btn.style, {
      all:           'initial',
      position:      'fixed',
      zIndex:        '2147483646',
      display:       'none',
      alignItems:    'center',
      gap:           '6px',
      padding:       '6px 13px 6px 10px',
      background:    '#0D1B2A',
      color:         '#EEE8DA',
      border:        '1.5px solid #F4A127',
      borderRadius:  '22px',
      fontFamily:    "'DM Sans', system-ui, sans-serif",
      fontSize:      '12.5px',
      fontWeight:    '600',
      letterSpacing: '0.04em',
      cursor:        'pointer',
      boxShadow:     '0 4px 20px rgba(0,0,0,0.55), 0 0 0 1px rgba(244,161,39,0.15)',
      transition:    'transform 0.12s ease, box-shadow 0.12s ease',
      pointerEvents: 'auto',
      userSelect:    'none',
    });

    btn.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none"
           xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" stroke="#F4A127" stroke-width="1.4"/>
        <path d="M5.5 6C5.5 4.619 6.619 3.5 8 3.5s2.5 1.119 2.5 2.5c0 1.5-2.5 2.5-2.5 2.5"
              stroke="#F4A127" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="8" cy="11.5" r="0.8" fill="#F4A127"/>
      </svg>
      Shabdh
    `;

    btn.addEventListener('mouseenter', () => {
      btn.style.transform  = 'scale(1.06)';
      btn.style.boxShadow  = '0 6px 24px rgba(0,0,0,0.65), 0 0 0 1px rgba(244,161,39,0.30)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.transform  = 'scale(1)';
      btn.style.boxShadow  = '0 4px 20px rgba(0,0,0,0.55), 0 0 0 1px rgba(244,161,39,0.15)';
    });
    btn.addEventListener('mousedown', handleTriggerClick);
    return btn;
  }

  function showTrigger(x, y) {
    if (!triggerEl) {
      triggerEl = createTrigger();
      document.body.appendChild(triggerEl);
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const px = Math.min(x + TRIGGER_DX, vw - 120);
    const py = Math.min(y + TRIGGER_DY, vh - 40);
    triggerEl.style.left    = `${px}px`;
    triggerEl.style.top     = `${py}px`;
    triggerEl.style.display = 'flex';
  }

  function hideTrigger() {
    if (triggerEl) triggerEl.style.display = 'none';
  }

  /* ════════════════════════════════════════════════════════════════
     SHADOW DOM HOST setup
     ════════════════════════════════════════════════════════════════ */
  function ensureHost() {
    if (hostEl) return;
    hostEl = document.createElement(HOST_TAG);
    document.body.appendChild(hostEl);
    shadow = hostEl.attachShadow({ mode: 'closed' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_CSS;
    shadow.appendChild(styleEl);
  }

  /* ════════════════════════════════════════════════════════════════
     BUILD PANEL
     ════════════════════════════════════════════════════════════════ */
  function openPanel(word) {
    ensureHost();

    // Remove stale panel
    const existing = shadow.querySelector('.backdrop');
    if (existing) existing.remove();

    hostEl.classList.add('shabdh-open');

    /* ── Backdrop ── */
    const backdrop = el('div', 'backdrop');
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closePanel(); });

    /* ── Panel card ── */
    const panel = el('div', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', `Shabdh: ${word}`);

    /* Accent line */
    panel.appendChild(el('div', 'panel-accent'));

    /* ── Header ── */
    const header = el('div', 'header');
    const wordCol = el('div', 'word-col');
    const wordText = el('div', 'word-text');
    wordText.textContent = word;
    const phoneticEl = el('div', 'phonetic');
    phoneticEl.id = 'sh-phonetic';
    wordCol.append(wordText, phoneticEl);

    const headerRight = el('div', 'header-right');
    const brandBadge = el('span', 'brand-badge');
    brandBadge.textContent = 'Shabdh';
    const closeBtn = el('button', 'close-btn');
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none"
      xmlns="http://www.w3.org/2000/svg">
      <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round"/>
    </svg>`;
    closeBtn.addEventListener('click', closePanel);
    headerRight.append(closeBtn, brandBadge);
    header.append(wordCol, headerRight);

    /* ── Body ── */
    const body = el('div', 'body');

    /* Loading placeholder */
    const loadingEl = el('div', 'loading');
    loadingEl.innerHTML = `
      <div class="loader"></div>
      <span>Consulting the lexicon…</span>
    `;
    body.appendChild(loadingEl);

    /* ── Footer ── */
    const footer = el('div', 'footer');
    const hint = el('span', 'footer-hint');
    hint.textContent = 'Press Esc to close';
    const copyBtn = el('button', 'copy-btn');
    copyBtn.textContent = 'Copy All';
    copyBtn.style.display = 'none';
    copyBtn.addEventListener('click', () => {
      const text = body.textContent || '';
      navigator.clipboard.writeText(`${word}\n\n${text}`).then(() => {
        copyBtn.textContent = 'Copied ✓';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.textContent = 'Copy All';
          copyBtn.classList.remove('copied');
        }, 2200);
      });
    });
    footer.append(hint, copyBtn);

    panel.append(header, body, footer);
    backdrop.appendChild(panel);
    shadow.appendChild(backdrop);

    /* Focus management */
    requestAnimationFrame(() => closeBtn.focus());
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });
    trapFocus(panel);

    /* ── Fetch data ── */
    chrome.runtime.sendMessage({ type: 'SHABDH_LOOKUP', word }, response => {
      loadingEl.remove();
      if (chrome.runtime.lastError) {
        renderFatalError(body, chrome.runtime.lastError.message);
        return;
      }
      if (response?.error) {
        renderFatalError(body, response.error);
        return;
      }
      renderResults(body, response, phoneticEl);
      copyBtn.style.display = 'block';
    });
  }

  /* ════════════════════════════════════════════════════════════════
     RENDER RESULTS
     ════════════════════════════════════════════════════════════════ */
  function renderResults(body, data, phoneticEl) {
    const { dictionary, hindi, errors } = data;

    /* Phonetic */
    if (dictionary?.phonetic && phoneticEl) {
      phoneticEl.textContent = dictionary.phonetic;
    }

    /* ── Definitions + POS ── */
    if (dictionary?.meanings?.length) {
      const sec = makeSection('Definition & Part of Speech');

      dictionary.meanings.forEach(m => {
        const block = el('div', 'meaning-block');

        const posTag = el('span', 'pos-tag');
        posTag.textContent = m.partOfSpeech || 'unknown';
        block.appendChild(posTag);

        m.definitions.forEach((d, i) => {
          const item = el('div', 'def-item');

          const num = el('span', 'def-num');
          num.textContent = `${i + 1}.`;

          const content = el('div', 'def-content');
          const defText = el('div', 'def-text');
          defText.textContent = d.definition;
          content.appendChild(defText);

          if (d.example) {
            const eg = el('div', 'def-example');
            eg.textContent = d.example;
            content.appendChild(eg);
          }

          item.append(num, content);
          block.appendChild(item);
        });

        sec.content.appendChild(block);
      });

      body.appendChild(sec.wrapper);

    } else if (errors?.dictionary) {
      const sec = makeSection('Definition');
      sec.content.appendChild(makeUnavail(errors.dictionary));
      body.appendChild(sec.wrapper);
    }

    /* ── Synonyms ── */
    const syns = dictionary?.allSynonyms || [];
    if (syns.length) {
      const sec = makeSection('Synonyms');
      sec.content.appendChild(makeChipRow(syns, 'chip-syn'));
      body.appendChild(sec.wrapper);
    }

    /* ── Antonyms ── */
    const ants = dictionary?.allAntonyms || [];
    if (ants.length) {
      const sec = makeSection('Antonyms');
      sec.content.appendChild(makeChipRow(ants, 'chip-ant'));
      body.appendChild(sec.wrapper);
    }

    /* ── Hindi Meaning ── */
    const hindiSec = makeSection('Hindi Meaning — हिंदी अर्थ');
    if (hindi?.primary) {
      const card = el('div', 'hindi-card');
      const primary = el('div', 'hindi-primary');
      primary.textContent = hindi.primary;
      card.appendChild(primary);

      if (hindi.alternates?.length) {
        const altRow = el('div', 'hindi-alternates');
        hindi.alternates.forEach(a => {
          const chip = el('span', 'hindi-alt');
          chip.textContent = a;
          altRow.appendChild(chip);
        });
        card.appendChild(altRow);
      }

      hindiSec.content.appendChild(card);
    } else {
      hindiSec.content.appendChild(makeUnavail(errors?.hindi || 'Not available'));
    }
    body.appendChild(hindiSec.wrapper);
  }

  /* ════════════════════════════════════════════════════════════════
     CLOSE
     ════════════════════════════════════════════════════════════════ */
  function closePanel() {
    const bd = shadow?.querySelector('.backdrop');
    if (bd) {
      bd.style.animation = 'fadeIn 0.15s ease reverse forwards';
      setTimeout(() => bd.remove(), 150);
    }
    hostEl?.classList.remove('shabdh-open');
    hideTrigger();
    window.getSelection()?.removeAllRanges();
  }

  /* ════════════════════════════════════════════════════════════════
     SELECTION DETECTION
     ════════════════════════════════════════════════════════════════ */
  function getSelectedText() {
    const sel  = window.getSelection();
    const text = sel?.toString().trim() || '';
    // Only words/short phrases — skip multiline / huge selections
    if (!text || text.length > MAX_SEL_LEN || /\n/.test(text)) return null;
    return text;
  }

  function handleMouseUp(e) {
    setTimeout(() => {
      // Don't react to clicks inside our own UI
      if (e.target === triggerEl) return;
      const text = getSelectedText();
      if (text) {
        pendingWord = text;
        cursorX = e.clientX;
        cursorY = e.clientY;
        showTrigger(cursorX, cursorY);
      } else {
        hideTrigger();
      }
    }, 12);
  }

  function handleTriggerClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const word = pendingWord || getSelectedText();
    if (!word) { hideTrigger(); return; }
    hideTrigger();
    openPanel(word);
  }

  /* ════════════════════════════════════════════════════════════════
     EVENT LISTENERS
     ════════════════════════════════════════════════════════════════ */
  document.addEventListener('mouseup',  handleMouseUp);
  document.addEventListener('keydown',  e => { if (e.key === 'Escape') closePanel(); });

  // Hide trigger when clicking elsewhere without selecting
  document.addEventListener('mousedown', e => {
    if (triggerEl && e.target !== triggerEl) {
      if (!window.getSelection()?.toString().trim()) hideTrigger();
    }
  });

  // Touch support (PDF viewers on tablets, etc.)
  document.addEventListener('touchend', e => {
    if (!e.changedTouches.length) return;
    const t = e.changedTouches[0];
    setTimeout(() => {
      const text = getSelectedText();
      if (text) {
        pendingWord = text;
        showTrigger(t.clientX, t.clientY);
      }
    }, 15);
  });

  /* ════════════════════════════════════════════════════════════════
     UTILITIES
     ════════════════════════════════════════════════════════════════ */
  /** Create element with one or more class names */
  function el(tag, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  /** Section wrapper with label + content div */
  function makeSection(label) {
    const wrapper  = el('div', 'section');
    const labelEl  = el('div', 'section-label');
    labelEl.textContent = label;
    const content  = el('div');
    wrapper.append(labelEl, content);
    return { wrapper, content };
  }

  /** Chip row for synonyms / antonyms */
  function makeChipRow(words, chipClass) {
    const row = el('div', 'chip-row');
    words.forEach(w => {
      const chip = el('span', `chip ${chipClass}`);
      chip.textContent = w;
      row.appendChild(chip);
    });
    return row;
  }

  /** Fatal error card (whole lookup failed) */
  function renderFatalError(body, msg) {
    const card = el('div', 'error-card');
    card.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
           xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="6.8" stroke="#F07070" stroke-width="1.4"/>
        <path d="M8 4.5v4M8 10.5v1" stroke="#F07070" stroke-width="1.6"
              stroke-linecap="round"/>
      </svg>
      <span>${escHtml(msg)}</span>
    `;
    body.appendChild(card);
  }

  /** Inline unavailable text */
  function makeUnavail(msg) {
    const span = el('span', 'inline-unavail');
    span.textContent = msg;
    return span;
  }

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Basic focus trap for accessibility */
  function trapFocus(container) {
    container.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const focusable = [...container.querySelectorAll(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )];
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    });
  }

})();
