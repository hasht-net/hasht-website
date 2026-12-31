(function () {
  'use strict';

  const defaultTag = 'en';
  const storageKey = 'hasht_site_locale';
  const opaqueElements = new Set(['svg', 'img', 'input', 'br', 'wbr', 'hr']);

  function matchLocale(value, locales) {
    if (typeof value !== 'string' || !value || value.length > 35) return null;
    let tag;
    try {
      tag = Intl.getCanonicalLocales(value)[0].toLowerCase();
    } catch {
      return null;
    }
    while (tag) {
      const locale = locales.find(item => item.tag.toLowerCase() === tag);
      if (locale) return locale;
      const cut = tag.lastIndexOf('-');
      tag = cut < 0 ? '' : tag.slice(0, cut).replace(/-[a-z0-9]$/, '');
    }
    return null;
  }

  function resolveLocale(locales, query, saved, languages = []) {
    for (const preference of [query, saved, ...languages]) {
      const match = matchLocale(preference, locales);
      if (match) return match;
    }
    return matchLocale(defaultTag, locales);
  }

  function localeDirection(locale) {
    return locale?.dir === 'rtl' ? 'rtl' : 'ltr';
  }

  function showBetaNotice(locale) {
    return Boolean(locale?.beta && locale.tag !== defaultTag);
  }

  function message(catalog, key) {
    return key.split('.').reduce((value, part) => value && Object.hasOwn(value, part) ? value[part] : undefined, catalog);
  }

  function formatMessage(value, variables = {}) {
    return value.replace(/\{(\w+)\}/g, (token, key) => Object.hasOwn(variables, key) ? variables[key] : token);
  }

  // Numbered placeholders carry existing elements, not translator-supplied HTML.
  function parseRichText(value) {
    const root = { children: [] };
    const stack = [root];
    const schema = {};
    for (const part of value.split(/(<\/?\d+\/?>)/g)) {
      if (!part) continue;
      const current = stack[stack.length - 1];
      const token = part.match(/^<(\/?)(\d+)(\/?)>$/);
      if (!token) {
        current.children.push(part);
      } else {
        const [, close, id, opaque] = token;
        if (close) {
          if (opaque || current.id !== id) return null;
          stack.pop();
        } else {
          if (Object.hasOwn(schema, id)) return null;
          const node = { id, children: [] };
          schema[id] = [current.id ?? null, Boolean(opaque)];
          current.children.push(node);
          if (!opaque) stack.push(node);
        }
      }
    }
    return stack.length === 1 ? { children: root.children, schema } : null;
  }

  function matchesCatalog(english, translation) {
    if (!translation || typeof translation !== 'object' || Array.isArray(translation)) return false;
    return Object.keys(english).length === Object.keys(translation).length &&
      Object.entries(english).every(([key, original]) => {
        if (!Object.hasOwn(translation, key)) return false;
        const value = translation[key];
        if (typeof original !== 'string') return matchesCatalog(original, value);
        if (typeof value !== 'string' || !value.trim()) return false;
        const variables = text => (text.match(/\{\w+\}/g) || []).sort().join();
        if (variables(original) !== variables(value)) return false;
        const originalMarkup = parseRichText(original);
        const translatedMarkup = parseRichText(value);
        return Boolean(originalMarkup && translatedMarkup &&
          JSON.stringify(originalMarkup.schema) === JSON.stringify(translatedMarkup.schema));
      });
  }

  async function fetchCatalog(locale, english, fetchJson) {
    if (locale.tag === defaultTag) return english;
    try {
      const translated = await fetchJson('/locales/' + encodeURIComponent(locale.tag) + '.json');
      return matchesCatalog(english, translated) ? translated : null;
    } catch {
      return null;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { matchLocale, resolveLocale, localeDirection, showBetaNotice, message, formatMessage, parseRichText, matchesCatalog, fetchCatalog };
    return;
  }

  async function getJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Could not load ' + path);
    return response.json();
  }

  function readPreference() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }

  function writePreference(tag) {
    try {
      localStorage.setItem(storageKey, tag);
    } catch {}
    const url = new URL(location.href);
    url.searchParams.set('lang', tag);
    history.replaceState(history.state, '', url);
  }

  function richElements(node, elements = []) {
    for (const child of node.children) {
      elements.push(child);
      if (!opaqueElements.has(child.localName)) richElements(child, elements);
    }
    return elements;
  }

  function renderRichText(element, elements, value) {
    const rich = parseRichText(value);
    if (!rich || Object.keys(rich.schema).length !== elements.length) return;
    function build(parts) {
      const fragment = document.createDocumentFragment();
      for (const part of parts) {
        if (typeof part === 'string') {
          fragment.append(part);
        } else {
          const child = elements[Number(part.id) - 1];
          if (!opaqueElements.has(child.localName)) child.replaceChildren(build(part.children));
          fragment.append(child);
        }
      }
      return fragment;
    }
    element.replaceChildren(build(rich.children));
  }

  async function init() {
    const [locales, english] = await Promise.all([getJson('/locales/locales.json'), getJson('/locales/en.json')]);
    const root = document.documentElement;
    const englishLocale = matchLocale(defaultTag, locales);
    const select = document.getElementById('site-language');
    const status = document.getElementById('language-status');
    const banner = document.querySelector('.i18n-beta-banner');
    const englishButton = banner.querySelector('button');
    const nodes = Array.from(document.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-attr]'), element => ({
      element,
      rich: element.dataset.i18nHtml ? richElements(element) : null
    }));
    const socialLocale = document.querySelector('meta[property="og:locale"]');
    let active = englishLocale;
    let request = 0;

    for (const locale of locales) {
      const option = new Option(locale.name, locale.tag);
      option.lang = locale.tag;
      option.dir = localeDirection(locale);
      select.add(option);
    }
    select.value = active.tag;
    select.closest('.lang-switcher').hidden = false;

    const query = new URL(location.href).searchParams.get('lang');
    const links = Array.from(document.querySelectorAll('a[href^="/"]')).map(link => [link, new URL(link.href)])
      .filter(([, url]) => url.origin === location.origin && /^\/(?:download\/|security\/|agents\/|bots\/|support\/|privacy\/|terms\/)?$/.test(url.pathname));

    async function activate(locale, interactive = false) {
      const revision = ++request;
      const catalog = await fetchCatalog(locale, english, getJson);
      if (revision !== request) return;
      const next = catalog ? locale : englishLocale;
      const changed = active.tag !== next.tag;
      active = next;
      const strings = catalog || english;
      root.lang = active.tag;
      root.dir = localeDirection(active);
      select.value = active.tag;
      select.dir = root.dir;
      if (socialLocale) socialLocale.content = active.ogLocale;

      if (changed) {
        for (const { element, rich } of nodes) {
          if (element.dataset.i18n) element.textContent = message(strings, element.dataset.i18n);
          if (rich) renderRichText(element, rich, message(strings, element.dataset.i18nHtml));
          if (element.dataset.i18nAttr) {
            for (const binding of element.dataset.i18nAttr.split(/\s+/)) {
              const [attribute, key] = binding.split(':');
              element.setAttribute(attribute, message(strings, key));
            }
          }
        }
      }

      banner.hidden = !showBetaNotice(active);
      if (interactive && catalog) writePreference(active.tag);
      if (query || readPreference() || (interactive && catalog) || active.tag !== defaultTag) {
        for (const [link, url] of links) {
          url.searchParams.set('lang', active.tag);
          link.href = url.pathname + url.search + url.hash;
        }
      }

      window.hashtSiteMessage = (key, variables) => {
        const value = message(strings, key);
        return typeof value === 'string' ? formatMessage(value, variables) : undefined;
      };
      if (changed) document.dispatchEvent(new Event('hasht:localechange'));
      status.textContent = !catalog ? english.common.languageUnavailable : interactive
        ? formatMessage(strings.common.languageChanged, { language: active.name }) : '';
    }

    select.addEventListener('change', () => activate(matchLocale(select.value, locales), true));
    englishButton.addEventListener('click', () => {
      select.focus();
      activate(englishLocale, true);
    });
    const initial = resolveLocale(locales, query, readPreference(), navigator.languages?.length ? navigator.languages : [navigator.language]);
    await activate(initial);
  }

  init().catch(() => {});
})();
