const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { Script } = require('node:vm');

const html = readFileSync(join(__dirname, '../download/index.html'), 'utf8');
const script = new Script(
  Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), match => match[1]).join('\n'),
  { filename: 'download/index.html' }
);
const desktop = 'https://github.com/hasht-net/hasht-desktop/releases/';
const android = 'https://github.com/hasht-net/hasht-app/releases/';
const playStore = 'https://play.google.com/store/apps/details?id=net.hasht.app';
const appStore = 'https://apps.apple.com/us/app/hasht/id6824742520';
const desktopPlatforms = ['mac', 'windows', 'linux'];
const name = 'hasht test-x86_64.AppImage';
const installer = desktop + 'download/v1/hasht%20test-x86_64.AppImage';
const apk = android + 'download/v1/hasht.apk';
const asset = (url, filename = name, size = 42) => ({ name: filename, browser_download_url: url, size });
const release = (...assets) => ({ tag_name: 'v1', assets });

function anchorAttributes(markup) {
  return Object.fromEntries([...markup.matchAll(/\b(href|target|rel)="([^"]+)"/g)].map(([, name, value]) => [name, value]));
}

function element() {
  return {
    children: [],
    href: '',
    classList: { add() {} },
    parentNode: { insertBefore() {} },
    get textContent() { return this.text; },
    set textContent(value) { this.children = []; this.text = value; },
    set innerHTML(value) { this.children = []; this.markup = value; },
    appendChild(child) { this.children.push(child); }
  };
}

async function render(apiDesktop, apiAndroid = release(asset(apk, 'hasht.apk')), userAgent = 'Linux', failFirstCard = false, navigation) {
  const lists = Object.fromEntries([...desktopPlatforms, 'android'].map(key => [key, element()]));
  const hero = Object.fromEntries(['actions', 'btn', 'label', 'meta', 'lede'].map(key => ['hero-' + key, element()]));
  const versions = ['desktop', 'android'].map(key => Object.assign(element(), { getAttribute: () => key }));
  const document = {
    documentElement: element(),
    querySelector(selector) {
      const match = selector.match(/data-files="(\w+)"/);
      return match ? lists[match[1]] : element();
    },
    querySelectorAll(selector) { return selector === '[data-version]' ? versions : []; },
    createElement(tag) {
      if (tag === 'span' && failFirstCard) {
        failFirstCard = false;
        throw new Error('simulated render error');
      }
      return element();
    },
    createTextNode: text => text,
    getElementById: id => hero[id]
  };
  const fixtures = new Map([
    ['https://api.github.com/repos/hasht-net/hasht-desktop/releases/latest', apiDesktop],
    ['https://api.github.com/repos/hasht-net/hasht-app/releases/latest', apiAndroid]
  ]);
  function fetch(url) {
    assert.ok(fixtures.has(url), 'unexpected fetch: ' + url);
    const fixture = fixtures.get(url);
    if (fixture instanceof Error) return Promise.reject(fixture);
    return Promise.resolve({
      ok: !fixture?.httpError,
      status: fixture?.httpError ?? 200,
      async json() {
        if (fixture?.invalidJson) throw new SyntaxError('invalid JSON');
        return JSON.parse(JSON.stringify(fixture));
      }
    });
  }
  const window = { matchMedia: () => ({ matches: true }) };
  const context = { document, window, navigator: { userAgent }, fetch, URL };
  if (navigation) navigation(context);
  script.runInNewContext(context);
  await new Promise(setImmediate);
  return { lists, hero, versions };
}

function assertFallback(list, repo) {
  assert.equal(list.children.length, 1);
  assert.match(list.children[0].markup, /Download from GitHub/);
  assert.equal(list.children[0].markup.match(/href="([^"]+)"/)?.[1], repo + 'latest');
}

function assertDesktopFallback({ lists, hero }) {
  assert.equal(hero['hero-btn'].href, desktop + 'latest');
  for (const platform of desktopPlatforms) assertFallback(lists[platform], desktop);
}

function cardUrl(list) {
  return list.children[0]?.children[0]?.href;
}

test('valid URLs fill the desktop and Android cards and hero links', async () => {
  const { lists, hero } = await render(release(asset(installer)));
  assert.equal(hero['hero-btn'].href, installer);
  assert.equal(cardUrl(lists.linux), installer);
  assert.equal(cardUrl(lists.android), apk);

  const mobile = await render(release(asset(installer)), release(asset(apk, 'hasht.apk')), 'Android');
  assert.equal(mobile.hero['hero-actions'].hidden, true);
  assert.equal(mobile.hero['hero-meta'].children[0].href, apk);
});

test('the hero, platform cards and iOS install steps use official store badges', () => {
  const hero = html.match(/<header class="hero">[\s\S]*?<\/header>/)[0];
  const ios = html.match(/data-platform="ios"[\s\S]*?<a\b[^>]*>[\s\S]*?<\/a>/)[0];
  const android = html.match(/data-platform="android"[\s\S]*?<a\b[^>]*>[\s\S]*?<\/a>/)[0];
  const steps = html.match(/<a\b[^>]*\bid="app-store-link"[^>]*>[\s\S]*?<\/a>/)[0];
  for (const section of [hero, ios, steps]) {
    const link = section.match(/<a\b[^>]*store-badge--apple[^>]*>[\s\S]*?<\/a>/)[0];
    assert.deepEqual(anchorAttributes(link), { href: appStore, target: '_blank', rel: 'noopener' });
    assert.match(link, /src="\/assets\/app-store-badge\.svg" alt="Download on the App Store"/);
  }
  for (const section of [hero, android]) {
    const link = section.match(/<a\b[^>]*store-badge--google[^>]*>[\s\S]*?<\/a>/)[0];
    assert.equal(anchorAttributes(link).href, playStore);
    assert.match(link, /src="\/assets\/google-play-badge\.png" alt="Get it on Google Play"/);
  }
  assert.doesNotMatch(html, /TestFlight|iOS beta/i);
});

test('gliding to all platforms offsets a sticky header by its measured height only', async () => {
  for (const [position, expected] of [['sticky', 524], ['static', 620], [null, 620]]) {
    const frames = [];
    const listeners = {};
    let destination;
    let focused;
    let hash;
    const target = { getBoundingClientRect: () => ({ top: 600 }), focus: options => { focused = options.preventScroll; } };
    const header = position && { getBoundingClientRect: () => ({ height: 96 }) };
    await render(null, null, 'Linux', false, context => {
      const querySelector = context.document.querySelector;
      const getElementById = context.document.getElementById;
      Object.assign(context.document, {
        querySelector: selector => selector === '.site-header, .nav' ? header : querySelector(selector),
        getElementById: id => id === 'platforms' ? target : getElementById(id),
        addEventListener: (event, listener) => { listeners[event] = listener; }
      });
      Object.assign(context.window, {
        matchMedia: () => ({ matches: false }),
        scrollY: 20,
        scrollTo: (_, y) => { destination = y; },
        addEventListener() {},
        removeEventListener() {}
      });
      Object.assign(context, {
        getComputedStyle(node) { assert.equal(node, header); return { position }; },
        requestAnimationFrame: callback => { frames.push(callback); },
        history: { replaceState: (_, __, value) => { hash = value; } }
      });
    });
    let prevented = false;
    listeners.click({
      detail: 1,
      target: { closest: () => ({ getAttribute: () => '#platforms', classList: { contains: () => false } }) },
      preventDefault: () => { prevented = true; }
    });
    assert.equal(prevented, true);
    frames.shift()(0);
    frames.shift()(1400);
    assert.equal(destination, expected, position);
    assert.equal(hash, '#platforms');
    assert.equal(focused, true);
  }
});

test('the iOS hero defaults to its store badges even when release metadata is missing or unavailable', async () => {
  for (const desktopRelease of [release(asset(installer)), null, new Error('offline')]) {
    const { hero } = await render(desktopRelease, release(asset(apk, 'hasht.apk')), 'iPhone');
    assert.equal(hero['hero-actions'].hidden, true);
    assert.match(hero['hero-lede'].textContent, /iPhone and iPad on the App Store/);
    assert.equal(hero['hero-meta'].children[0].href, 'https://chat.hasht.net');
  }
});

test('wrong schemes, hosts, repositories, paths or filenames fall back to GitHub', async () => {
  for (const url of [
    installer.replace('https:', 'http:'), installer.replace('github.com', 'example.com'),
    installer.replace('github.com', 'github.com.example.com'), installer.replace('github.com', 'github.com:444'),
    installer.replace('github.com', 'user@github.com'), apk, installer.replace('hasht-net', 'other-owner'),
    installer.replace('/download/', '/tag/'), installer.replace('/v1/', '//'),
    installer.replace('hasht%20test', 'other'), installer.replace('hasht%20test', '%XX'),
    new URL(installer).pathname
  ]) {
    const { lists, hero } = await render(release(asset(url)));
    assert.equal(hero['hero-btn'].href, desktop + 'latest', url);
    assertFallback(lists.linux, desktop);
  }
  const mobile = await render(release(asset(installer)), release(asset(apk.replace('https:', 'http:'), 'hasht.apk')), 'Android');
  assertFallback(mobile.lists.android, android);
  assert.equal(mobile.hero['hero-meta'].children.length, 0);
});

test('missing or malformed assets and invalid release metadata preserve the other downloads', async () => {
  for (const fixture of [
    { tag_name: 'v1' }, { tag_name: 'v1', assets: {} }, { tag_name: 'v1', assets: null },
    { assets: [asset(installer)] }, { tag_name: 1, assets: [asset(installer)] },
    { tag_name: ' ', assets: [asset(installer)] }, release(), null
  ]) {
    const result = await render(fixture);
    assertDesktopFallback(result);
    assert.equal(cardUrl(result.lists.android), apk);
  }

  const mobile = await render(release(asset(installer)), { tag_name: 'v1' }, 'Android');
  assertFallback(mobile.lists.android, android);
  assert.equal(mobile.hero['hero-meta'].children.length, 0);
  assert.equal(mobile.hero['hero-actions'].hidden, true);
  assert.equal(cardUrl(mobile.lists.linux), installer);
});

test('malformed asset entries fall back and do not hide a valid matching installer', async () => {
  const malformed = [
    null, {}, { size: 42, browser_download_url: installer }, { name, size: 42 },
    { name, browser_download_url: installer }, asset(installer, name, '42'), asset(installer, name, -1)
  ];
  for (const entry of malformed) {
    const result = await render(release(entry));
    assertDesktopFallback(result);
    assert.equal(cardUrl(result.lists.android), apk);
  }
  const { hero, lists } = await render(release(...malformed, asset('https://example.com/installer'), asset(installer)));
  assert.equal(hero['hero-btn'].href, installer);
  assert.equal(cardUrl(lists.linux), installer);
});

test('invalid JSON, HTTP errors and network failures preserve the other downloads', async () => {
  for (const fixture of [{ invalidJson: true }, { httpError: 403 }, { httpError: 500 }, new Error('offline')]) {
    const result = await render(fixture);
    assertDesktopFallback(result);
    assert.equal(cardUrl(result.lists.android), apk);
  }
});

test('a rendering error replaces partially written lists with fallback links', async () => {
  const result = await render(release(asset(installer)), undefined, 'Linux', true);
  assertDesktopFallback(result);
  assertFallback(result.lists.android, android);
  assert.deepEqual(result.versions.map(version => version.text), ['', '']);
});
