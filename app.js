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
  const AUTO_INTERVAL_MS = 5000;
  const PAUSE_AFTER_INTERACT_MS = 10000;

  const state = {
    lang: 'en',
    i18n: null,
    games: null,
    from: '',
    slideIndex: 0,
    featuredGames: [],
    autoTimer: null,
    resumeTimer: null,
    isHovered: false,
    isFocused: false,
    reducedMotion: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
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

  function clearAutoTimers() {
    if (state.autoTimer) {
      clearInterval(state.autoTimer);
      state.autoTimer = null;
    }
    if (state.resumeTimer) {
      clearTimeout(state.resumeTimer);
      state.resumeTimer = null;
    }
  }

  function startAutoAdvance() {
    clearAutoTimers();
    if (state.reducedMotion || state.featuredGames.length < 2) return;
    if (state.isHovered || state.isFocused) return;
    state.autoTimer = setInterval(() => {
      if (!document.hidden && !state.isHovered && !state.isFocused) {
        goToSlide(state.slideIndex + 1, false);
      }
    }, AUTO_INTERVAL_MS);
  }

  function pauseTemporarily() {
    clearAutoTimers();
    if (state.reducedMotion || state.featuredGames.length < 2) return;
    state.resumeTimer = setTimeout(() => {
      startAutoAdvance();
    }, PAUSE_AFTER_INTERACT_MS);
  }

  function updateCarouselUI() {
    const track = document.getElementById('carousel-track');
    if (!track) return;
    track.style.transform = `translate3d(-${state.slideIndex * 100}%, 0, 0)`;

    const slides = track.querySelectorAll('.slide');
    slides.forEach((slide, idx) => {
      const active = idx === state.slideIndex;
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
      slide.querySelectorAll('a, button').forEach((focusable) => {
        focusable.tabIndex = active ? 0 : -1;
      });
    });

    document.querySelectorAll('#carousel-dots .dot-btn').forEach((dot, idx) => {
      const active = idx === state.slideIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function goToSlide(index, userTriggered) {
    const total = state.featuredGames.length;
    if (total === 0) return;
    state.slideIndex = ((index % total) + total) % total;
    updateCarouselUI();
    if (userTriggered) {
      pauseTemporarily();
    }
  }

  function renderFeaturedSlide(game, idx) {
    const name = localized(game.name);
    const tagline = localized(game.tagline);
    const { url, store } = getStoreTarget(game);
    const canOpen = Boolean(game.released && url);
    const color = /^#[0-9a-fA-F]{3,8}$/.test(game.color || '') ? game.color : '#7a5cf0';
    const ctaText = !game.released
      ? t('comingSoon')
      : store === 'ios'
        ? t('ctaAppStore')
        : store === 'android'
          ? t('ctaGooglePlay')
          : t('ctaStore');
    const ctaIcon = !game.released
      ? ''
      : store === 'ios'
        ? appStoreIconSvg()
        : store === 'android'
          ? playStoreIconSvg()
          : '';

    const mediaHtml = game.banner
      ? `<div class="slide-banner"><img src="${escapeHtml(game.banner)}" width="1024" height="500" loading="${idx === 0 ? 'eager' : 'lazy'}" alt="${escapeHtml(name)}"></div>`
      : `<div class="slide-banner is-generated" style="--panel-color:${escapeHtml(color)}">
          <div class="generated-inner">
            <img class="generated-icon" src="${escapeHtml(game.icon)}" width="112" height="112" loading="${idx === 0 ? 'eager' : 'lazy'}" alt="${escapeHtml(name)}">
            <div class="generated-copy">
              <span class="generated-title">${escapeHtml(name)}</span>
              ${tagline ? `<span class="generated-sub">${escapeHtml(tagline)}</span>` : ''}
            </div>
          </div>
        </div>`;

    const actionHtml = canOpen
      ? `<a class="btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${ctaIcon}<span>${escapeHtml(ctaText)}</span></a>`
      : `<span class="btn is-soon" aria-disabled="true">${escapeHtml(t('comingSoon'))}</span>`;

    return `
      <article class="slide" role="group" aria-roledescription="slide" aria-label="${escapeHtml(name)}">
        <div class="featured-card">
          ${canOpen ? `<a class="slide-media-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(name)}">${mediaHtml}</a>` : mediaHtml}
          <div class="featured-body">
            <div class="featured-meta">
              <img class="featured-icon" src="${escapeHtml(game.icon)}" width="56" height="56" loading="${idx === 0 ? 'eager' : 'lazy'}" alt="${escapeHtml(name)}">
              <div class="featured-text">
                <h3>${escapeHtml(name)}</h3>
                ${tagline ? `<p>${escapeHtml(tagline)}</p>` : ''}
              </div>
            </div>
            <div class="featured-cta">${actionHtml}</div>
          </div>
        </div>
      </article>
    `;
  }

  function renderGameTile(game) {
    const name = localized(game.name);
    const { url } = getStoreTarget(game);
    const canOpen = Boolean(game.released && url);

    const inner = `
      <div class="tile-icon-wrap">
        <img class="tile-icon" src="${escapeHtml(game.icon)}" width="96" height="96" loading="lazy" alt="${escapeHtml(name)}">
        ${!game.released ? `<span class="badge-soon">${escapeHtml(t('comingSoon'))}</span>` : ''}
      </div>
      <span class="tile-name">${escapeHtml(name)}</span>
    `;

    if (canOpen) {
      return `<a class="game-tile" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    }
    return `<div class="game-tile is-soon" aria-disabled="true">${inner}</div>`;
  }

  function bindCarouselEvents(carouselEl) {
    const prevBtn = carouselEl.querySelector('.carousel-prev');
    const nextBtn = carouselEl.querySelector('.carousel-next');
    const viewport = carouselEl.querySelector('.carousel-viewport');

    if (prevBtn) {
      prevBtn.addEventListener('click', () => goToSlide(state.slideIndex - 1, true));
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => goToSlide(state.slideIndex + 1, true));
    }

    carouselEl.querySelectorAll('.dot-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-index'));
        if (!Number.isNaN(idx)) goToSlide(idx, true);
      });
    });

    carouselEl.addEventListener('mouseenter', () => {
      state.isHovered = true;
      clearAutoTimers();
    });
    carouselEl.addEventListener('mouseleave', () => {
      state.isHovered = false;
      startAutoAdvance();
    });
    carouselEl.addEventListener('focusin', () => {
      state.isFocused = true;
      clearAutoTimers();
    });
    carouselEl.addEventListener('focusout', (e) => {
      if (!carouselEl.contains(e.relatedTarget)) {
        state.isFocused = false;
        startAutoAdvance();
      }
    });

    if (viewport && state.featuredGames.length > 1) {
      let startX = 0;
      let startY = 0;
      let tracking = false;

      viewport.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }, { passive: true });

      viewport.addEventListener('touchend', (e) => {
        if (!tracking || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
          goToSlide(state.slideIndex + (dx < 0 ? 1 : -1), true);
        }
      }, { passive: true });

      viewport.addEventListener('touchcancel', () => {
        tracking = false;
      }, { passive: true });
    }
  }

  function renderGames() {
    clearAutoTimers();
    const root = document.getElementById('games-root');
    if (!root) return;

    if (!Array.isArray(state.games)) {
      root.innerHTML = `<p class="games-notice" role="status">${escapeHtml(t('loadError'))}</p>`;
      return;
    }

    const visible = state.games
      .filter((g) => g && g.id && g.id.toLowerCase() !== state.from)
      .slice()
      .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));

    if (visible.length === 0) {
      root.innerHTML = `<p class="games-notice" role="status">${escapeHtml(t('emptyGames'))}</p>`;
      return;
    }

    const featured = visible.filter((g) => g.featured);
    state.featuredGames = featured;
    if (state.slideIndex >= featured.length) state.slideIndex = 0;

    let carouselHtml = '';
    if (featured.length > 0) {
      const multi = featured.length > 1;
      const dotsHtml = multi
        ? `<div class="carousel-dots" id="carousel-dots" role="tablist" aria-label="${escapeHtml(t('carouselLabel'))}">
            ${featured.map((_, idx) => `<button type="button" class="dot-btn${idx === state.slideIndex ? ' is-active' : ''}" data-index="${idx}" role="tab" aria-selected="${idx === state.slideIndex ? 'true' : 'false'}" aria-label="${escapeHtml(t('slideSelect', { n: idx + 1 }))}"><span class="dot-pip" aria-hidden="true"></span></button>`).join('')}
          </div>`
        : '';

      const arrowsHtml = multi
        ? `<button type="button" class="carousel-arrow carousel-prev" aria-label="${escapeHtml(t('prevSlide'))}">
             <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg>
           </button>
           <button type="button" class="carousel-arrow carousel-next" aria-label="${escapeHtml(t('nextSlide'))}">
             <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>
           </button>`
        : '';

      carouselHtml = `
        <div class="carousel" id="featured-carousel" role="region" aria-roledescription="carousel" aria-label="${escapeHtml(t('carouselLabel'))}">
          <div class="carousel-stage">
            <div class="carousel-viewport">
              <div class="carousel-track" id="carousel-track">
                ${featured.map((g, idx) => renderFeaturedSlide(g, idx)).join('')}
              </div>
            </div>
            ${arrowsHtml}
          </div>
          ${dotsHtml}
        </div>
      `;
    }

    const gridHtml = `
      <div class="all-games-block">
        <p class="sublabel">${escapeHtml(t('allGamesLabel'))}</p>
        <div class="games-grid">
          ${visible.map((g) => renderGameTile(g)).join('')}
        </div>
      </div>
    `;

    root.innerHTML = carouselHtml + gridHtml;

    const carouselEl = document.getElementById('featured-carousel');
    if (carouselEl) {
      updateCarouselUI();
      bindCarouselEvents(carouselEl);
      startAutoAdvance();
    }
  }

  function setLanguage(lang, save) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    state.lang = lang;
    if (save) safeStorageSet(STORAGE_KEY, lang);
    applyStaticI18n();
    renderGames();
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
    applyStaticI18n();

    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (e) => {
        state.reducedMotion = e.matches;
        if (state.reducedMotion) clearAutoTimers();
        else startAutoAdvance();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAutoTimers();
      else startAutoAdvance();
    });

    const [i18nRes, gamesRes] = await Promise.allSettled([
      fetch('i18n.json').then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
      fetch('games.json').then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
    ]);

    if (i18nRes.status === 'fulfilled' && i18nRes.value) {
      state.i18n = i18nRes.value;
    }
    if (gamesRes.status === 'fulfilled' && Array.isArray(gamesRes.value)) {
      state.games = gamesRes.value;
    }

    applyStaticI18n();
    renderGames();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
