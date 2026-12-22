const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { Script } = require('node:vm');

const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
const script = new Script(
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]).join('\n'),
  { filename: 'index.html' }
);

function releaseForm() {
  const listeners = {};
  const option = {
    checked: false,
    message: '',
    reported: false,
    setCustomValidity(message) { this.message = message; },
    reportValidity() { this.reported = true; }
  };
  const form = {
    querySelector(selector) {
      if (selector === 'input') return option;
      if (selector === 'input:checked') return option.checked ? option : null;
      throw new Error('Unexpected release form selector: ' + selector);
    },
    addEventListener(name, listener) { listeners[name] = listener; }
  };
  const document = {
    documentElement: { classList: { add() {} } },
    querySelector: selector => selector === '.release-notify' ? form : null,
    querySelectorAll: () => []
  };
  const window = {
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener() {}
  };
  script.runInNewContext({ document, window });
  return {
    option,
    select() { option.checked = true; listeners.change(); },
    submit() {
      let prevented = false;
      listeners.submit({ preventDefault() { prevented = true; } });
      return prevented;
    }
  };
}

test('the apps section and app structured data link to the live App Store listing', () => {
  const appStore = 'https://apps.apple.com/us/app/hasht/id6824742520';
  const apps = html.match(/<section id="apps">([\s\S]*?)<\/section>/)[1];
  assert.ok(apps.includes('href="' + appStore + '"'));
  assert.match(apps, /src="\/assets\/app-store-badge\.svg" alt="Download on the App Store"/);
  assert.match(apps, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=net\.hasht\.app">\s*<img src="\/assets\/google-play-badge\.png" alt="Get it on Google Play"/);
  const structuredData = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const app = structuredData['@graph'].find(item => item['@type'] === 'SoftwareApplication');
  assert.equal(app.sameAs, appStore);
});

test('the release form can send the self-hosting notification choice through native mailto', () => {
  const form = html.match(/<form\b[^>]*class="release-notify"[^>]*>([\s\S]*?)<\/form>/);
  assert.ok(form);
  const action = new URL(form[0].match(/\baction="([^"]+)"/)[1]);
  assert.equal(action.protocol, 'mailto:');
  assert.equal(action.pathname, 'support@hasht.net');
  assert.equal(action.searchParams.get('subject'), 'Hasht release notifications');
  assert.match(form[0], /\bmethod="post"/);
  assert.match(form[0], /\benctype="text\/plain"/);
  const choices = [...form[1].matchAll(/<input\b[^>]*type="checkbox"[^>]*value="([^"]+)"[^>]*>/g)];
  assert.deepEqual(choices.map(choice => choice[1]), ['Self-hosting']);
  assert.ok(choices.every(choice => /\bname="/.test(choice[0]) && !/\bchecked\b/.test(choice[0])));
});

test('the release form allows the browser to submit a chosen topic', () => {
  const form = releaseForm();
  form.select();
  assert.equal(form.submit(), false);
});

test('submitting without a topic reports an error and a selection clears it', () => {
  const form = releaseForm();
  assert.equal(form.submit(), true);
  assert.equal(form.option.reported, true);
  assert.notEqual(form.option.message, '');
  form.select();
  assert.equal(form.option.message, '');
  assert.equal(form.submit(), false);
});
