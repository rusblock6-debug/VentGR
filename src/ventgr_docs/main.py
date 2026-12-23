"""Standalone documentation service, authoring, downloads and external access adapter."""
import io
import json
import os
import uuid
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote, urlsplit
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from . import access, exports, storage
from .math_render import document_data

WEB_ROOT = Path(__file__).resolve().parents[2] / "web"
BASE_PATH = os.environ.get("VENTGR_BASE_PATH", "").rstrip("/")
PUBLIC_ORIGIN = os.environ.get("VENTGR_PUBLIC_ORIGIN", "").rstrip("/")
if PUBLIC_ORIGIN:
    origin = urlsplit(PUBLIC_ORIGIN)
    if origin.scheme not in {"http", "https"} or not origin.netloc or origin.username or origin.password or origin.path or origin.query or origin.fragment:
        raise ValueError("Invalid public origin")
import re
if not re.fullmatch(r"(?:/[A-Za-z0-9_-]+)*", BASE_PATH):
    raise ValueError("Invalid base path")

@asynccontextmanager
async def lifespan(app):
    if not storage.ROOT.is_absolute() or not storage.ROOT.is_dir():
        raise RuntimeError("Content directory must exist and be absolute")
    access.author_key()
    yield

app = FastAPI(title="VentGR documentation", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
pages = APIRouter(prefix=BASE_PATH)

@app.middleware("http")
async def response_policy(request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        expected = PUBLIC_ORIGIN or str(request.base_url).rstrip("/")
        if (origin and origin != expected) or (request.cookies.get("ventgr_session") and request.headers.get("x-ventgr-action") != "edit"):
            return JSONResponse({"detail":"Запрос отклонён"}, status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    if "/assets/" not in request.url.path:
        response.headers["Cache-Control"] = "no-store"
    return response

async def read_json(request):
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > storage.MAX_CONTENT:
            raise HTTPException(413)
    try:
        return json.loads(raw)
    except (ValueError, RecursionError) as error:
        raise HTTPException(422, "Неверный JSON") from error

def readable(user):
    doc, rev = storage.load()
    return access.visible(doc, user), rev

@app.get("/healthz")
def health():
    return {"status":"ok"}

@pages.get("/")
def index():
    return FileResponse(WEB_ROOT / "index.html", media_type="text/html")

@pages.get("/data.json")
def content(user=Depends(access.principal)):
    doc, rev = readable(user)
    return JSONResponse(document_data(doc), headers={"ETag":'"'+rev+'"'})

@pages.get("/api/context")
def context(user=Depends(access.principal)):
    return {"subject":user.subject, "authenticated":user.authenticated, "editor":user.editor, "ui_variant":user.variant, "permissions":sorted(user.permissions), "local_authoring":access.LOCAL_AUTHORING, "external_auth":bool(access.PROVIDER)}

@pages.post("/api/session")
async def session(request:Request):
    data = await read_json(request)
    if not isinstance(data, dict):
        raise HTTPException(422, "Ожидается объект JSON")
    if data.get("ticket") and not isinstance(data["ticket"], str):
        raise HTTPException(422, "Неверный билет входа")
    token = access.exchange_ticket(data["ticket"]) if data.get("ticket") else data.get("token", "")
    if not isinstance(token, str) or not token or len(token)>4096:
        raise HTTPException(401)
    from starlette.concurrency import run_in_threadpool
    sid = await run_in_threadpool(access.new_session, token)
    response = JSONResponse({"ok":True})
    response.set_cookie("ventgr_session", sid, max_age=3600, httponly=True, secure=PUBLIC_ORIGIN.startswith("https://") or request.url.scheme=="https", samesite="strict", path=BASE_PATH or "/")
    return response

@pages.delete("/api/session")
def logout(request:Request):
    sid = request.cookies.get("ventgr_session")
    with access._mutex:
        access._sessions.pop(sid, None)
    response = JSONResponse({"ok":True})
    response.delete_cookie("ventgr_session", path=BASE_PATH or "/")
    return response

@pages.post("/api/author-ticket")
def ticket(request:Request, user=Depends(access.principal)):
    access.require_editor(user)
    token = request.headers.get("authorization", "")[7:]
    return {"ticket":access.new_ticket(token), "expires_in":60}

@pages.get("/api/editor")
def editor(user=Depends(access.principal)):
    access.require_editor(user)
    doc, rev = storage.load()
    return JSONResponse({"data":doc.model_dump(mode="json"), "revision":rev, "permissions":sorted(access.CATALOG)})

@pages.put("/api/editor")
async def save(request:Request, user=Depends(access.principal)):
    access.require_editor(user)
    data = await read_json(request)
    from starlette.concurrency import run_in_threadpool
    rev = await run_in_threadpool(storage.save, data, request.headers.get("if-match", ""))
    return {"revision":rev}

@pages.post("/api/editor/validate")
async def validate(request:Request, user=Depends(access.principal)):
    access.require_editor(user)
    data = storage.validate(await read_json(request), files=True)
    return {"ok":True, "articles":sum(len(s.articles) for s in data.sections)}

@pages.post("/api/editor/preview")
async def preview(request:Request, user=Depends(access.principal)):
    access.require_editor(user)
    data = await read_json(request)
    if not isinstance(data, dict) or "data" not in data:
        raise HTTPException(422, "Не переданы материалы")
    model = storage.validate(data["data"], files=True)
    codes = data.get("permissions", [])
    if not isinstance(codes, list) or not all(isinstance(c, str) for c in codes) or set(codes)-access.CATALOG:
        raise HTTPException(422, "Неизвестный код разрешения")
    variant = data.get("ui_variant", "full")
    if variant not in {"full", "mvp"}:
        raise HTTPException(422)
    view = access.Principal("author-preview", set(codes), variant)
    from starlette.concurrency import run_in_threadpool
    return await run_in_threadpool(document_data, access.visible(model, view))

@pages.get("/api/editor/file")
def editor_file(src:str, preview:bool=False, user=Depends(access.principal)):
    access.require_editor(user)
    import re
    if not re.fullmatch(r"documents/[a-z0-9][a-z0-9_-]*\.(pdf|docx|xlsx|csv|txt)",src):
        raise HTTPException(404)
    path=storage.safe_path(src)
    if not path.is_file():raise HTTPException(404)
    if preview and path.suffix in {".docx",".xlsx",".csv",".txt"}:
        return HTMLResponse(exports.preview_file(path),headers={"Content-Security-Policy":"default-src 'none'; img-src data:; style-src 'unsafe-inline'"})
    return FileResponse(path)

@pages.get("/api/editor/documents.zip")
@exports.one_job
def editor_documents_zip(files:str="", user=Depends(access.principal)):
    access.require_editor(user)
    sources=list(dict.fromkeys(filter(None,files.split(","))))
    if not sources or len(sources)>500:
        raise HTTPException(422)
    paths=[]
    for src in sources:
        if not re.fullmatch(r"documents/[a-z0-9][a-z0-9_-]*\.(pdf|docx|xlsx|csv|txt)",src):
            raise HTTPException(404)
        path=storage.safe_path(src)
        if not path.is_file():raise HTTPException(404)
        paths.append(path)
    if sum(path.stat().st_size for path in paths)>48*1024*1024:
        raise HTTPException(413)
    output=io.BytesIO()
    with zipfile.ZipFile(output,"w",zipfile.ZIP_DEFLATED) as archive:
        for path in paths:archive.write(path,path.name)
    return Response(output.getvalue(),media_type="application/zip",headers={"Content-Disposition":"attachment; filename=documents.zip"})

@pages.get("/api/history")
def history(user=Depends(access.principal)):
    access.require_editor(user)
    return storage.history()

@pages.post("/api/history/{revision}")
def restore(revision:str, request:Request, user=Depends(access.principal)):
    access.require_editor(user)
    return {"revision":storage.restore(revision, request.headers.get("if-match", ""))}

@pages.post("/api/files")
async def upload(request:Request, name:str, user=Depends(access.principal)):
    access.require_editor(user)
    suffix = Path(name).suffix.lower()
    if suffix not in {".png",".jpg",".jpeg",".webp",".gif",".mp4",".webm",".pdf",".docx",".xlsx",".csv",".txt"}:
        raise HTTPException(415, "Формат файла не поддерживается")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw)>32*1024*1024:
            raise HTTPException(413, "Предел файла: 32 МиБ")
    if not raw:
        raise HTTPException(422)
    from starlette.concurrency import run_in_threadpool
    await run_in_threadpool(exports.validate_upload, bytes(raw), suffix)
    folder = "documents" if suffix in {".pdf",".docx",".xlsx",".csv",".txt"} else "media"
    relative = folder+"/"+uuid.uuid4().hex+suffix
    target = storage.safe_path(relative)
    target.parent.mkdir(exist_ok=True)
    with target.open("xb") as stream:
        stream.write(raw)
    return {"src":relative}

def authorized_asset(relative, user):
    doc, _ = readable(user)
    if relative not in storage.assets(doc) and not (user.editor and re.fullmatch(r"media/[a-z0-9][a-z0-9_-]*\.(png|jpg|jpeg|webp|gif|mp4|webm)", relative)):
        raise HTTPException(404)
    target = storage.safe_path(relative)
    if not target.is_file():
        raise HTTPException(404)
    return target

@pages.get("/media/{file_path:path}")
def media(file_path:str, user=Depends(access.principal)):
    return FileResponse(authorized_asset("media/"+file_path, user), headers={"Accept-Ranges":"bytes"})

@pages.get("/api/documents/{key}/download")
def document_download(key:str, user=Depends(access.principal)):
    doc, _ = readable(user)
    item = next((d for d in doc.documents if d.id==key), None)
    if not item:
        raise HTTPException(404)
    return FileResponse(authorized_asset(item.src, user), filename=item.title+Path(item.src).suffix)

@pages.get("/api/documents/{key}/preview")
def document_preview(key:str, user=Depends(access.principal)):
    doc, _ = readable(user)
    item = next((d for d in doc.documents if d.id==key), None)
    if not item:
        raise HTTPException(404)
    path = authorized_asset(item.src, user)
    if path.suffix==".pdf":
        return FileResponse(path, media_type="application/pdf")
    try:
        return HTMLResponse(exports.preview_file(path), headers={"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'"})
    except (ValueError, KeyError, OSError, zipfile.BadZipFile) as error:
        raise HTTPException(422, "Не удалось открыть документ") from error

@pages.get("/api/documents.zip")
@exports.one_job
def documents_zip(ids:str="", user=Depends(access.principal)):
    doc, _ = readable(user)
    keys = set(filter(None, ids.split(",")))
    available = {d.id for d in doc.documents}
    if not keys or keys-available:
        raise HTTPException(404)
    output = io.BytesIO()
    total = 0
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for item in doc.documents:
            if item.id in keys:
                path = authorized_asset(item.src, user)
                total += path.stat().st_size
                if total>48*1024*1024:
                    raise HTTPException(413)
                archive.write(path, item.id+path.suffix)
    return Response(output.getvalue(), media_type="application/zip", headers={"Content-Disposition":"attachment; filename=documents.zip"})

@pages.get("/api/export/pages")
@exports.page_count_job
def export_page_counts(user=Depends(access.principal)):
    doc,_=readable(user)
    sections={}
    articles={}
    for section in doc.sections:
        sections[section.id]=exports.export_pdf(exports.selected(doc,section=section.id),count_pages=True)
        for article in section.articles:
            articles[article.id]=exports.export_pdf(exports.selected(doc,articles=article.id),count_pages=True)
    return {"sections":sections,"articles":articles}

@pages.get("/api/export/{format}")
@exports.one_job
def export(format:str, section:str="", articles:str="", user=Depends(access.principal)):
    if format not in {"pdf", "word", "html"}:
        raise HTTPException(404)
    doc, _ = readable(user)
    doc = exports.selected(doc, section, articles)
    ext = "docx" if format == "word" else format
    filename = exports.export_filename(doc, section, articles) + "." + ext
    disposition = f"attachment; filename=ventgr.{ext}; filename*=UTF-8''{quote(filename)}"
    headers = {"Content-Disposition": disposition}
    if format=="html":
        return StreamingResponse(exports.export_html_chunks(doc, WEB_ROOT), media_type="text/html", headers=headers)
    if format=="pdf":
        data, mime = exports.export_pdf(doc), "application/pdf"
    else:
        title = exports.selection_title(doc, section) if section or articles else None
        data = exports.export_docx(doc, selection_title=title)
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return Response(data, media_type=mime, headers=headers)

app.include_router(pages)
app.mount(BASE_PATH+"/assets", StaticFiles(directory=WEB_ROOT/"assets"), name="assets")
