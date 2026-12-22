(() => {
  'use strict';

  const SUPPORTED_LANGS = ['en', 'ko', 'ja', 'zh'];
  const LANG_NAMES = {
    en: 'English',
    ko: '한국어',
    ja: '日本語',
    zh: '简体中文',
  };
  const FALLBACK_LOAD_ERROR = {
    en: 'Could not load the games list. Please refresh or open this page via a web server.',
    ko: '게임 목록을 불러오지 못했습니다. 웹 주소로 열거나 잠시 후 다시 시도해 주세요.',
    ja: 'ゲーム一覧を読み込めませんでした。Webサーバー経由で開くか、後ほどお試しください。',
    zh: '无法加载游戏列表。请通过网页地址打开或稍后重试。',
  };
  const STORAGE_KEY = 'titoro_lang';

  const state = {
    lang: 'en',
    i18n: null,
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
    const lower = code.trim().toLowerCase();
    if (lower === 'en' || lower.startsWith('en-')) return 'en';
    if (lower === 'ko' || lower.startsWith('ko-')) return 'ko';
    if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
    if (lower === 'zh' || lower.startsWith('zh-')) return 'zh';
    return null;
  }

  function detectInitialLang() {
    const params = new URLSearchParams(window.location.search);
    const paramLang = (params.get('lang') || '').trim().toLowerCase();
    if (SUPPORTED_LANGS.includes(paramLang)) {
      return paramLang;
    }

    const saved = safeStorageGet(STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) {
      return saved;
    }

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

  function t(key, vars) {
    const dict = (state.i18n && (state.i18n[state.lang] || state.i18n.en)) || null;
    let text = dict && dict[key] ? dict[key] : '';
    if (!text && key === 'loadError') {
      text = FALLBACK_LOAD_ERROR[state.lang] || FALLBACK_LOAD_ERROR.en;
    }
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(`{${k}}`, String(v));
      }
    }
    return text;
  }

  function localized(field) {
    if (!field || typeof field !== 'object') return '';
    return field[state.lang] || field.en || Object.values(field)[0] || '';
  }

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
    if (langCurrent) langCurrent.textContent = LANG_NAMES[state.lang] || 'English';

    document.querySelectorAll('#lang-menu [data-lang]').forEach((item) => {
      const active = item.getAttribute('data-lang') === state.lang;
      item.setAttribute('aria-checked', active ? 'true' : 'false');
      item.classList.toggle('is-active', active);
    });

    if (!state.i18n) {
      document.documentElement.lang = state.lang === 'zh' ? 'zh-Hans' : state.lang;
      return;
    }

    document.documentElement.lang = t('htmlLang') || state.lang;
    document.title = t('metaTitle') || 'Titoro Games';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', t('metaDesc'));

    if (langBtn) langBtn.setAttribute('aria-label', `${t('langMenuLabel')}: ${LANG_NAMES[state.lang]}`);

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const value = t(key);
      if (value) el.textContent = value;
    });

    document.querySelectorAll('[data-i18n-alt]').forEach((el) => {
      const key = el.getAttribute('data-i18n-alt');
      const value = t(key);
      if (value) el.setAttribute('alt', value);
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

  const assetUrl = (path) => escapeHtml(path.replace('{lang}', state.lang));

  // Little pieces of scenery drawn behind each game, picked by "theme" in games.json.
  const SCENES = {
    gingham: () => {
      const d = 'M-60 640C200 420 330 860 620 700S900 180 1140 330s120 420 420 200';
      const colors = ['#ff8fb5', '#ffd465', '#b18be8', '#56c9a6'];
      return `<svg class="scene belt" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="rail" d="${d}"/>${colors.map((c, k) => `<path d="${d}" stroke="${c}" style="--k:${k}"/>`).join('')}</svg>`;
    },
    sparkle: () => {
      const star = 'M0-40 10-10 40 0 10 10 0 40-10 10-40 0-10-10z';
      const spots = [[120, 170, 1.300], [330, 760, 0.8], [700, 130, 0.9], [1300, 240, 1.500], [1180, 800, 1], [60, 560, 0.7]];
      return `<svg class="scene" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="#fff">${spots.map(([x, y, s]) => `<path d="${star}" transform="translate(${x} ${y}) scale(${s})"/>`).join('')}</g></svg>`;
    },
    beach: () => '<svg class="scene" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true"><path fill="#1fa3dc" d="M0 470h1440v300H0z"/><path fill="#7fe3f5" d="M0 610c180-40 300 30 480 0s320-40 500 0 300 20 460-10v300H0z"/><path fill="#ffd98a" d="M0 660c200-40 330 30 520 0s300-30 480 0 280 10 440-10v250H0z"/><path fill="#f7c565" d="M0 790c300-50 500 20 800-10s400-40 640 0v120H0z"/></svg>',
    field: () => '<svg class="scene" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true"><path fill="#7cc4ff" d="M0 0h1440v600H0z"/><path fill="#a8dcff" d="M0 330h1440v300H0z"/><path fill="#5fb765" d="M0 520c260-170 460-20 720-60s420-130 720 20v420H0z"/><path fill="#8ed65a" d="M0 640c320-110 560 20 860-30s380-70 580-20v310H0z"/></svg>',
  };

  function renderGame(game, idx) {
    const name = localized(game.name);
    const { url, store } = gameHref(game);
    const color = /^#[0-9a-fA-F]{6}$/.test(game.cave || game.color || '') ? game.cave || game.color : '#cdb4f5';
    const logo = typeof game.logo === 'object' ? localized(game.logo) : game.logo;
    const scene = SCENES[game.theme] ? SCENES[game.theme]() : '';

    const cta = url
      ? `<a class="btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${store === 'ios' ? appStoreIconSvg() : playStoreIconSvg()}<span>${escapeHtml(t(store === 'ios' ? 'ctaAppStore' : 'ctaGooglePlay'))}</span></a>`
      : `<span class="soon">${escapeHtml(t('comingSoon'))}</span>`;

    let media = `<img class="big-icon" src="${escapeHtml(game.icon)}" width="256" height="256" alt="">`;
    if (Array.isArray(game.shots) && game.shots.length) {
      media = `<div class="phones">${game.shots.slice(0, 3).map((s) => `<img src="${assetUrl(s)}" width="540" height="960" loading="lazy" alt="">`).join('')}</div>`;
    } else if (game.art) {
      media = `<div class="window"><img src="${assetUrl(game.art)}" width="900" height="1600" loading="lazy" alt=""></div>`;
    }

    return `<section class="cave game${idx % 2 ? ' flip' : ''}" id="g-${escapeHtml(game.id)}" data-theme="${escapeHtml(game.theme || '')}" style="--cave:${color}">
      ${scene}
      <div class="inner">
        <div class="copy">
          ${logo ? `<img class="logo" src="${assetUrl(logo)}" width="900" height="460" loading="lazy" alt="">` : ''}
          <h2>${escapeHtml(name)}</h2>
          <p>${escapeHtml(localized(game.tagline))}</p>
          ${cta}
        </div>
        ${media}
      </div>
    </section><div class="gap"></div>`;
  }

  function renderGames() {
    const root = document.getElementById('games');
    const dock = document.getElementById('dock');
    const notice = (key) => `<section class="cave"><p class="notice" role="status">${escapeHtml(t(key))}</p></section><div class="gap"></div>`;

    if (!Array.isArray(state.games)) {
      root.innerHTML = notice('loadError');
      return;
    }
    const visible = state.games
      .filter((g) => g && g.id && g.id.toLowerCase() !== state.from)
      .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));

    root.innerHTML = visible.length ? visible.map(renderGame).join('') : notice('emptyGames');
    dock.setAttribute('role', 'group');
    dock.setAttribute('aria-label', t('dockLabel'));
    dock.innerHTML = visible.slice(0, 4).map((g) => `<a href="#g-${escapeHtml(g.id)}" title="${escapeHtml(localized(g.name))}"><img src="${escapeHtml(g.icon)}" width="56" height="56" alt="${escapeHtml(localized(g.name))}"></a>`).join('');
    updateProgress();
  }

  // Every cave gets --p, 0 when it enters the screen and 1 when it leaves; the CSS turns that into motion.
  function updateProgress() {
    if (state.reducedMotion) return;
    const vh = window.innerHeight;
    document.querySelectorAll('.cave').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      el.style.setProperty('--p', ((vh - r.top) / (r.height + vh)).toFixed(4));
    });
  }

  function setupProgress() {
    let queued = false;
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; updateProgress(); });
    };
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
  }

  function showFound(n) {
    state.gems = n;
    const el = document.getElementById('found');
    el.hidden = !n;
    el.textContent = t('gemsFound', { n });
  }

  function setLanguage(lang, save) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    state.lang = lang;
    if (save) safeStorageSet(STORAGE_KEY, lang);
    applyStaticI18n();
    renderGames();
    if (state.gems) showFound(state.gems);
  }

  function setupLangDropdown() {
    const switcher = document.getElementById('lang-switcher');
    const btn = document.getElementById('lang-btn');
    const menu = document.getElementById('lang-menu');
    if (!switcher || !btn || !menu) return;

    const items = Array.from(menu.querySelectorAll('[data-lang]'));

    function isOpen() {
      return btn.getAttribute('aria-expanded') === 'true';
    }

    function openMenu(focusFirst) {
      btn.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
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
        setLanguage(chosen, true);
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
    setupProgress();
    applyStaticI18n();

    const load = (file) => fetch(file).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }).catch(() => null);
    [state.i18n, state.games] = await Promise.all([load('i18n.json'), load('games.json')]);

    applyStaticI18n();
    renderGames();
    if (window.location.hash.length > 1) {
      const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
      if (target) target.scrollIntoView({ behavior: 'instant' });
    }

    // The 3D mine is a layer on top: if it cannot start, the page simply stays a normal page.
    try {
      const { startDig } = await import('./dig.js');
      startDig({ reducedMotion: state.reducedMotion, onGems: showFound });
    } catch (err) {
      document.documentElement.classList.remove('is3d');
      console.info('3D mine is off:', err.message);
    }
  }

  init();
})();
