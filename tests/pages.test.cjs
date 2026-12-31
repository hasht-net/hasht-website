const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const root = join(__dirname, '..');
const read = path => readFileSync(join(root, path), 'utf8');

for (const slug of ['security', 'agents']) {
  const html = read(slug + '/index.html');
  const url = `https://hasht.net/${slug}/`;

  test(`/${slug}/ has matching canonical, social card and structured data`, () => {
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`));
    for (const key of ['property="og:image"', 'name="twitter:image"']) {
      assert.ok(html.includes(`<meta ${key} content="https://hasht.net/assets/${slug}-card.jpg" />`));
    }
    assert.ok(existsSync(join(root, `assets/${slug}-card.jpg`)));
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(data['@graph'][0].url, url);
  });

  test(`/${slug}/ is in the sitemap and linked from site navigation`, () => {
    assert.ok(read('sitemap.xml').includes(`<loc>${url}</loc>`));
    for (const page of ['index.html', 'download/index.html', 'support/index.html']) {
      assert.ok(read(page).includes(`href="/${slug}/"`), page);
    }
  });

  test(`/${slug}/ local links resolve`, () => {
    for (const [, path, hash] of html.matchAll(/(?:href|src)="(\/[^"#]*)(?:#([^"]+))?"/g)) {
      const file = path.endsWith('/') ? path + 'index.html' : path;
      assert.ok(existsSync(join(root, file)), path);
      if (hash && file.endsWith('.html')) assert.ok(read(file).includes(`id="${hash}"`), path + '#' + hash);
    }
  });
}

test('security page covers disappearing messages and relayed calls', () => {
  const html = read('security/index.html');
  assert.match(html, /waits up to 30 days/);
  assert.match(html, /view-once messages/);
  assert.match(html, /encrypted in transit with DTLS-SRTP/);
});

test('legal and bot pages do not offer open source or self-hosting', () => {
  for (const page of ['privacy/index.html', 'terms/index.html', 'bots/index.html']) {
    assert.doesNotMatch(
      read(page),
      /open[- ]source|MIT License|anyone can run|independent operators can|independent self-hosted servers/i,
      page
    );
  }
  assert.match(read('bots/index.html'), /Self-hosting isn't available yet/);
});

test('privacy policy sharing list discloses AI model-provider and MCP transfers', () => {
  const html = read('privacy/index.html');
  const shareSection = html.match(/<h2 id="share">[\s\S]*?<h2 id="retention">/)[0];
  assert.match(shareSection, /model provider/i);
  assert.match(shareSection, /MCP servers/i);
  assert.ok(shareSection.includes('href="/agents/#data"'));
  assert.ok(read('agents/index.html').includes('id="data"'));
});
