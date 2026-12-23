"""Exports and safe previews from the same authorized content snapshot."""
import base64
import csv
import html
import io
import json
import re
import threading
import zipfile
from datetime import date
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit
from fastapi import HTTPException
from . import storage
from .math_render import document_data, render_formulas, append_word_formula, pdf_formula, reference_annotations, append_word_text, pdf_reference_text
from .content_blocks import appendices, blocks, inline_runs

_export_lock = threading.Lock()
_job_lock = threading.RLock()
_page_count_lock = threading.Lock()

def _one_job(function, lock):
    @wraps(function)
    def run(*args, **kwargs):
        if not lock.acquire(blocking=False):
            raise HTTPException(429, "Выполняется обработка другого файла. Повторите запрос")
        try:
            return function(*args, **kwargs)
        finally:
            lock.release()
    return run

def one_job(function):
    return _one_job(function, _job_lock)

def page_count_job(function):
    return _one_job(function, _page_count_lock)

def selected(documentation, section="", articles=""):
    result = documentation.model_copy(deep=True)
    ids = set(filter(None, articles.split(",")))
    available = {a.id for s in result.sections for a in s.articles}
    group = next((group for group in result.section_groups if group.id == section), None)
    sections = set(group.sections if group else [section])
    if ids - available or (section and not sections <= {s.id for s in result.sections}):
        raise HTTPException(404)
    if section:
        result.sections = [s for s in result.sections if s.id in sections]
    if ids:
        for s in result.sections:
            s.articles = [a for a in s.articles if a.id in ids]
        result.sections = [s for s in result.sections if s.articles]
    if not result.sections:
        raise HTTPException(404)
    section_ids = {s.id for s in result.sections}
    for group in result.section_groups:
        group.sections = [key for key in group.sections if key in section_ids]
    result.section_groups = [group for group in result.section_groups if group.sections]
    ids = {a.id for s in result.sections for a in s.articles}
    for s in result.sections:
        group_ids = {a.navigation_group for a in s.articles}
        s.navigation_groups = [group for group in s.navigation_groups if group.id in group_ids]
        for a in s.articles:
            a.links = [k for k in a.links if k in ids]
    for collection in (result.references, result.catalog):
        for item in collection:
            item.links = [k for k in item.links if k in ids]
    for change in result.changelog:
        change.articles = [k for k in change.articles if k in ids]
        change.highlights = {key:value for key,value in change.highlights.items() if key in ids}
        for group in change.changes:
            group.articles = [key for key in group.articles if key in ids]
            if section or articles:group.removed = []
        change.changes = [group for group in change.changes if group.articles or group.removed]
    if section or articles:
        result.documents = []
        text = json.dumps([a.model_dump(mode="json") for s in result.sections for a in s.articles], ensure_ascii=False).casefold()
        result.terms = [t for t in result.terms if t.term.casefold() in text]
        from .schema import steps_in
        reference_ids={key for s in result.sections for a in s.articles for node in [a,*steps_in(a)] for key in node.reference_ids}
        result.references = [r for r in result.references if r.links or r.id in reference_ids]
        result.catalog = [c for c in result.catalog if c.links]
        cat_ids = {c.id for c in result.catalog}
        for item in result.catalog:
            item.related = [k for k in item.related if k in cat_ids]
        result.changelog = [c for c in result.changelog if c.articles or c.changes]
    return result

def check_archive(raw):
    try:
        archive = zipfile.ZipFile(io.BytesIO(raw))
        entries = archive.infolist()
        if len(entries) > 4000 or sum(i.file_size for i in entries) > 64 * 1024 * 1024:
            raise HTTPException(413, "Слишком большой распакованный документ")
        if any(i.flag_bits & 1 for i in entries):
            raise HTTPException(422, "Зашифрованные документы не поддерживаются")
        return archive
    except zipfile.BadZipFile as error:
        raise HTTPException(422, "Повреждённый документ") from error

def validate_upload(raw, suffix):
    if suffix in {".docx", ".xlsx"}:
        with check_archive(raw) as z:
            expected = "word/document.xml" if suffix == ".docx" else "xl/workbook.xml"
            if expected not in z.namelist():
                raise HTTPException(422, "Неверный формат документа")
    elif suffix in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
        from PIL import Image
        try:
            with Image.open(io.BytesIO(raw)) as image:
                if image.width * image.height > 30000000:
                    raise HTTPException(413)
                image.verify()
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            raise HTTPException(422, "Неверное изображение") from error
    elif suffix == ".pdf" and not raw.startswith(b"%PDF-"):
        raise HTTPException(422, "Неверный PDF")
    elif suffix == ".mp4" and b"ftyp" not in raw[:64]:
        raise HTTPException(422, "Неверный MP4")
    elif suffix == ".webm" and not raw.startswith(b"\x1aE\xdf\xa3"):
        raise HTTPException(422, "Неверный WebM")
    elif suffix in {".txt", ".csv"}:
        try:
            raw.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise HTTPException(422, "Текстовый файл должен иметь кодировку UTF-8") from error

@one_job
def preview_file(path):
    raw = path.read_bytes()
    suffix = path.suffix.lower()
    escape = html.escape
    parts = ['<!doctype html><meta charset="utf-8"><style>body{font:14px Arial;color:#101828;background:white;padding:20px}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #d0d5dd;padding:6px;white-space:pre-wrap}p{white-space:pre-wrap}</style>']
    if suffix == ".docx":
        list_counts = {}
        from docx import Document
        with check_archive(raw):
            pass
        doc = Document(io.BytesIO(raw))
        from docx.oxml.ns import qn
        from docx.table import Table
        from docx.text.paragraph import Paragraph
        count = 0
        for item in doc.element.body:
            count += 1
            if count > 1000:
                parts.append("<p>Предпросмотр ограничен 1000 блоками. Полный текст доступен в исходном файле.</p>")
                break
            if item.tag == qn("w:p"):
                p = Paragraph(item, doc)
                tag = "h2" if p.style and p.style.name.startswith("Heading") else "p"
                content=[]
                numPr=item.find(qn("w:pPr")+"/"+qn("w:numPr"))
                num_id=numPr.find(qn("w:numId")) if numPr is not None else None
                style=p.style.name if p.style else ""
                if num_id is not None or style.startswith("List Number") or style.startswith("List Bullet"):
                    key=num_id.get(qn("w:val")) if num_id is not None else style
                    list_counts[key]=list_counts.get(key,0)+1
                    bullet=style.startswith("List Bullet")
                    if num_id is not None:
                        ns={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                        root=doc.part.numbering_part.element
                        numbers=root.findall("w:num",ns)
                        number=next((x for x in numbers if x.get(qn("w:numId"))==key),None)
                        abstract=number.find(qn("w:abstractNumId")) if number is not None else None
                        if abstract is not None:
                            definition=next((x for x in root.findall("w:abstractNum",ns) if x.get(qn("w:abstractNumId"))==abstract.get(qn("w:val"))),None)
                            fmt=definition.find("w:lvl/w:numFmt",ns) if definition is not None else None
                            if fmt is not None:bullet=fmt.get(qn("w:val"))=="bullet"
                    content.append("• " if bullet else str(list_counts[key])+". ")
                for run in item.iter(qn("w:r")):
                    text="".join(node.text or "" for node in run.iter(qn("w:t")))
                    value=escape(text)
                    props=run.find(qn("w:rPr"))
                    if props is not None:
                        if props.find(qn("w:b")) is not None:value="<strong>"+value+"</strong>"
                        if props.find(qn("w:i")) is not None:value="<em>"+value+"</em>"
                    content.append(value)
                    for blip in run.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}blip"):
                        key=blip.get(qn("r:embed"))
                        part=doc.part.related_parts.get(key)
                        if part is not None:
                            try:
                                from PIL import Image
                                with Image.open(io.BytesIO(part.blob)) as image:
                                    if image.width*image.height>30000000:raise ValueError()
                                    png=io.BytesIO();image.save(png,format="PNG")
                                content.append('<img alt="" style="max-width:100%;height:auto" src="data:image/png;base64,'+base64.b64encode(png.getvalue()).decode()+'">')
                            except (OSError,ValueError,Image.DecompressionBombError):
                                content.append("<span>Изображение недоступно в предпросмотре.</span>")
                parts.append("<"+tag+">"+"".join(content)+"</"+tag+">")
            elif item.tag == qn("w:tbl"):
                table = Table(item, doc)
                parts.append("<table>")
                for row in table.rows[:200]:
                    parts.append("<tr>"+"".join("<td>"+escape(c.text)+"</td>" for c in row.cells[:20])+"</tr>")
                parts.append("</table>")
    elif suffix == ".xlsx":
        from openpyxl import load_workbook
        with check_archive(raw):
            pass
        workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook.worksheets[:20]:
                parts.append("<h2>"+escape(sheet.title)+"</h2><table>")
                for row in sheet.iter_rows(max_row=min(sheet.max_row or 200, 200), max_col=min(sheet.max_column or 20, 20), values_only=True):
                    parts.append("<tr>"+"".join("<td>"+escape("" if v is None else str(v))+"</td>" for v in row)+"</tr>")
                parts.append("</table>")
            parts.append("<p>Предпросмотр: до 20 листов, 200 строк и 20 столбцов на лист. Полный состав доступен в исходном файле.</p>")
        finally:
            workbook.close()
    elif suffix == ".csv":
        parts.append("<table>")
        for i, row in enumerate(csv.reader(io.StringIO(raw.decode("utf-8-sig")))):
            if i >= 200:
                break
            parts.append("<tr>"+"".join("<td>"+escape(v)+"</td>" for v in row[:20])+"</tr>")
        parts.append("</table><p>Предпросмотр: до 200 строк и 20 столбцов.</p>")
    elif suffix == ".txt":
        parts.append("<pre>"+escape(raw.decode("utf-8-sig")[:200000])+"</pre>")
    else:
        raise HTTPException(415)
    return "".join(parts)

def selection_title(documentation, section):
    articles = [article for item in documentation.sections for article in item.articles]
    if len(articles) == 1:
        return articles[0].title
    group = next((group for group in documentation.section_groups if group.id == section), None)
    if group:
        return group.title
    if len(documentation.sections) == 1:
        return documentation.sections[0].title
    return None


def export_filename(documentation, section="", articles=""):
    if articles:
        titles = [article.title for item in documentation.sections for article in item.articles]
    elif section:
        title = selection_title(documentation, section)
        titles = [title] if title else [item.title for item in documentation.sections]
    else:
        titles = [documentation.title]

    names = []
    for title in titles:
        clean = re.sub(r"[^a-zа-яё0-9\s_-]", "", title, flags=re.IGNORECASE)
        names.append(re.sub(r"\s+", "_", clean).strip("_-") or "Документ")
    filename = "_и_".join(names)
    if len(filename) <= 100:
        return filename
    suffix = f"_и_ещё_{len(names) - 1}" if len(names) > 1 else ""
    return names[0][:100 - len(suffix)].rstrip("_-") + suffix


def export_docx(documentation, *, selection_title=None):
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor, Mm
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from PIL import Image
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Mm(210), Mm(297)
    page.top_margin, page.bottom_margin = Mm(21), Mm(19)
    page.left_margin = page.right_margin = Mm(17)
    doc.styles["Normal"].font.name = "Arial"
    doc.styles["Normal"].font.size = Pt(10.5)
    doc.styles["Normal"].font.color.rgb = RGBColor.from_string("4F525D")
    doc.styles["Normal"].paragraph_format.line_spacing = 1.5
    doc.styles["Normal"].paragraph_format.space_after = Pt(7)
    doc.styles["Normal"].paragraph_format.widow_control = True
    for name in ("Title", "Heading 1", "Heading 2", "Heading 3", "Heading 4", "Heading 5", "Heading 6"):
        doc.styles[name].font.name = "Arial"
        doc.styles[name].font.color.rgb = RGBColor(0x10, 0x18, 0x28)
        doc.styles[name].font.bold = True
        doc.styles[name].paragraph_format.keep_with_next = True
        doc.styles[name].paragraph_format.keep_together = True
    for name, size in (("Title",28),("Heading 1",20),("Heading 2",16),("Heading 3",12),("Heading 4",11),("Heading 5",11),("Heading 6",11)):
        doc.styles[name].font.size = Pt(size)
        doc.styles[name].paragraph_format.space_before = Pt(14)
        doc.styles[name].paragraph_format.space_after = Pt(8)
    for border in doc.styles["Title"].element.xpath("./w:pPr/w:pBdr"):
        border.getparent().remove(border)
    doc.styles["Caption"].font.name = "Arial"
    doc.styles["Caption"].font.size = Pt(9)
    doc.styles["Caption"].font.italic = False
    doc.styles["Caption"].font.color.rgb = RGBColor.from_string("4F525D")
    doc.styles["Caption"].paragraph_format.keep_together = True
    footer = page.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer.add_run("Стр. ")
    field=OxmlElement("w:fldSimple");field.set(qn("w:instr"),"PAGE");footer._p.append(field)
    for run in footer.runs:run.font.size=Pt(8)
    def rule(paragraph):
        borders=OxmlElement("w:pBdr");border=OxmlElement("w:bottom")
        for key,value in (("val","single"),("sz","12"),("space","6"),("color","FF6F31")):border.set(qn("w:"+key),value)
        borders.append(border);paragraph._p.get_or_add_pPr().append(borders)
    def rich(paragraph, value):
        for text, bold, red in inline_runs(value):
            run=paragraph.add_run(text);run.bold=bold
            if red:run.font.color.rgb=RGBColor.from_string("B91C1C")
    def add_review_text(value):
        paragraph = doc.add_paragraph()
        rich(paragraph,value)
        return paragraph
    def add_list(items, ordered):
        numbering = doc.part.numbering_part.element
        abstract_id = max([int(n.get(qn("w:abstractNumId"))) for n in numbering.findall(qn("w:abstractNum"))]+[-1])+1
        abstract = OxmlElement("w:abstractNum"); abstract.set(qn("w:abstractNumId"),str(abstract_id))
        lvl = OxmlElement("w:lvl"); lvl.set(qn("w:ilvl"),"0")
        for tag, val in (("start","1"),("numFmt","decimal" if ordered else "bullet"),("lvlText","%1." if ordered else "•")):
            node=OxmlElement("w:"+tag); node.set(qn("w:val"),val); lvl.append(node)
        if not ordered:
            run_props=OxmlElement("w:rPr");color=OxmlElement("w:color");color.set(qn("w:val"),"FF6F31")
            run_props.append(color);lvl.append(run_props)
        abstract.append(lvl)
        numbering.insert_element_before(abstract, "w:num", "w:numIdMacAtCleanup")
        num=numbering.add_num(abstract_id)
        if ordered:
            num.add_lvlOverride(0).add_startOverride(1)
        for text in items:
            p=doc.add_paragraph(style="List Number" if ordered else "List Bullet");rich(p,text)
            if not ordered:
                p.paragraph_format.left_indent=Pt(36)
                p.paragraph_format.first_line_indent=Pt(-9)
                p.paragraph_format.space_after=Pt(6)
            props=p._p.get_or_add_pPr().get_or_add_numPr()
            props.get_or_add_ilvl().val=0; props.get_or_add_numId().val=num.numId
    def add_document_heading(title, level, *, cover):
        brand = doc.add_paragraph()
        brand.alignment = WD_ALIGN_PARAGRAPH.CENTER
        brand.paragraph_format.keep_with_next = True
        brand.paragraph_format.space_before = Pt(130 if cover else 0)
        name = brand.add_run(documentation.product)
        name.font.size = Pt(12)
        name.font.color.rgb = RGBColor.from_string("FF6F31")
        name.bold = True

        heading = doc.add_heading(title, level)
        heading.alignment = WD_ALIGN_PARAGRAPH.CENTER
        heading.paragraph_format.space_before = Pt(0)
        heading.runs[0].font.size = Pt(28)
        if documentation.description:
            description = doc.add_paragraph(documentation.description)
            description.alignment = WD_ALIGN_PARAGRAPH.CENTER
            description.paragraph_format.keep_with_next = True
            description.runs[0].font.size = Pt(12)

        metadata = doc.add_paragraph()
        metadata.alignment = WD_ALIGN_PARAGRAPH.CENTER
        metadata.paragraph_format.keep_with_next = not cover
        run = metadata.add_run(
            f"Сформировано: {date.today():%d.%m.%Y} | {documentation.version} | {documentation.updated}"
        )
        run.font.size = Pt(10)
        run.font.color.rgb = RGBColor.from_string("51585F")

    compact=sum(len(s.articles) for s in documentation.sections)==1
    compact_section=selection_title is not None and len(documentation.sections)==1
    if not compact and not compact_section:
        add_document_heading(selection_title or documentation.title, 0, cover=True)
    for text in documentation.introduction:
        doc.add_paragraph(text)
    for section in documentation.sections:
        if not compact:
            if compact_section:
                add_document_heading(section.title, 1, cover=False)
            else:
                heading=doc.add_heading(section.title, 1);heading.paragraph_format.page_break_before=True;rule(heading)
        for article in section.articles:
            if compact:
                add_document_heading(article.title, 1, cover=False)
            else:
                heading=doc.add_heading(article.title, 2);rule(heading)
            if article.description:
                doc.add_paragraph(article.description)
            for kind, value in blocks(article,styled=True):
                if kind=="text":add_review_text(value)
                elif kind in {"warning","note"}:
                    paragraph=add_review_text(value)
                    paragraph.paragraph_format.keep_together=True
                    paragraph.paragraph_format.left_indent=Pt(12)
                    props=paragraph._p.get_or_add_pPr()
                    shade=OxmlElement("w:shd");shade.set(qn("w:fill"),"F3F4F6");props.append(shade)
                    borders=OxmlElement("w:pBdr");border=OxmlElement("w:left")
                    for key,text in (("val","single"),("sz","16"),("space","8"),("color","FF6F31")):border.set(qn("w:"+key),text)
                    borders.append(border);props.append(borders)
                elif kind=="step":
                    number=re.match(r"[\d.]+",value).group()
                    doc.add_heading(value,min(6,2+number.count(".")))
                elif kind=="list":add_list(*value)
                elif kind=="table":
                    table=doc.add_table(rows=1, cols=len(value.columns)); table.style="Table Grid"
                    table.alignment=WD_TABLE_ALIGNMENT.CENTER
                    table.autofit=False
                    widths=[(page.page_width-page.left_margin-page.right_margin)//len(value.columns)]*len(value.columns)
                    for column,width in zip(table.columns,widths):column.width=width
                    for cell,text in zip(table.rows[0].cells,value.columns):cell.text=text
                    for row in value.rows:
                        for cell,text in zip(table.add_row().cells,row):cell.text=text
                    repeat=OxmlElement("w:tblHeader");table.rows[0]._tr.get_or_add_trPr().append(repeat)
                    for ri,row in enumerate(table.rows):
                        row._tr.get_or_add_trPr().insert_element_before(
                            OxmlElement("w:cantSplit"), "w:tblHeader"
                        )
                        for ci,cell in enumerate(row.cells):
                            cell.width=widths[ci];cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
                            if ri==0:
                                shade=OxmlElement("w:shd");shade.set(qn("w:fill"),"F3F4F6");cell._tc.get_or_add_tcPr().append(shade)
                            for paragraph in cell.paragraphs:
                                text=paragraph.text;paragraph.clear();rich(paragraph,text)
                                paragraph.paragraph_format.space_after=Pt(4)
                                for run in paragraph.runs:run.font.size=Pt(9);run.bold=run.bold or ri==0
                elif kind=="image":
                    path=storage.safe_path(value.preview_src or value.src)
                    with Image.open(path) as image:w,h=image.size
                    factor=min((page.page_width-page.left_margin-page.right_margin)/914400/w,7.3/h,1/96)
                    if path.suffix.lower()==".gif":
                        with Image.open(path) as image:
                            picture=io.BytesIO();image.convert("RGBA").save(picture,format="PNG");picture.seek(0)
                        doc.add_picture(picture,width=Inches(w*factor),height=Inches(h*factor))
                    else:doc.add_picture(str(path),width=Inches(w*factor),height=Inches(h*factor))
                    picture=doc.paragraphs[-1];picture.alignment=WD_ALIGN_PARAGRAPH.CENTER;picture.paragraph_format.keep_with_next=True
                    caption=doc.add_paragraph(value.caption,"Caption");caption.alignment=WD_ALIGN_PARAGRAPH.CENTER
    formulas = render_formulas(r.formula for r in documentation.references)
    annotations, symbols = reference_annotations(documentation)
    for title, entries in appendices(documentation, included_guides_only=True):
        doc.add_heading(title,1)
        for heading,texts in entries:
            doc.add_heading(heading,2)
            for text in texts:
                if text in formulas:
                    append_word_formula(doc, formulas[text])
                elif text in annotations:
                    append_word_text(doc, annotations[text], symbols)
                elif text:doc.add_paragraph(text)
    output=io.BytesIO();doc.save(output);return output.getvalue()

def export_pdf(documentation, *, count_pages=False):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle, Image, PageBreak, HRFlowable, KeepTogether
    from reportlab.platypus.tableofcontents import TableOfContents
    fonts = Path("/usr/share/fonts/truetype/liberation2")
    if not (fonts / "LiberationSans-Regular.ttf").is_file():
        fonts = Path("/usr/share/fonts/truetype/liberation")
    with _export_lock:
        if "Ventgr" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont("Ventgr", str(fonts / "LiberationSans-Regular.ttf")))
            pdfmetrics.registerFont(TTFont("VentgrBold", str(fonts / "LiberationSans-Bold.ttf")))
            pdfmetrics.registerFontFamily("Ventgr", normal="Ventgr", bold="VentgrBold", italic="Ventgr", boldItalic="VentgrBold")
        styles = getSampleStyleSheet()
        for style in styles.byName.values():
            style.fontName = "Ventgr"
            style.fontSize = 10.5
            style.leading = 15.75
            style.textColor = colors.HexColor("#4f525d")
            style.spaceAfter = 7
        for name in ("Title", "Heading1", "Heading2"):
            styles[name].fontName = "VentgrBold"
            styles[name].fontSize = {"Title":22, "Heading1":16, "Heading2":13}[name]
            styles[name].leading = styles[name].fontSize + 5
        for name in ("Heading1", "Heading2", "Heading3", "Heading4", "Heading5", "Heading6"):
            styles[name].keepWithNext = True
            styles[name].fontName = "VentgrBold"
            styles[name].textColor=colors.HexColor("#101828")
        styles["Heading3"].fontSize=12
        styles["Heading3"].leading=16.8
        styles.add(ParagraphStyle("Caption",parent=styles["Normal"],fontSize=9,leading=12,alignment=1,spaceAfter=12))
        styles.add(ParagraphStyle("Cover",parent=styles["Title"],fontSize=28,leading=34,alignment=1))
        styles.add(ParagraphStyle("Metadata",parent=styles["Normal"],alignment=1))
        styles.add(ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8, leading=11))
        styles.add(ParagraphStyle("Callout",parent=styles["Normal"],leftIndent=10,rightIndent=8))
        styles.add(ParagraphStyle("ActionBullet",parent=styles["Normal"],leftIndent=36,firstLineIndent=-9))
        def title_rule(thickness):
            rule=HRFlowable(width="100%",thickness=thickness,color=colors.HexColor("#ff6f31"),spaceAfter=12)
            rule.keepWithNext=True
            return rule
        def escape(value):
            result=[]
            for text,bold,red in inline_runs(str(value)):
                text=html.escape(text).replace("\n","<br/>")
                if bold:text="<b>"+text+"</b>"
                if red:text='<font color="#b91c1c">'+text+'</font>'
                result.append(text)
            return "".join(result)
        output = io.BytesIO()
        class PDF(BaseDocTemplate):
            def afterFlowable(self, flowable):
                if hasattr(flowable, "bookmark"):
                    level, key = flowable.bookmark
                    self.canv.bookmarkPage(key)
                    self.canv.addOutlineEntry(flowable.getPlainText(), key, level, False)
                    self.notify("TOCEntry", (level, flowable.getPlainText(), self.page, key))
        def page_number(canvas, doc):
            canvas.setStrokeColor(colors.HexColor("#d0d5dd"))
            canvas.line(doc.leftMargin,16*mm,A4[0]-doc.rightMargin,16*mm)
            canvas.setFont("Ventgr", 9)
            canvas.setFillColor(colors.HexColor("#717681"))
            canvas.drawRightString(A4[0] - doc.rightMargin, 11*mm, "Стр. "+str(doc.page))
        doc = PDF(output, pagesize=A4, leftMargin=48, rightMargin=48, topMargin=60, bottomMargin=54, title=documentation.title, author=documentation.product)
        doc.addPageTemplates(PageTemplate(id="normal", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="body",leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)], onPageEnd=page_number))
        compact=False
        product=escape(documentation.product)
        if documentation.product.startswith("НИР"):
            product='<font color="#ff6f31">НИР</font>'+escape(documentation.product[3:])
        metadata=product+escape(" | "+documentation.version+" | "+str(documentation.updated))
        story = [] if compact else [Spacer(1,150),Paragraph(escape(documentation.title), styles["Cover"]), Spacer(1, 8*mm), Paragraph(metadata, styles["Metadata"])]
        for p in documentation.introduction:
            story += [Spacer(1, 3*mm), Paragraph(escape(p), styles["Normal"])]
        if not compact:story += [PageBreak(), Paragraph("Оглавление", styles["Heading1"])]
        toc = TableOfContents()
        toc.levelStyles = [ParagraphStyle("toc0", fontName="VentgrBold", fontSize=11, leading=16), ParagraphStyle("toc1", fontName="Ventgr", fontSize=10, leading=14, leftIndent=12)]
        if not compact:story += [toc, PageBreak()]
        for section_index,section in enumerate(documentation.sections):
            title = Paragraph(escape(section.title), styles["Heading1"])
            title.bookmark = (0, section.id)
            if not compact:
                if section_index:story.append(PageBreak())
                story += [title,title_rule(2)]
            for article in section.articles:
                title = Paragraph(escape(article.title), styles["Heading1" if compact else "Heading2"])
                title.bookmark = (0 if compact else 1, article.id)
                story += [title,title_rule(1)]
                if article.description:
                    story.append(Paragraph(escape(article.description), styles["Normal"]))
                for kind, value in blocks(article,styled=True):
                    if kind in {"text","step"}:
                        level=min(6,2+re.match(r"[\d.]+",value).group().count(".")) if kind=="step" else 0
                        story.append(Paragraph(escape(value), styles["Heading"+str(level) if level else "Normal"]))
                        if kind != "step":
                            story.append(Spacer(1,2*mm))
                    elif kind in {"warning","note"}:
                        callout=Table([[Paragraph(escape(value),styles["Callout"])]],colWidths=[doc.width],splitInRow=1)
                        callout.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),colors.HexColor("#f3f4f6")),("LINEBEFORE",(0,0),(0,-1),2,colors.HexColor("#ff6f31")),("TOPPADDING",(0,0),(-1,-1),8),("BOTTOMPADDING",(0,0),(-1,-1),8)]))
                        story += [KeepTogether([callout]),Spacer(1,8)]
                    elif kind=="list":
                        items,ordered=value
                        for i,text in enumerate(items):
                            marker=escape(str(i+1)+". ") if ordered else '<font color="#ff6f31">•</font> '
                            story += [Paragraph(marker+escape(text),styles["Normal" if ordered else "ActionBullet"]),Spacer(1,2*mm if ordered else 6)]
                    elif kind=="table":
                        rows=[[Paragraph(escape(cell),styles["Cell"]) for cell in row] for row in [value.columns,*value.rows]]
                        table=Table(rows,colWidths=[doc.width/len(value.columns)]*len(value.columns),repeatRows=1,hAlign="LEFT",splitInRow=1)
                        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.HexColor("#f3f4f6")),("GRID",(0,0),(-1,-1),.4,colors.HexColor("#d0d5dd")),("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),6),("RIGHTPADDING",(0,0),(-1,-1),6)]))
                        story += [Spacer(1,3*mm),table,Spacer(1,3*mm)]
                    elif kind=="image":
                        path=storage.safe_path(value.preview_src or value.src)
                        if path.suffix.lower()==".gif":
                            from PIL import Image as PILImage
                            with PILImage.open(path) as source:
                                picture=io.BytesIO();source.convert("RGBA").save(picture,format="PNG");picture.seek(0)
                            obj=Image(picture)
                        else:obj=Image(str(path), lazy=2)
                        caption=Paragraph(escape(value.caption),styles["Caption"])
                        _,caption_height=caption.wrap(doc.width,doc.height)
                        ratio=min(doc.width/obj.imageWidth,(doc.height-caption_height-30)/obj.imageHeight,1)
                        obj.drawWidth,obj.drawHeight=obj.imageWidth*ratio,obj.imageHeight*ratio
                        obj.hAlign="CENTER"
                        obj.keepWithNext = True
                        gap=Spacer(1,6);gap.keepWithNext=True
                        story += [Spacer(1,4),obj,gap,caption]
        formulas = render_formulas(r.formula for r in documentation.references)
        annotations, symbols = reference_annotations(documentation)
        for appendix_index,(heading,entries) in enumerate(appendices(documentation)):
            title=Paragraph(escape(heading),styles["Heading1"]);title.bookmark=(0,"appendix-"+str(appendix_index));story.append(title)
            for entry_index,(heading,texts) in enumerate(entries):
                title=Paragraph(escape(heading),styles["Heading2"]);title.bookmark=(1,"appendix-"+str(appendix_index)+"-"+str(entry_index));story.append(title)
                for text in texts:
                    if text in formulas:
                        for drawing in pdf_formula(formulas[text], doc.width):
                            story += [Spacer(1,4), drawing, Spacer(1,8)]
                    elif text in annotations:
                        story += [pdf_reference_text(annotations[text], symbols, styles["Normal"]), Spacer(1,2*mm)]
                    elif text:story += [Paragraph(escape(text),styles["Normal"]),Spacer(1,2*mm)]
        doc.multiBuild(story)
        return doc.page if count_pages else output.getvalue()

def export_html(documentation, web_root):
    return b"".join(export_html_chunks(documentation, web_root))

def export_html_chunks(documentation, web_root):
    for section in documentation.sections:
        if any(not a.offline_allowed for a in section.articles):
            raise HTTPException(403, "Автономная выдача выбранного материала запрещена")
    if any(not d.offline_allowed for d in documentation.documents):
        raise HTTPException(403, "Автономная выдача документа запрещена")
    data = document_data(documentation)
    assets = []
    import mimetypes
    previews = {}
    for relative in storage.assets(documentation):
        path = storage.safe_path(relative)
        assets.append((relative, path, mimetypes.guess_type(path.name)[0] or "application/octet-stream"))
    for document in documentation.documents:
        if Path(document.src).suffix in {".csv", ".txt"}:
            previews[document.id] = preview_file(storage.safe_path(document.src))
    source = (web_root / "index.html").read_text()
    def stylesheet(match):
        return "<style>"+(web_root / urlsplit(match[1]).path).read_text()+"</style>"
    def script(match):
        return "<script>"+(web_root / urlsplit(match[1]).path).read_text().replace("</script", "<\\/script")+"</script>"
    source = re.sub(r'<link rel="stylesheet" href="(assets/[^"]+)">', stylesheet, source)
    source = re.sub(r'<script src="(assets/[^"]+)"></script>', script, source)
    before, marker, after = source.partition("<head>")
    if not marker:
        return iter([source.encode()])
    def write_json(value):
        encoded = json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
        return encoded.encode()
    def chunks():
        yield before.encode()
        yield b'<head><script>window.__VENTGR_OFFLINE__={"data":'
        yield write_json(data)
        yield b',"media":{'
        for index, (relative, path, mime) in enumerate(assets):
            if index:
                yield b','
            yield write_json(relative)
            yield b':"data:' + mime.encode() + b';base64,'
            with path.open("rb") as asset:
                while chunk := asset.read(48 * 1024):
                    yield base64.b64encode(chunk)
            yield b'"'
        yield b'},"previews":'
        yield write_json(previews)
        yield b'};</script>'
        yield after.encode()
    return chunks()
