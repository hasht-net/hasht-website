const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const {
  matchLocale, resolveLocale, localeDirection, showBetaNotice,
  message, formatMessage, parseRichText, matchesCatalog, fetchCatalog
} = require('../assets/i18n.js');

const root = join(__dirname, '..');
const read = path => readFileSync(join(root, path), 'utf8');
const locales = JSON.parse(read('locales/locales.json'));
const english = JSON.parse(read('locales/en.json'));
const tags = ['en', 'de', 'es', 'fr', 'pt-BR', 'ja'];

for (const page of ['home', 'download', 'security', 'agents', 'bots', 'support', 'privacy', 'terms']) {
  const path = page === 'home' ? '/' : '/' + page + '/';
  const html = read(path.slice(1) + 'index.html');
  const markup = html.replace(/<!--[^]*?-->|<(script|style)\b[^>]*>[^]*?<\/\1>/g, '');

  test(path + ' has accessible landmarks, a labeled switcher, and localized metadata', () => {
    assert.match(markup, /<html lang="en" dir="ltr"/);
    assert.match(markup, /<body>\s*<a class="skip-link" href="#main-content" data-i18n="common.skipToContent">/);
    assert.equal([...markup.matchAll(/<main\b/g)].length, 1);
    assert.match(markup, /<main id="main-content" tabindex="-1">[^]*?<h1\b/);
    assert.match(markup, /<header\b/);
    assert.match(markup, /<\/main>\s*<footer\b/);
    const headings = [...markup.matchAll(/<h([1-6])\b/g)].map(match => Number(match[1]));
    assert.equal(headings.filter(level => level === 1).length, 1);
    assert.equal(headings[0], 1);
    assert.ok(headings.every((level, i) => !i || level <= headings[i - 1] + 1));
    for (const [nav] of markup.matchAll(/<nav\b[^>]*>/g)) assert.match(nav, /aria-label="[^"]+"/);
    for (const [img] of markup.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\balt="[^"]*"/);
    for (const [svg] of markup.matchAll(/<svg\b[^>]*>/g)) assert.match(svg, /aria-hidden="true"/);
    assert.match(markup, /<label class="sr-only" for="site-language"/);
    assert.match(markup, /<select id="site-language"/);
    assert.match(markup, /id="language-status"[^>]*aria-live="polite"/);
    assert.match(html, /<script src="\/assets\/i18n\.js" defer>/);
    assert.match(html, /<link rel="stylesheet" href="\/assets\/i18n\.css"/);
    for (const tag of ['x-default', ...tags]) {
      const href = 'https://hasht.net' + path + (tag === 'x-default' ? '' : '?lang=' + tag);
      assert.ok(html.includes(`<link rel="alternate" hreflang="${tag}" href="${href}"`), tag);
    }
    for (const key of ['title', 'description', 'ogTitle', 'ogDescription']) {
      assert.ok(english[page].meta[key], key);
    }
  });

  test(path + ' references only defined English catalog keys', () => {
    const bindings = [...markup.matchAll(/\bdata-i18n(-html|-attr)?="([^"]+)"/g)];
    assert.ok(bindings.length > 15);
    for (const [, kind, value] of bindings) {
      const keys = kind === '-attr' ? value.split(/\s+/).map(binding => binding.split(':')[1]) : [value];
      for (const key of keys) {
        const text = message(english, key);
        assert.ok(typeof text === 'string' && text.trim(), key);
        if (kind === '-html') assert.ok(parseRichText(text), key);
      }
    }
  });
}

test('the registry matches the six app languages and maps direction and Open Graph locales', () => {
  assert.deepEqual(locales.map(({ tag, name, dir, beta, ogLocale }) => [tag, name, dir, beta, ogLocale]), [
    ['en', 'English', 'ltr', false, 'en_US'],
    ['de', 'Deutsch', 'ltr', true, 'de_DE'],
    ['es', 'Español', 'ltr', true, 'es_ES'],
    ['fr', 'Français', 'ltr', true, 'fr_FR'],
    ['pt-BR', 'Português (Brasil)', 'ltr', true, 'pt_BR'],
    ['ja', '日本語', 'ltr', true, 'ja_JP']
  ]);
});

test('each translated catalog matches English keys and preserves placeholders', () => {
  assert.ok(matchesCatalog(english, english));
  for (const file of readdirSync(join(root, 'locales')).filter(file => file.endsWith('.json') && !['en.json', 'locales.json'].includes(file))) {
    assert.ok(tags.includes(file.slice(0, -5)), file);
    assert.ok(matchesCatalog(english, JSON.parse(read('locales/' + file))), file);
  }
});

test('locale choice prefers query, then storage, then browser, then English', () => {
  assert.equal(resolveLocale(locales, 'fr-FR', 'es', ['ja']).tag, 'fr');
  assert.equal(resolveLocale(locales, 'invalid_tag', 'pt-br', ['ja']).tag, 'pt-BR');
  assert.equal(resolveLocale(locales, null, 'ko', ['ko-KR', 'ja-JP']).tag, 'ja');
  assert.equal(resolveLocale(locales, '', null, []).tag, 'en');
});

test('RFC 4647 lookup removes extensions together with their singleton', () => {
  assert.equal(matchLocale('es-Latn-MX', locales).tag, 'es');
  assert.equal(matchLocale('pt-BR-u-nu-latn', locales).tag, 'pt-BR');
  assert.equal(matchLocale('de-DE-x-site', locales).tag, 'de');
  assert.equal(matchLocale('pt-PT', locales), null);
  assert.equal(matchLocale('../en', locales), null);
  assert.equal(matchLocale(null, locales), null);
});

test('the beta notice follows the active locale, including RTL catalog support', () => {
  assert.equal(localeDirection({ dir: 'rtl' }), 'rtl');
  assert.equal(localeDirection(null), 'ltr');
  assert.equal(showBetaNotice({ tag: 'ar', dir: 'rtl', beta: true }), true);
  assert.equal(showBetaNotice({ tag: 'en', beta: true }), false);
  assert.equal(showBetaNotice(null), false);
  assert.match(english.common.betaNotice, /in beta.*generated with AI.*English is the original language/);
  assert.equal(english.common.switchToEnglish, 'Switch to English');
});

test('catalog loader uses English locally and rejects missing, empty or invalid translations', async () => {
  const sample = { copy: 'Open <1>site</1> {version}. <2/>' };
  const localized = { copy: '<2/> Sitio <1>abierto</1> en {version}.' };
  const en = matchLocale('en', locales);
  const es = matchLocale('es', locales);
  assert.strictEqual(await fetchCatalog(en, sample, () => assert.fail('English should not refetch')), sample);
  assert.strictEqual(await fetchCatalog(es, sample, async path => {
    assert.equal(path, '/locales/es.json');
    return localized;
  }), localized);
  assert.equal(await fetchCatalog(es, sample, async () => { throw new Error('404'); }), null);
  for (const invalid of [null, {}, { copy: '' }, { copy: '<1>falta cerrar {version}. <2/>' }, { copy: '<1>abierto</1> {unknown} <2/>' }]) {
    assert.equal(await fetchCatalog(es, sample, async () => invalid), null);
  }
  assert.equal(formatMessage('{version} {missing}', { version: 'v1' }), 'v1 {missing}');
});
