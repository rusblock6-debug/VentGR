"""Offline MathJax SVG and native Word equations from the same notation."""
import io
import json
import re
import subprocess
import threading
from collections import OrderedDict
from pathlib import Path
from lxml import etree

_RENDERER = Path(__file__).resolve().parents[2] / "math" / "render.cjs"
_lock = threading.Lock()
_cache = OrderedDict()

def render_formulas(sources, *, inline=False):
    sources = list(dict.fromkeys(source for source in sources if source))
    with _lock:
        missing = [source for source in sources if (source, inline) not in _cache]
        if missing:
            process = subprocess.run(
                ["node", "--max-old-space-size=128", str(_RENDERER)],
                input=json.dumps({"sources": missing, "inline": inline}), text=True, capture_output=True,
                check=True, timeout=60,
            )
            rendered = json.loads(process.stdout)
            for source, lines in rendered.items():
                for line in lines:
                    root = etree.fromstring(line["svg"].encode(), etree.XMLParser(resolve_entities=False, no_network=True))
                    for element in root.iter():
                        if etree.QName(element).localname not in {"svg", "g", "path", "rect", "line", "circle", "ellipse", "polygon", "polyline", "text", "tspan", "defs", "clipPath", "use"}:
                            raise ValueError("Unsupported formula SVG element")
                        for key, value in list(element.attrib.items()):
                            name = etree.QName(key).localname.lower()
                            if name.startswith("on") or "url(" in value.lower() or (name == "href" and not value.startswith("#")):
                                raise ValueError("External or active formula SVG")
                    line["svg"] = etree.tostring(root, encoding="unicode")
                _cache[source, inline] = lines
        result = {source: _cache[source, inline] for source in sources}
        for source in sources:
            _cache.move_to_end((source, inline))
        while len(_cache) > 512:
            _cache.popitem(last=False)
        return result

# Mathematical tokens only; prose and its original punctuation stay ordinary text.
_INDEX = r'(?:_\([^()]*\)|_[\w]+(?:,[\w]+)?|[₀₁₂₃₄₅₆₇₈₉ᵢⱼₖ]+(?:,[А-Яа-яЁё]+)?)'
_POWER = r'(?:\^\([^()]*\)|\^[−\-+\d,]+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ᵀ]+)'
_UNIT = r'(?:даПа|Па|Н|кг|мм|м|с|мин|ч|рад|об|°C|%)'
_UNIT_FACTOR = _UNIT + r'(?:' + _POWER + r')?'
_UNIT_EXPRESSION = _UNIT_FACTOR + r'(?:[·/]\(?(?:√)?' + _UNIT_FACTOR + r'(?:[·/](?:√)?' + _UNIT_FACTOR + r')*\)?)*'
_SYMBOL = r'(?:Δ?[A-Za-zα-ωΑ-Ωℓ])(?:' + _INDEX + r'|' + _POWER + r')*(?:\([0-9⁺⁻+−.,]+\))?'
_INLINE = re.compile(r'(?<![\w])(?:' + _UNIT_EXPRESSION + '|' + _SYMBOL + r'|sign|round)(?![\w])')

def inline_parts(text):
    parts = []
    start = 0
    for match in _INLINE.finditer(text):
        if match.start() > start:
            parts.append({"text": text[start:match.start()]})
        parts.append({"math": match.group()})
        start = match.end()
    if start < len(text):
        parts.append({"text": text[start:]})
    return parts

def reference_annotations(documentation):
    texts = set()
    for reference in documentation.references:
        texts.update(filter(None, [reference.description, reference.symbol, reference.unit, reference.influence,
                                  *(item.text for item in reference.impact)]))
        texts.update(filter(None, re.split(r';\s*', reference.description)))
    annotations = {text: inline_parts(text) for text in sorted(texts)}
    annotations = {text: parts for text, parts in annotations.items() if any('math' in part for part in parts)}
    symbols = render_formulas((part['math'] for parts in annotations.values() for part in parts if 'math' in part), inline=True)
    return annotations, symbols

def document_data(documentation):
    data = documentation.model_dump(mode="json")
    data["math_formulas"] = render_formulas(r.formula for r in documentation.references)
    data["math_annotations"], data["math_inline"] = reference_annotations(documentation)
    return data

def word_equation(line, *, bold=False):
    import mathml2omml
    from docx.oxml import parse_xml
    equation = mathml2omml.convert(line["mathml"])
    equation = equation.replace('<m:oMath>', '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">', 1)
    root = parse_xml(equation)
    if bold:
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn
        for run in root.iter(qn('m:r')):
            properties = run.find(qn('m:rPr'))
            if properties is None:
                properties = OxmlElement('m:rPr')
                run.insert(0, properties)
            if properties.find(qn('m:nor')) is None:
                style = properties.find(qn('m:sty'))
                if style is None:
                    style = OxmlElement('m:sty')
                    properties.append(style)
                style.set(qn('m:val'), 'b' if style.get(qn('m:val')) in {'p', 'b'} else 'bi')
            word_properties = OxmlElement('w:rPr')
            word_properties.append(OxmlElement('w:b'))
            run.insert(1, word_properties)
    return root

def append_word_formula(doc, lines):
    from docx.shared import Pt
    for line in lines:
        paragraph = doc.add_paragraph()
        paragraph.paragraph_format.line_spacing = 1.15
        paragraph.paragraph_format.space_before = Pt(4)
        paragraph.paragraph_format.space_after = Pt(8)
        paragraph._p.append(word_equation(line))

def append_word_text(doc, parts, symbols):
    paragraph = doc.add_paragraph()
    for part in parts:
        if 'math' in part:
            paragraph._p.append(word_equation(symbols[part['math']][0], bold=True))
        else:
            paragraph.add_run(part['text'])
    return paragraph

def pdf_formula(lines, max_width):
    from svglib.svglib import svg2rlg
    for line in lines:
        # All glyphs are paths: PDF needs neither a math font nor rasterization.
        svg = line["svg"].replace("currentColor", "#4f525d")
        drawing = svg2rlg(io.BytesIO(svg.encode()))
        scale = min(1, max_width / drawing.width)
        drawing.scale(scale, scale)
        drawing.width *= scale
        drawing.height *= scale
        drawing.hAlign = "LEFT"
        yield drawing

def pdf_reference_text(parts, symbols, style):
    """Use Paragraph's native image metrics for wrapping, then paint SVG paths."""
    import base64
    import html
    from PIL import Image
    from reportlab.platypus import Paragraph
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics import renderPDF
    class VectorParagraph(Paragraph):
        def draw(self):
            canvas = self.canv
            original = canvas.drawImage
            def draw_image(image, x, y, width=None, height=None, **options):
                if not isinstance(image, Drawing):
                    return original(image, x, y, width, height, **options)
                canvas.saveState()
                try:
                    canvas.translate(x, y)
                    canvas.scale(width / image.width, height / image.height)
                    renderPDF.draw(image, canvas, 0, 0)
                finally:
                    canvas.restoreState()
            canvas.drawImage = draw_image
            try:
                super().draw()
            finally:
                canvas.drawImage = original
    pixel = io.BytesIO()
    Image.new('RGBA', (1, 1), (0, 0, 0, 0)).save(pixel, format='PNG')
    placeholder = 'data:image/png;base64,' + base64.b64encode(pixel.getvalue()).decode()
    fragments, drawings = [], []
    for part in parts:
        if 'text' in part:
            fragments.append(html.escape(part['text']).replace('\n', '<br/>'))
            continue
        line = symbols[part['math']][0]
        width = line['width'] * style.fontSize / 16
        height = line['height'] * style.fontSize / 16
        baseline = -line['depth'] * style.fontSize / 16
        fragments.append(f'<img src="{placeholder}" width="{width}" height="{height}" valign="{baseline}"/>')
        drawings.append(next(pdf_formula([line], 10000)))
    paragraph = VectorParagraph(''.join(fragments), style)
    images = [frag.cbDefn for frag in paragraph.frags if getattr(getattr(frag, 'cbDefn', None), 'kind', '') == 'img']
    for image, drawing in zip(images, drawings):
        image.image = drawing
    return paragraph
