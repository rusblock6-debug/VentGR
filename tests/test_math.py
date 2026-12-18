"""Run in the application image with --network none and the real content read-only."""
import io
import json
import unittest
import zipfile
from pathlib import Path
from lxml import etree
from ventgr_docs import access, exports, storage
from ventgr_docs.math_render import document_data, render_formulas, pdf_formula, append_word_formula, reference_annotations, inline_parts, append_word_text, pdf_reference_text

M = {"m": "http://schemas.openxmlformats.org/officeDocument/2006/math"}

class FormulaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = storage.ROOT / "data.json"
        cls.original = cls.source.read_bytes()
        cls.document = access.visible(storage.load()[0], access.Principal("", set(), "full"))
        cls.formulas = render_formulas(r.formula for r in cls.document.references)

    def test_every_visible_formula_is_self_contained_and_source_is_unchanged(self):
        self.assertEqual(len(self.formulas), sum(bool(r.formula) for r in self.document.references))
        for source, lines in self.formulas.items():
            self.assertEqual(len(lines), len([s for s in source.splitlines() if s.strip()]))
            for line in lines:
                root = etree.fromstring(line["svg"].encode())
                self.assertGreater(line["width"], 0)
                self.assertGreater(line["height"], 0)
                self.assertTrue(root.xpath('//*[local-name()="path"]'))
                self.assertFalse(root.xpath('//*[local-name()="text" or local-name()="image" or local-name()="script"]'))
                self.assertNotIn("<merror", line["mathml"])
                self.assertNotIn('href="http', line["svg"])
        self.assertEqual(self.original, self.source.read_bytes())

    def test_native_word_equations_preserve_roots_fractions_and_indices(self):
        from docx import Document
        document = Document()
        for lines in self.formulas.values():
            append_word_formula(document, lines)
        output = io.BytesIO()
        document.save(output)
        with zipfile.ZipFile(io.BytesIO(output.getvalue())) as archive:
            root = etree.fromstring(archive.read("word/document.xml"))
        self.assertEqual(len(root.findall('.//m:oMath', M)), sum(map(len, self.formulas.values())))
        for tag in ["rad", "f", "sSub", "sSup"]:
            self.assertTrue(root.findall('.//m:'+tag, M), tag)
        text = "".join(root.xpath('//m:t/text()', namespaces=M))
        self.assertIn("узла", text)
        self.assertIn("0,5", text)

    def test_derivatives_and_whole_denominators_keep_their_meaning(self):
        samples = render_formulas([
            'dh_в,i/dQ', 'dh_i/dQ_i',
            'C = Σ(|Q_i|·C_i)/Σ|Q_i|',
            'o = (Σ_(i < k)Lᵢ + clamp(d; 0; Lₖ))/ΣᵢLᵢ',
            'δ = 100·|ΔQ|/max(|Q_эталон|; 1)',
        ])
        ns = {'m':'http://www.w3.org/1998/Math/MathML'}
        def fractions(source):
            root = etree.fromstring(samples[source][0]['mathml'].encode())
            return root.findall('.//m:mfrac', ns)
        def text(node):
            return ''.join(''.join(node.itertext()).split())
        for source, denominator in [('dh_в,i/dQ','dQ'),('dh_i/dQ_i','dQi')]:
            self.assertEqual(text(fractions(source)[0][1]), denominator)
        fraction = fractions('C = Σ(|Q_i|·C_i)/Σ|Q_i|')[0]
        self.assertIn('∑', text(fraction[0]))
        self.assertEqual(text(fraction[1]), '∑|Qi|')
        self.assertEqual(text(fractions('o = (Σ_(i < k)Lᵢ + clamp(d; 0; Lₖ))/ΣᵢLᵢ')[0][1]), '∑iLi')
        self.assertEqual(text(fractions('δ = 100·|ΔQ|/max(|Q_эталон|; 1)')[0][1]), 'max(|Qэталон|;1)')

    def test_inline_annotations_keep_all_prose_and_complete_units(self):
        annotations, symbols = reference_annotations(self.document)
        for reference in self.document.references:
            parts = annotations.get(reference.description, [{'text': reference.description}])
            self.assertEqual(''.join(p.get('text', p.get('math', '')) for p in parts), reference.description)
        ns = {'m':'http://www.w3.org/1998/Math/MathML', 's':'http://www.w3.org/2000/svg'}
        unit = symbols['даПа·с²/м⁶'][0]
        mathml = etree.fromstring(unit['mathml'].encode())
        svg = etree.fromstring(unit['svg'].encode())
        self.assertEqual(len(mathml.findall('.//m:mtext', ns)), 3)
        self.assertEqual(len(svg.xpath('//*[@data-mml-node="mtext"]')), 3)
        self.assertTrue(svg.xpath('//*[@data-c="36"]'))
        self.assertFalse(mathml.findall('.//m:mfrac', ns))
        self.assertEqual([p.get('math') for p in inline_parts('R_i — сопротивление, даПа·с²/м⁶.') if 'math' in p], ['R_i', 'даПа·с²/м⁶'])
        self.assertEqual(inline_parts('OZDistortion/GeolocationScale'), [{'text':'OZDistortion/GeolocationScale'}])

    def test_text_labels_use_one_size_regardless_of_case_or_spelling(self):
        ns = {'m': 'http://www.w3.org/1998/Math/MathML'}
        for inline in (False, True):
            line = render_formulas(['α_кн = α_СИ/10'], inline=inline)['α_кн = α_СИ/10'][0]
            root = etree.fromstring(line['mathml'].encode())
            indices = root.findall('.//m:msub', ns)
            self.assertEqual([''.join(index[0].itertext()) for index in indices], ['α', 'α'])
            labels = root.findall('.//m:mtext', ns)
            self.assertEqual([''.join(label.itertext()) for label in labels], ['кн', 'СИ'])
            for label in labels:
                self.assertEqual(label.get('mathsize'), '75%')
            for index in indices:
                self.assertGreater(float(index.get('subscriptshift').removesuffix('em')), 0.15)
            self.assertIn('10', [number.text for number in root.findall('.//m:mn', ns)])
            if not inline:
                self.assertEqual(root.find('.//m:mfrac/m:mn', ns).text, '10')
        for source in ('Q_i', 'R_1'):
            root = etree.fromstring(render_formulas([source])[source][0]['mathml'].encode())
            self.assertFalse(root.xpath('//*[@mathsize or @subscriptshift]'))

        sources = ['R_даПа', 'h_Па', 'L_расч', 'L_заданная', 'Q_(i,нов)',
                   'p_("otherLabel")', 'X^(режим)', 'max_вентиляторы(Q_в + 1)']
        for inline in (False, True):
            for source, lines in render_formulas(sources, inline=inline).items():
                root = etree.fromstring(lines[0]['mathml'].encode())
                labels = root.findall('.//m:mtext', ns)
                self.assertTrue(labels, source)
                for label in labels:
                    self.assertEqual(label.get('mathsize'), '75%', source)

    def test_every_text_index_in_real_content_uses_the_shared_rule(self):
        for source, lines in self.formulas.items():
            for line in lines:
                root = etree.fromstring(line['mathml'].encode())
                for label in root.xpath('//*[local-name()="mtext"]'):
                    is_index = any(etree.QName(parent).localname in {
                        'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover'
                    } and parent.index(child) > 0
                        for parent, child in zip(label.iterancestors(), [label, *label.iterancestors()]))
                    if is_index and any(c.isalpha() for c in ''.join(label.itertext())):
                        self.assertEqual(label.get('mathsize'), '75%', source)

    def test_inline_word_and_pdf_wrap_with_native_equations_and_vectors(self):
        from docx import Document
        from reportlab.platypus import SimpleDocTemplate
        from reportlab.lib.styles import ParagraphStyle
        source = 'R_i — сопротивление отдельной ветви, даПа·с²/м⁶; R_экв — эквивалентное сопротивление, даПа·с²/м⁶.'
        parts = inline_parts(source)
        symbols = render_formulas((p['math'] for p in parts if 'math' in p), inline=True)
        document = Document()
        append_word_text(document, parts, symbols)
        root = document._element
        self.assertEqual(len(root.findall('.//m:oMath', M)), 4)
        self.assertTrue(root.findall('.//m:sSub', M))
        self.assertTrue(root.findall('.//m:sSup', M))
        style = ParagraphStyle('inline-proof', fontName='Helvetica', fontSize=10.5, leading=16)
        output = io.BytesIO()
        paragraph = pdf_reference_text(inline_parts((source+' ')*10), symbols, style)
        SimpleDocTemplate(output, pagesize=(220, 260), leftMargin=20, rightMargin=20, topMargin=20, bottomMargin=20).build([paragraph])
        self.assertTrue(output.getvalue().startswith(b'%PDF'))

    def test_pdf_vectors_fit_page(self):
        for source, lines in self.formulas.items():
            drawings = list(pdf_formula(lines, 499))
            self.assertEqual(len(lines), len(drawings))
            for drawing in drawings:
                self.assertGreater(drawing.width, 0)
                self.assertLessEqual(drawing.width, 499.01)
                self.assertGreater(drawing.height, 0)

    def test_offline_html_contains_the_same_formula_svg(self):
        article = next(a.id for s in self.document.sections for a in s.articles if a.id == "reference-parameters")
        selected = exports.selected(self.document, articles=article)
        html = exports.export_html(selected, Path('/app/web')).decode()
        payload = html.split('window.__VENTGR_OFFLINE__=', 1)[1].split(';</script>', 1)[0]
        data = json.loads(payload)["data"]
        self.assertTrue(data["math_formulas"])
        for source, lines in data["math_formulas"].items():
            self.assertEqual(lines, self.formulas[source])
        self.assertNotIn('<script src=', html)
        self.assertNotIn('<link rel="stylesheet"', html)

if __name__ == '__main__':
    unittest.main()
