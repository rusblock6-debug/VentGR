'use strict';
const {mathjax} = require('@mathjax/src/js/mathjax.js');
const {AsciiMath} = require('@mathjax/src/js/input/asciimath.js');
const {SVG} = require('@mathjax/src/js/output/svg.js');
const {liteAdaptor} = require('@mathjax/src/js/adaptors/liteAdaptor.js');
const {RegisterHTMLHandler} = require('@mathjax/src/js/handlers/html.js');
const {SerializedMmlVisitor} = require('@mathjax/src/js/core/MmlTree/SerializedMmlVisitor.js');
const {MathJaxNewcmFont} = require('@mathjax/mathjax-newcm-font/js/svg.js');
require('@mathjax/src/js/util/asyncLoad/node.js');
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
class ReferenceAsciiMath extends AsciiMath {
  compile(math, document) {
    const root = super.compile(math, document);
    root.walkTree(node => {
      const positions = {
        msub: [1], msup: [1], msubsup: [1, 2],
        munder: [1], mover: [1], munderover: [1, 2],
      }[node.kind];
      if (!positions) return;
      for (const position of positions) {
        let hasLabel = false;
        node.childNodes[position].walkTree(index => {
          if (index.kind === 'mtext' && /\p{L}/u.test(index.getText())) {
            // Text labels use one size regardless of spelling, language or capitalization.
            index.attributes.set('mathsize', '75%');
            hasLabel = true;
          }
        });
        if (hasLabel && position === 1 && (node.kind === 'msub' || node.kind === 'msubsup')) {
          node.attributes.set('subscriptshift', '0.22em');
        }
      }
    });
    return root;
  }
}
const document = mathjax.document('', {InputJax: new ReferenceAsciiMath(), OutputJax: new SVG({fontCache: 'none', linebreaks: {inline:false}, font: new MathJaxNewcmFont()})});
const visitor = new SerializedMmlVisitor();
const greek = {α:'alpha',β:'beta',γ:'gamma',δ:'delta',ε:'epsilon',θ:'theta',λ:'lambda',μ:'mu',π:'pi',ρ:'rho',φ:'phi',Σ:'sum',Δ:'Delta',Ω:'Omega',η:'eta',τ:'tau',σ:'sigma',ω:'omega',ν:'nu',ζ:'zeta',κ:'kappa',ψ:'psi',χ:'chi'};
const supers = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+','ᵀ':'T'};
const subs = {'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','ᵢ':'i','ⱼ':'j','ₖ':'k'};
function closeBracket(text, opening) {
  let depth = 0;
  for (let i=opening; i<text.length; i++) {
    if (text[i]==='(') depth++;
    if (text[i]===')' && --depth===0) return i;
  }
  return -1;
}
function groupQuotients(source) {
  // In the stored linear notation, dQ and a whole function call are one denominator.
  let value = source.replace(/dh(?:_\([^)]*\)|_[\p{L}\p{Nd},]+)?\/d[Qq](?:_\([^)]*\)|_[\p{L}\p{Nd},]+)?/gu,
    s => '('+s.replace('/', ')/(')+')');
  value = value.replace(/Δ[\p{L}](?=\/)/gu, s=>'('+s+')');
  for (let slash=value.indexOf('/'); slash>=0; slash=value.indexOf('/', slash+1)) {
    const call = /^([A-Za-z]+)\(/.exec(value.slice(slash+1));
    if (call) {
      const end=closeBracket(value, slash+1+call[1].length);
      if(end>=0) value=value.slice(0,slash+1)+'('+value.slice(slash+1,end+1)+')'+value.slice(end+1);
    }
  }
  // A quotient of sums must keep both complete sums inside the fraction.
  value = value.replace(/Σ\(([^()]*)\)\/Σ([^+−=\n]+)/gu, '(Σ($1))/(Σ$2)');
  value = value.replace(/\/Σ([^+−=\n]+)/gu, '/(Σ$1)');
  return value;
}
function normalize(source) {
  source = groupQuotients(source);
  // Keep the stored notation unchanged; normalize only the typesetting input.
  let value = source.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ᵀ]+/g, s => '^(' + [...s].map(c=>supers[c]).join('') + ')')
    .replace(/[₀₁₂₃₄₅₆₇₈₉ᵢⱼₖ]+(?:,[А-Яа-яЁё]+)?/g, s => '_(' + [...s].map(c=>subs[c]||c).join('') + ')')
    .replace(/\^([0-9]+,[0-9]+)/g, '^($1)')
    .replace(/_([\p{L}\p{Nd}]+(?:[_,][\p{L}\p{Nd}]+)*)/gu, '_($1)');
  // Decimal commas are single numbers, not argument separators.
  value = value.replace(/\d+,\d+/g, s=>'"'+s+'"');
  value = value.replace(/[А-Яа-яЁё]+(?:[ _][А-Яа-яЁё]+)*/g, (s, offset, text) =>
    '"' + (offset && /\s/.test(text[offset-1]) ? ' ' : '') + s + (/\s/.test(text[offset+s.length]||'') ? ' ' : '') + '"');
  value = value.replace(/(?<![A-Za-z])(median|mean|PCHIP|clamp|round|sign|diag|arg)(?=[_(\s]|$)/g, '"$1"');
  value = value.replace(/[αβγδεθλμπρφΣΔΩητσωνζκψχ]/g, c=>' '+greek[c]+' ')
    .replace(/√/g, 'sqrt ')
    .replace(/−/g, '-').replace(/·/g, '*').replace(/≤/g, '<=').replace(/≥/g, '>=')
    .replace(/≈/g, '~~').replace(/∈/g, 'in').replace(/→/g, '->').replace(/±/g, '+-')
    .replace(/…/g, '...');
  return value;
}
async function render(source, inline = false) {
  const lines = [];
  for (const raw of source.split('\n').filter(s=>s.trim())) {
    const input = normalize(raw).replace(/\//g, inline ? '//' : '/');
    const root = await document.convertPromise(input, {display:!inline, end:20});
    const mathml = visitor.visitTree(root);
    if (mathml.includes('<merror')) throw new Error('Invalid formula: '+raw);
    const container = await document.convertPromise(input, {display:!inline});
    const svgs = adaptor.tags(container, 'svg');
    if (svgs.length !== 1) throw new Error('Formula was split into multiple SVG images');
    const svg = svgs[0];
    if (inline) {
      // Thicken glyph outlines without changing their size, spacing or baseline.
      for (const path of adaptor.tags(svg, 'path')) {
        adaptor.setAttribute(path, 'stroke', 'currentColor');
        adaptor.setAttribute(path, 'stroke-width', '24');
        adaptor.setAttribute(path, 'stroke-linejoin', 'round');
      }
      adaptor.setAttribute(svg, 'overflow', 'visible');
    }
    const box = adaptor.getAttribute(svg, 'viewBox').split(/\s+/).map(Number);
    // Explicit dimensions also work in offline SVG viewers and PDF conversion.
    const width = box[2] * 16 / 1000;
    const height = box[3] * 16 / 1000;
    adaptor.setAttribute(svg, 'width', width+'px');
    adaptor.setAttribute(svg, 'height', height+'px');
    adaptor.setAttribute(svg, 'aria-hidden', 'true');
    lines.push({svg:adaptor.outerHTML(svg), mathml, width, height, depth:(box[1]+box[3])*16/1000});
  }
  return lines;
}
module.exports = {normalize, render};
if (require.main === module) {
  let data='';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk=>data+=chunk);
  process.stdin.on('end', async()=>{
    try {
      const result={};
      const request=JSON.parse(data);
      const sources=Array.isArray(request) ? request : request.sources;
      for(const source of sources) result[source]=await render(source, request.inline || false);
      process.stdout.write(JSON.stringify(result));
    } catch(error) {console.error(error);process.exitCode=1;}
  });
}
