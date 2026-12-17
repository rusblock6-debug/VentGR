const {createHarness} = require('./dom-harness.cjs');
const {assert, fs, w, run, model} = createHarness();
const data = fs.existsSync('/math-data.json')
  ? JSON.parse(fs.readFileSync('/math-data.json', 'utf8'))
  : {references:[{...model.references[0], formula:'R = L/S³\nP = 2h'}], math_formulas:{'R = L/S³\nP = 2h':[
      {svg:'<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30"><path d="M0 10L50 10"/></svg>'},
      {svg:'<svg xmlns="http://www.w3.org/2000/svg" width="70" height="20"><path d="M0 10L50 10"/></svg>'}
    ]}};
model.references = data.references;
model.math_formulas = data.math_formulas;
model.math_annotations = data.math_annotations || {};
model.math_inline = data.math_inline || {};
run('appData=fixture;sessionContext={editor:false,authenticated:false};');
let count = 0;
for (const reference of data.references.filter(r => r.formula)) {
  w.currentFormula = reference.formula;
  const host = w.document.createElement('div');
  host.innerHTML = run('referenceMath(currentFormula)');
  const formula = host.querySelector('.reference-formula');
  assert.ok(formula, reference.id);
  assert.equal(formula.getAttribute('aria-label'), reference.formula);
  assert.equal(formula.querySelectorAll('svg').length, reference.formula.split('\n').filter(s=>s.trim()).length);
  assert.equal(formula.querySelectorAll('script,image,foreignObject').length, 0);
  count++;
}
assert.equal(count, data.references.filter(r => r.formula).length);
console.log('All '+count+' visible formulas render through the shared SVG component.');

for (const [source, parts] of Object.entries(data.math_annotations || {})) {
  w.currentFormula = source;
  const host = w.document.createElement('div');
  host.innerHTML = run('referenceMath(currentFormula)');
  assert.equal(host.querySelectorAll('.reference-inline-math').length, parts.filter(p=>p.math).length, source);
  assert.equal(host.querySelectorAll('.reference-formula').length, 0, 'Prose must remain inline');
  const expected = parts.map(p=>p.math ? data.math_inline[p.math][0].svg : p.text).join('');
  assert.ok(expected.length);
  for(const node of host.querySelectorAll('.reference-inline-math')) {
    assert.ok(node.querySelector('svg'));
    assert.ok(node.style.getPropertyValue('--math-width').endsWith('em'));
  }
}
console.log('All inline notation and units render without turning prose into a formula.');

w.currentFormula = 'constructor';
assert.equal(run('referenceMath(currentFormula)'), 'constructor');
