(() => {
  'use strict';

  // Same languages and order as our games. The texts of each one are in lang/<code>.json.
  const LANGS = new Map([
    ['en', 'English'],
    ['ko', '한국어'],
    ['ja', '日本語'],
    ['zh', '简体中文'],
    ['zh-Hant', '繁體中文'],
    ['fr', 'Français'],
    ['ru', 'Русский'],
    ['pt', 'Português'],
    ['de', 'Deutsch'],
    ['es', 'Español'],
    ['it', 'Italiano'],
    ['pl', 'Polski'],
    ['nl', 'Nederlands'],
    ['cs', 'Čeština'],
    ['ro', 'Română'],
    ['hu', 'Magyar'],
    ['uk', 'Українська'],
    ['sv', 'Svenska'],
    ['da', 'Dansk'],
    ['nb', 'Norsk'],
    ['fi', 'Suomi'],
    ['sk', 'Slovenčina'],
    ['hr', 'Hrvatski'],
    ['sr', 'Српски'],
    ['sl', 'Slovenščina'],
    ['bg', 'Български'],
    ['el', 'Ελληνικά'],
    ['et', 'Eesti'],
    ['lv', 'Latviešu'],
    ['lt', 'Lietuvių'],
    ['sq', 'Shqip'],
    ['mk', 'Македонски'],
    ['be', 'Беларуская'],
    ['bs', 'Bosanski'],
    ['ca', 'Català'],
    ['is', 'Íslenska'],
    ['eu', 'Euskara'],
    ['gl', 'Galego'],
    ['th', 'ไทย'],
    ['id', 'Bahasa Indonesia'],
    ['vi', 'Tiếng Việt'],
    ['tr', 'Türkçe'],
    ['hi', 'हिंदी'],
    ['ms', 'Bahasa Melayu'],
    ['fil', 'Filipino'],
    ['kk', 'Қазақ тілі'],
    ['az', 'Azərbaycanca'],
    ['uz', 'Oʻzbekcha'],
    ['mn', 'Монгол'],
    ['mr', 'मराठी'],
    ['ne', 'नेपाली'],
    ['he', 'עברית'],
    ['ur', 'اردو'],
    ['bn', 'বাংলা'],
    ['ta', 'தமிழ்'],
    ['te', 'తెలుగు'],
    ['gu', 'ગુજરાતી'],
    ['ar', 'العربية'],
    ['sw', 'Kiswahili'],
    ['af', 'Afrikaans'],
  ]);
  const RTL = ['ar', 'he', 'ur'];
  const LOAD_ERROR = 'Could not load the games. Please try again later.';
  const STORAGE_KEY = 'titoro_lang';

  const state = {
    lang: 'en',
    text: null,
    fallback: null,
    games: null,
    from: '',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors (e.g. private browsing)
    }
  }

  function normalizeLang(code) {
    if (!code || typeof code !== 'string') return null;
    const parts = code.trim().toLowerCase().split(/[-_]/);
    if (parts[0] === 'zh') {
      if (parts.includes('hans')) return 'zh';
      return ['hant', 'tw', 'hk', 'mo'].some((p) => parts.includes(p)) ? 'zh-Hant' : 'zh';
    }
    const lang = { no: 'nb', nn: 'nb', tl: 'fil', in: 'id', iw: 'he' }[parts[0]] || parts[0];
    return LANGS.has(lang) ? lang : null;
  }

  function detectInitialLang() {
    const chosen = normalizeLang(new URLSearchParams(window.location.search).get('lang'))
      || normalizeLang(safeStorageGet(STORAGE_KEY));
    if (chosen) return chosen;

    const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language];
    for (const candidate of browserLangs) {
      const matched = normalizeLang(candidate);
      if (matched) return matched;
    }

    return 'en';
  }

  function detectFromParam() {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get('from') || '').trim().toLowerCase();
    return /^[a-z0-9_-]{1,64}$/.test(raw) ? raw : '';
  }

  function isIOS() {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  }

  function getStoreTarget(game) {
    const ios = isIOS();
    let url = '';
    let store = 'generic';

    if (ios) {
      if (game.ios_url) {
        url = game.ios_url;
        store = 'ios';
      } else if (game.android_url) {
        url = game.android_url;
        store = 'android';
      }
    } else {
      if (game.android_url) {
        url = game.android_url;
        store = 'android';
      } else if (game.ios_url) {
        url = game.ios_url;
        store = 'ios';
      }
    }

    if (url && store === 'android' && url.includes('play.google.com/store/apps/details')) {
      const source = state.from || 'homepage';
      const sep = url.includes('?') ? '&' : '?';
      url += `${sep}referrer=utm_source%3D${encodeURIComponent(source)}%26utm_medium%3Dmoregames`;
    }

    return { url, store };
  }

  const t = (key) => state.text?.[key] || state.fallback?.[key] || '';

  // A game's name, tagline, genre or hook; English when a language does not have it yet.
  const gameText = (game, field) => state.text?.games?.[game.id]?.[field] || state.fallback?.games?.[game.id]?.[field] || '';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function playStoreIconSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.3 2.4c-.2.2-.3.6-.3 1v17.2c0 .4.1.8.3 1l9.4-9.6-9.4-9.6Zm10.6 10.8 2.6 2.7-11.3 6.5 8.7-9.2Zm0-2.4L6.2 1.6l11.3 6.5-2.6 2.7Zm3.9-1.9 3.1 1.8c.9.5.9 1.3 0 1.8l-3.1 1.8-2.8-2.7 2.8-2.7Z"/></svg>';
  }

  function appStoreIconSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.7 19.5c-.8 1.2-1.7 2.4-3 2.4-1.3 0-1.7-.8-3.2-.8-1.5 0-2 .8-3.2.8-1.3 0-2.3-1.3-3.1-2.5-1.7-2.4-3-6.8-1.2-9.8.9-1.5 2.4-2.4 4.1-2.4 1.3 0 2.5.9 3.3.9.8 0 2.2-1.1 3.7-.9.6 0 2.4.3 3.6 2-.1.1-2.1 1.2-2.1 3.7 0 2.9 2.5 3.9 2.6 3.9-.1.1-.4 1.4-1.5 2.7ZM15.5 5.4c.7-.8 1.1-2 1-3.1-1 .1-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4Z"/></svg>';
  }

  function applyStaticI18n() {
    const langBtn = document.getElementById('lang-btn');
    const langCurrent = document.getElementById('lang-current');
    if (langCurrent) langCurrent.textContent = LANGS.get(state.lang);

    document.querySelectorAll('#lang-menu [data-lang]').forEach((item) => {
      const active = item.getAttribute('data-lang') === state.lang;
      item.setAttribute('aria-checked', active ? 'true' : 'false');
      item.classList.toggle('is-active', active);
    });

    document.documentElement.lang = state.lang === 'zh' ? 'zh-Hans' : state.lang;
    document.documentElement.dir = RTL.includes(state.lang) ? 'rtl' : 'ltr';
    if (!state.text) return;

    document.title = t('metaTitle') || 'Titoro Games';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', t('heroDesc'));

    if (langBtn) langBtn.setAttribute('aria-label', `${t('langMenuLabel')}: ${LANGS.get(state.lang)}`);

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const value = t(key);
      if (value) el.textContent = value;
    });

    document.querySelectorAll('[data-i18n-label]').forEach((el) => {
      const value = t(el.getAttribute('data-i18n-label'));
      if (value) el.setAttribute('aria-label', value);
    });

    const privacyLink = document.getElementById('footer-privacy');
    if (privacyLink) {
      privacyLink.setAttribute('href', state.lang === 'ko' ? 'privacy.html#ko' : 'privacy.html');
    }
  }

  function gameHref(game) {
    const { url, store } = getStoreTarget(game);
    return { url: game.released ? url : '', store };
  }

  const assetUrl = (path, lang) => escapeHtml(path.replace('{lang}', lang));

  const range = (n) => [...Array(n).keys()];

  // Short looping clips for the banner, picked by "theme" in games.json. They only move while they are on screen.
  const CLIPS = {
    gingham: () => `${range(8).map((k) => `<i class="bead" style="--x:${[3, 14, 22, 6, 72, 83, 90, 78][k]}%;--d:${-k * 0.85}s;--k:${['#ff8fb5', '#ffd465', '#b18be8', '#56b9f6'][k % 4]}"></i>`).join('')}<video src="images/loopingdots/clip.mp4" poster="images/loopingdots/clip.webp" muted loop playsinline preload="metadata"></video>`,
    sparkle: () => range(3).map((k) => `<i class="look" style="--b:${k * 400 / 11}%;--d:${-k * 1.7}s;--r:${[-4, 2, -2][k]}deg"></i>`).join(''),
    beach: () => '<img class="pan" src="images/metaldetectingdog2/art.webp" alt=""><i class="ring"></i><i class="ring"></i>',
    field: () => `<img class="pan" src="images/crazybattlesimulator/art.webp" alt="">${range(7).map((k) => `<i class="unit" style="--n:${k};--u:${(k * 100 / 6).toFixed(2)}%;--d:${-k * 0.8}s"></i>`).join('')}`,
    forest: () => '<img class="pan" src="images/pawpawrush2/art.webp" alt="">',
    night: () => '<img class="pan" src="images/bunnybusdefense/art.webp" alt=""><img class="bus" src="images/bunnybusdefense/bus.webp" alt="">',
  };

  const clip = (game) => `<div class="clip ${escapeHtml(game.theme || '')}" aria-hidden="true">${CLIPS[game.theme] ? CLIPS[game.theme]() : `<img class="plain" src="${escapeHtml(game.icon)}" alt="">`}</div>`;

  // A released game goes straight to its store; the others open a small sheet.
  function gameLink(game, cls, inner) {
    const { url } = gameHref(game);
    return url
      ? `<a class="${cls}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
      : `<button type="button" class="${cls}" data-game="${escapeHtml(game.id)}" aria-haspopup="dialog">${inner}</button>`;
  }

  function visibleGames() {
    return state.games
      .filter((g) => g && g.id && g.id.toLowerCase() !== state.from)
      .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));
  }

  const onScreen = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => play(target, isIntersecting));
  }, { threshold: 0.2 }) : null;

  function play(el, on) {
    const go = on && !state.reducedMotion;
    el.classList.toggle('play', go);
    const video = el.querySelector('video');
    if (!video) return;
    if (go) video.play().catch(() => {}); // Blocked autoplay just leaves the poster.
    else video.pause();
  }

  function watchClips(root) {
    root.querySelectorAll('.clip').forEach((el) => (onScreen ? onScreen.observe(el) : play(el, true)));
  }

  function renderGames() {
    const ads = document.getElementById('ads');
    const track = document.getElementById('track');
    const grid = document.getElementById('grid');
    const games = Array.isArray(state.games) ? visibleGames() : [];
    const index = track.children.length ? adIndex() : 0;

    ads.hidden = !games.length;
    if (!games.length) {
      grid.innerHTML = `<p class="notice" role="status">${escapeHtml(t('loadError') || LOAD_ERROR)}</p>`;
      return;
    }

    if (onScreen) onScreen.disconnect();
    track.innerHTML = games.slice(0, 6).map((g) => gameLink(g, 'ad', `${clip(g)}<span class="cap"><b>${escapeHtml(gameText(g, 'name'))}</b><span>${escapeHtml(gameText(g, 'hook') || gameText(g, 'tagline'))}</span></span>`)).join('');
    document.getElementById('dots').innerHTML = games.slice(0, 6).map(() => '<i></i>').join('');
    grid.innerHTML = games.map((g) => gameLink(g, 'item', `<img src="${escapeHtml(g.icon)}" width="256" height="256" alt=""><b>${escapeHtml(gameText(g, 'name'))}</b><span>${escapeHtml(gameText(g, 'genre'))}</span>`)).join('');
    goAd(index, 'instant');
    watchClips(track);
    markDot();
  }

  /* Banner */
  const cards = () => document.getElementById('track').children;

  function adStep() {
    const c = cards();
    return c.length > 1 ? Math.abs(c[1].offsetLeft - c[0].offsetLeft) : 1;
  }

  function adAtEnd() {
    const track = document.getElementById('track');
    return Math.abs(track.scrollLeft) + track.clientWidth >= track.scrollWidth - 4;
  }

  const adIndex = () => Math.round(Math.abs(document.getElementById('track').scrollLeft) / adStep());

  function goAd(i, behavior = state.reducedMotion ? 'instant' : 'smooth') {
    document.getElementById('track').scrollTo({ left: i * adStep() * (document.documentElement.dir === 'rtl' ? -1 : 1), behavior });
  }

  function markDot() {
    const current = adAtEnd() ? cards().length - 1 : adIndex();
    [...document.getElementById('dots').children].forEach((d, i) => d.classList.toggle('on', i === current));
  }

  function setupAds() {
    const ads = document.getElementById('ads');
    const track = document.getElementById('track');
    // Once someone takes over, the banner stops moving by itself.
    let held = state.reducedMotion;
    let hover = false;
    const hold = () => { held = true; };
    ['pointerdown', 'wheel', 'focusin'].forEach((type) => ads.addEventListener(type, hold, { passive: true }));
    ads.addEventListener('pointerenter', () => { hover = true; });
    ads.addEventListener('pointerleave', () => { hover = false; });
    track.addEventListener('scroll', markDot, { passive: true });
    window.addEventListener('resize', markDot);
    document.getElementById('prev').addEventListener('click', () => goAd(adIndex() > 0 ? adIndex() - 1 : cards().length));
    document.getElementById('next').addEventListener('click', () => goAd(adAtEnd() ? 0 : adIndex() + 1));
    window.setInterval(() => {
      if (held || hover || document.hidden || document.getElementById('sheet').open || ads.getBoundingClientRect().bottom < 80) return;
      goAd(adAtEnd() ? 0 : adIndex() + 1);
    }, 4000);
  }

  /* Game sheet */
  function renderSheet(game) {
    const { url, store } = gameHref(game);
    const shotLang = (game.shot_langs || []).includes(state.lang) ? state.lang : 'en';
    const shots = Array.isArray(game.shots) ? game.shots : [];
    const sheet = document.getElementById('sheet');
    sheet.innerHTML = `<button type="button" class="close" aria-label="${escapeHtml(t('close'))}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button>
      ${clip(game)}
      <div class="sheet-body">
        <div class="who"><img src="${escapeHtml(game.icon)}" width="72" height="72" alt=""><div><h2 id="sheet-name">${escapeHtml(gameText(game, 'name'))}</h2><span>${escapeHtml(gameText(game, 'genre'))}</span></div></div>
        <p>${escapeHtml(gameText(game, 'tagline'))}</p>
        ${shots.length ? `<div class="shots">${shots.map((s) => `<img src="${assetUrl(s, shotLang)}" width="540" height="960" loading="lazy" alt="">`).join('')}</div>` : ''}
        ${url ? `<a class="btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${store === 'ios' ? appStoreIconSvg() : playStoreIconSvg()}<span>${escapeHtml(t(store === 'ios' ? 'ctaAppStore' : 'ctaGooglePlay'))}</span></a>` : `<p class="soon">${escapeHtml(t('comingSoon'))}</p>`}
      </div>`;
    state.open = game.id;
    play(sheet.querySelector('.clip'), true);
  }

  function openSheet(id) {
    const game = Array.isArray(state.games) && state.games.find((g) => g.id === id);
    if (!game) return;
    const sheet = document.getElementById('sheet');
    renderSheet(game);
    if (sheet.showModal) { if (!sheet.open) sheet.showModal(); } else sheet.setAttribute('open', '');
    sheet.scrollTop = 0;
  }

  function setupSheet() {
    const sheet = document.getElementById('sheet');
    const close = () => (sheet.close ? sheet.close() : sheet.removeAttribute('open'));
    document.querySelector('main').addEventListener('click', (e) => {
      const el = e.target.closest('[data-game]');
      if (el) openSheet(el.dataset.game);
    });
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet || e.target.closest('.close')) close();
    });
    sheet.addEventListener('close', () => { sheet.innerHTML = ''; });
  }

  // #g-<gameid> opens that game, for links from a video or a post.
  function openFromHash() {
    const hash = window.location.hash;
    if (hash.startsWith('#g-')) openSheet(hash.slice(3));
  }

  const loadJson = (file) => fetch(file).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }).catch(() => null);

  const loadText = (lang) => loadJson(`lang/${lang}.json`);

  async function setLanguage(lang) {
    if (!LANGS.has(lang)) return;
    safeStorageSet(STORAGE_KEY, lang);
    state.lang = lang;
    const text = await loadText(lang);
    if (state.lang !== lang) return; // Another language was picked meanwhile.
    state.text = text || state.fallback;
    applyStaticI18n();
    renderGames();
  }

  function setupLangDropdown() {
    const switcher = document.getElementById('lang-switcher');
    const btn = document.getElementById('lang-btn');
    const menu = document.getElementById('lang-menu');
    if (!switcher || !btn || !menu) return;

    menu.innerHTML = [...LANGS].map(([code, name]) => `<button type="button" class="lang-item" role="menuitemradio" aria-checked="false" data-lang="${code}" lang="${code}" dir="auto">${name}</button>`).join('');
    const items = Array.from(menu.querySelectorAll('[data-lang]'));

    function isOpen() {
      return btn.getAttribute('aria-expanded') === 'true';
    }

    function openMenu(focusFirst) {
      btn.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      menu.querySelector('.is-active')?.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (focusFirst) {
        const currentItem = items.find((el) => el.getAttribute('data-lang') === state.lang) || items[0];
        if (currentItem) currentItem.focus();
      }
    }

    function closeMenu(restoreFocus) {
      if (!isOpen()) return;
      btn.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
      if (restoreFocus) btn.focus();
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen()) closeMenu(false);
      else openMenu(false);
    });

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu(true);
      } else if (e.key === 'Escape') {
        closeMenu(true);
      }
    });

    menu.addEventListener('keydown', (e) => {
      const idx = items.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Tab') {
        closeMenu(false);
      }
    });

    items.forEach((item) => {
      item.addEventListener('click', () => {
        const chosen = item.getAttribute('data-lang');
        setLanguage(chosen);
        closeMenu(true);
      });
    });

    document.addEventListener('click', (e) => {
      if (isOpen() && !switcher.contains(e.target)) {
        closeMenu(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) {
        closeMenu(true);
      }
    });
  }

  async function init() {
    state.lang = detectInitialLang();
    state.from = detectFromParam();
    setupLangDropdown();
    setupAds();
    setupSheet();
    applyStaticI18n();

    [state.text, state.fallback, state.games] = await Promise.all([loadText(state.lang), state.lang === 'en' ? null : loadText('en'), loadJson('games.json')]);

    applyStaticI18n();
    renderGames();
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
  }

  init();
})();
