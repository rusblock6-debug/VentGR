const { createHarness } = require('./dom-harness.cjs');
const {
  assert,
  fs,
  vm,
  source,
  dom,
  w,
  context,
  downloads,
  model,
  requests,
  run,
  change,
  click,
  tick,
  waitFor,
} = createHarness();

(async () => {
  run(
    'appData=JSON.parse(JSON.stringify(fixture));sessionContext={editor:false,authenticated:false,local_authoring:true};renderRoute();',
  );
  assert.equal(w.document.querySelector('#reader-tools [data-action="login"]'), null);
  const key = (extra) => {
    const e = new w.KeyboardEvent('keydown', {
      code: 'KeyR',
      key: 'К',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
      ...extra,
    });
    w.document.getElementById('searchInput').dispatchEvent(e);
    return e;
  };
  assert.equal(key({ shiftKey: false }).defaultPrevented, false);
  assert.equal(w.document.getElementById('login-dialog'), null);
  assert.equal(key({ altKey: true }).defaultPrevented, false);
  assert.equal(key({ metaKey: true }).defaultPrevented, false);
  assert.equal(key({ repeat: true }).defaultPrevented, true);
  assert.equal(w.document.getElementById('login-dialog'), null);
  assert.equal(key().defaultPrevented, true);
  const login = w.document.getElementById('login-dialog');
  assert.ok(login.open);
  assert.equal(w.document.activeElement, login.querySelector('input'));
  key();
  assert.equal(w.document.getElementById('login-dialog'), login);
  login.querySelector('input').value = 'fixture-access-key';
  login.querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.ok(
    requests.some(
      (r) => r.url === 'api/session' && JSON.parse(r.options.body).token === 'fixture-access-key',
    ),
  );
  assert.equal(login.open, false);
  assert.equal(w.document.querySelector('#reader-tools [data-action="login"]'), null);
  assert.ok(w.document.querySelector('#reader-tools a[href="#@editor"]'));
  assert.equal(key().defaultPrevented, true);
  await tick();
  assert.equal(w.location.hash, '#@editor');
  assert.ok(w.document.querySelector('.editor'));
  run('invalidateReader("Сеанс завершён")');
  assert.equal(w.document.querySelector('#reader-tools [data-action="login"]'), null);
  assert.equal(key().defaultPrevented, true);
  assert.ok(w.document.getElementById('login-dialog').open);
  w.document.getElementById('login-dialog').close();
  run('offline={data:fixture};');
  assert.equal(key().defaultPrevented, false);
  assert.equal(w.document.getElementById('login-dialog').open, false);
  console.log(
    'Editor entry DOM: hidden sign-in, shortcut in Russian layout and input focus, modifier/repeat guards, token sign-in, editor navigation, expired session and offline copy - OK',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
