"""Exports and safe previews from the same authorized content snapshot."""
import base64
import csv
import html
import io
import json
import re
import threading
import zipfile
from functools import wraps
from pathlib import Path
from fastapi import HTTPException
from . import storage

_export_lock = threading.Lock()
_job_lock = threading.RLock()

def one_job(function):
    @wraps(function)
    def run(*args, **kwargs):
        if not _job_lock.acquire(blocking=False):
            raise HTTPException(429, "Выполняется обработка другого файла. Повторите запрос")
        try:
            return function(*args, **kwargs)
        finally:
            _job_lock.release()
    return run

def selected(documentation, section="", articles=""):
    result = documentation.model_copy(deep=True)
    ids = set(filter(None, articles.split(",")))
    available = {a.id for s in result.sections for a in s.articles}
    if ids - available or (section and section not in {s.id for s in result.sections}):
        raise HTTPException(404)
    if section:
        result.sections = [s for s in result.sections if s.id == section]
    if ids:
        for s in result.sections:
            s.articles = [a for a in s.articles if a.id in ids]
        result.sections = [s for s in result.sections if s.articles]
    if not result.sections:
        raise HTTPException(404)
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

def blocks(article, prefix=""):
    def explicit(values):
        step_index=0
        for block in values:
            if block.type in {"paragraph","warning","note"}:yield "text",block.text
            elif block.type=="list":yield "list",(block.items,block.ordered)
            elif block.step:
                step_index+=1
                yield from step_blocks(block.step,prefix+str(step_index)+".")
            else:yield block.type,getattr(block,block.type)
    def step_blocks(step, number):
        yield "step",number+" "+step.title
        if step.text:yield "text",step.text
        if step.blocks:yield from blocks(step,number)
        else:
            if step.items:yield "list",(step.items,step.ordered)
            for i,child in enumerate(step.steps):yield from step_blocks(child,number+str(i+1)+".")
            for warning in step.warnings:yield "text",warning
            if step.note:yield "text",step.note
            if step.table:yield "table",step.table
            for image in step.images:yield "image",image
            for video in step.videos:yield "video",video
    if article.blocks:
        yield from explicit(article.blocks)
        return
    for text in getattr(article,"paragraphs",[]):yield "text",text
    if article.items:yield "list",(article.items,article.ordered)
    for i,step in enumerate(article.steps):yield from step_blocks(step,prefix+str(i+1)+".")
    for warning in article.warnings:yield "text",warning
    if article.note:yield "text",article.note
    if article.table:yield "table",article.table
    for image in article.images:yield "image",image
    for video in article.videos:yield "video",video

def appendices(documentation):
    # These are data-backed sections, not additional authored product instructions.
    result = []
    if documentation.references:
        result.append(("Справочники", [(r.title, [r.group, r.symbol, r.unit, r.description, r.formula, r.influence, *[x.tag+" "+x.text for x in r.shown_in], *[x.tag+" "+x.text for x in r.impact]]) for r in documentation.references]))
    if documentation.terms:
        result.append(("Термины", [(t.term, [t.definition]) for t in documentation.terms]))
    if documentation.catalog:
        result.append(("Каталог", [(c.title, [c.description]) for c in documentation.catalog]))
    if documentation.documents:
        result.append(("Библиотека документов", [(d.title, [d.category]) for d in documentation.documents]))
    return result

def export_docx(documentation):
    from docx import Document
    from docx.shared import Inches, Pt, RGBColor
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from PIL import Image
    doc = Document()
    doc.styles["Normal"].font.name = "Arial"
    doc.styles["Normal"].font.size = Pt(11)
    for name in ("Title", "Heading 1", "Heading 2", "Heading 3"):
        doc.styles[name].font.name = "Arial"
        doc.styles[name].font.color.rgb = RGBColor(0x10, 0x18, 0x28)
    def add_review_text(value):
        paragraph = doc.add_paragraph()
        for i, part in enumerate(re.split(r"!!([^!]+)!!", value)):
            run = paragraph.add_run(part)
            if i % 2:
                run.font.color.rgb = RGBColor(0xB9, 0x1C, 0x1C)
    def add_list(items, ordered):
        numbering = doc.part.numbering_part.element
        abstract_id = max([int(n.get(qn("w:abstractNumId"))) for n in numbering.findall(qn("w:abstractNum"))]+[-1])+1
        abstract = OxmlElement("w:abstractNum"); abstract.set(qn("w:abstractNumId"),str(abstract_id))
        lvl = OxmlElement("w:lvl"); lvl.set(qn("w:ilvl"),"0")
        for tag, val in (("start","1"),("numFmt","decimal" if ordered else "bullet"),("lvlText","%1." if ordered else "•")):
            node=OxmlElement("w:"+tag); node.set(qn("w:val"),val); lvl.append(node)
        abstract.append(lvl); numbering.append(abstract)
        num=numbering.add_num(abstract_id)
        for text in items:
            p=doc.add_paragraph(text, "List Number" if ordered else "List Bullet")
            props=p._p.get_or_add_pPr().get_or_add_numPr()
            props.get_or_add_ilvl().val=0; props.get_or_add_numId().val=num.numId
    doc.add_heading(documentation.title, 0)
    doc.add_paragraph(documentation.product + " | " + documentation.version + " | " + str(documentation.updated))
    for text in documentation.introduction:
        doc.add_paragraph(text)
    for section in documentation.sections:
        doc.add_heading(section.title, 1)
        for article in section.articles:
            doc.add_heading(article.title, 2)
            if article.description:
                doc.add_paragraph(article.description)
            for kind, value in blocks(article):
                if kind=="text":add_review_text(value)
                elif kind=="step":doc.add_heading(value, 3)
                elif kind=="list":add_list(*value)
                elif kind=="table":
                    table=doc.add_table(rows=1, cols=len(value.columns)); table.style="Table Grid"
                    for cell,text in zip(table.rows[0].cells,value.columns):cell.text=text
                    for row in value.rows:
                        for cell,text in zip(table.add_row().cells,row):cell.text=text
                elif kind=="image":
                    path=storage.safe_path(value.src)
                    with Image.open(path) as image:w,h=image.size
                    factor=min(6/w,8/h)
                    if path.suffix.lower()==".gif":
                        with Image.open(path) as image:
                            picture=io.BytesIO();image.convert("RGBA").save(picture,format="PNG");picture.seek(0)
                        doc.add_picture(picture,width=Inches(w*factor),height=Inches(h*factor))
                    else:doc.add_picture(str(path),width=Inches(w*factor),height=Inches(h*factor))
                    doc.add_paragraph(value.caption,"Caption")
                elif kind=="video":doc.add_paragraph(value.caption+" ("+value.src+")")
    for title, entries in appendices(documentation):
        doc.add_heading(title,1)
        for heading,texts in entries:
            doc.add_heading(heading,2)
            for text in texts:
                if text:doc.add_paragraph(text)
    output=io.BytesIO();doc.save(output);return output.getvalue()

def export_pdf(documentation, *, count_pages=False):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle, Image, PageBreak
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
            style.fontSize = 10
            style.leading = 14
        for name in ("Title", "Heading1", "Heading2"):
            styles[name].fontName = "VentgrBold"
            styles[name].fontSize = {"Title":22, "Heading1":16, "Heading2":13}[name]
            styles[name].leading = styles[name].fontSize + 5
        for name in ("Heading1", "Heading2", "Heading3"):
            styles[name].keepWithNext = True
            styles[name].fontName = "VentgrBold"
        styles.add(ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8, leading=11))
        escape = lambda value: re.sub(r"!!([^!]+)!!", r'<font color="#b91c1c">\1</font>', html.escape(str(value)).replace("\n", "<br/>"))
        output = io.BytesIO()
        class PDF(BaseDocTemplate):
            def afterFlowable(self, flowable):
                if hasattr(flowable, "bookmark"):
                    level, key = flowable.bookmark
                    self.canv.bookmarkPage(key)
                    self.canv.addOutlineEntry(flowable.getPlainText(), key, level, False)
                    self.notify("TOCEntry", (level, flowable.getPlainText(), self.page, key))
        def page_number(canvas, doc):
            canvas.setFont("Ventgr", 9)
            canvas.drawRightString(A4[0] - 18*mm, 12*mm, str(doc.page))
        doc = PDF(output, pagesize=A4, leftMargin=18*mm, rightMargin=18*mm, topMargin=18*mm, bottomMargin=20*mm, title=documentation.title, author=documentation.product)
        doc.addPageTemplates(PageTemplate(id="normal", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="body")], onPage=page_number))
        story = [Paragraph(escape(documentation.title), styles["Title"]), Spacer(1, 8*mm), Paragraph(escape(documentation.product+" | "+documentation.version+" | "+str(documentation.updated)), styles["Normal"])]
        for p in documentation.introduction:
            story += [Spacer(1, 3*mm), Paragraph(escape(p), styles["Normal"])]
        story += [PageBreak(), Paragraph("Оглавление", styles["Heading1"])]
        toc = TableOfContents()
        toc.levelStyles = [ParagraphStyle("toc0", fontName="VentgrBold", fontSize=11, leading=16), ParagraphStyle("toc1", fontName="Ventgr", fontSize=10, leading=14, leftIndent=12)]
        story += [toc, PageBreak()]
        for section in documentation.sections:
            title = Paragraph(escape(section.title), styles["Heading1"])
            title.bookmark = (0, section.id)
            story.append(title)
            for article in section.articles:
                title = Paragraph(escape(article.title), styles["Heading2"])
                title.bookmark = (1, article.id)
                story.append(title)
                if article.description:
                    story.append(Paragraph(escape(article.description), styles["Normal"]))
                for kind, value in blocks(article):
                    if kind in {"text","step"}:
                        story.append(Paragraph(escape(value), styles["Heading3" if kind=="step" else "Normal"]))
                        if kind != "step":
                            story.append(Spacer(1,2*mm))
                    elif kind=="list":
                        items,ordered=value
                        for i,text in enumerate(items):
                            story += [Paragraph(escape((str(i+1)+". " if ordered else "• ")+text),styles["Normal"]),Spacer(1,2*mm)]
                    elif kind=="table":
                        rows=[[Paragraph(escape(cell),styles["Cell"]) for cell in row] for row in [value.columns,*value.rows]]
                        table=Table(rows,colWidths=[doc.width/len(value.columns)]*len(value.columns),repeatRows=1,hAlign="LEFT",splitInRow=1)
                        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.HexColor("#f3f4f6")),("GRID",(0,0),(-1,-1),.4,colors.HexColor("#d0d5dd")),("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),6),("RIGHTPADDING",(0,0),(-1,-1),6)]))
                        story += [Spacer(1,3*mm),table,Spacer(1,3*mm)]
                    elif kind=="image":
                        obj=Image(str(storage.safe_path(value.src)), lazy=2)
                        ratio=min(doc.width/obj.imageWidth,170*mm/obj.imageHeight,1)
                        obj.drawWidth,obj.drawHeight=obj.imageWidth*ratio,obj.imageHeight*ratio
                        obj.keepWithNext = True
                        story += [obj,Paragraph(escape(value.caption),styles["Normal"]),Spacer(1,3*mm)]
                    elif kind=="video":story.append(Paragraph(escape(value.caption+" ("+value.src+")"),styles["Normal"]))
        for appendix_index,(heading,entries) in enumerate(appendices(documentation)):
            title=Paragraph(escape(heading),styles["Heading1"]);title.bookmark=(0,"appendix-"+str(appendix_index));story.append(title)
            for entry_index,(heading,texts) in enumerate(entries):
                title=Paragraph(escape(heading),styles["Heading2"]);title.bookmark=(1,"appendix-"+str(appendix_index)+"-"+str(entry_index));story.append(title)
                for text in texts:
                    if text:story += [Paragraph(escape(text),styles["Normal"]),Spacer(1,2*mm)]
        doc.multiBuild(story)
        return doc.page if count_pages else output.getvalue()

def export_html(documentation, web_root):
    for section in documentation.sections:
        if any(not a.offline_allowed for a in section.articles):
            raise HTTPException(403, "Автономная выдача выбранного материала запрещена")
    if any(not d.offline_allowed for d in documentation.documents):
        raise HTTPException(403, "Автономная выдача документа запрещена")
    data = documentation.model_dump(mode="json")
    assets = []
    total = 0
    import mimetypes
    previews = {}
    for relative in storage.assets(documentation):
        path = storage.safe_path(relative)
        size = path.stat().st_size
        total += size
        if total > 48*1024*1024:
            raise HTTPException(413, "Комплект превышает предел одного HTML-файла")
        assets.append((relative, path, mimetypes.guess_type(path.name)[0] or "application/octet-stream"))
    for document in documentation.documents:
        if Path(document.src).suffix in {".csv", ".txt"}:
            previews[document.id] = preview_file(storage.safe_path(document.src))
    source = (web_root / "index.html").read_text()
    def stylesheet(match):
        return "<style>"+(web_root / match[1]).read_text()+"</style>"
    def script(match):
        return "<script>"+(web_root / match[1]).read_text().replace("</script", "<\\/script")+"</script>"
    source = re.sub(r'<link rel="stylesheet" href="(assets/[^"]+)">', stylesheet, source)
    source = re.sub(r'<script src="(assets/[^"]+)"></script>', script, source)
    before, marker, after = source.partition("<head>")
    if not marker:
        return source.encode()
    output = io.BytesIO()
    def write_json(value):
        encoded = json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
        output.write(encoded.encode())
    output.write(before.encode())
    output.write(b'<head><script>window.__VENTGR_OFFLINE__={"data":')
    write_json(data)
    output.write(b',"media":{')
    for index, (relative, path, mime) in enumerate(assets):
        if index:
            output.write(b',')
        write_json(relative)
        output.write(b':"data:' + mime.encode() + b';base64,')
        with path.open("rb") as asset:
            while chunk := asset.read(48 * 1024):
                output.write(base64.b64encode(chunk))
        output.write(b'"')
    output.write(b'},"previews":')
    write_json(previews)
    output.write(b'};</script>')
    output.write(after.encode())
    return output.getvalue()
