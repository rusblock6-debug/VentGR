"""External authorization and optional local author capability; no user database."""
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from fastapi import HTTPException, Request

ROOT = Path(os.environ.get("VENTGR_CONTENT_DIR", "/var/lib/ventgr/content"))
PROVIDER = os.environ.get("VENTGR_AUTH_URL", "")
EDIT_CODE = os.environ.get("VENTGR_EDIT_PERMISSION", "documentation.edit")
LOCAL_AUTHORING = os.environ.get("VENTGR_LOCAL_AUTHORING", "false").lower() == "true"
CATALOG_PATH = Path(os.environ.get("VENTGR_PERMISSIONS_FILE", str(Path(__file__).parent / "permissions.json")))
_catalog = json.loads(CATALOG_PATH.read_text())
if not isinstance(_catalog, list) or not all(isinstance(code,str) and re.fullmatch(r"[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*",code) for code in [*_catalog,EDIT_CODE]):
    raise ValueError("Invalid permissions catalog")
CATALOG = set(_catalog) | {EDIT_CODE}
_sessions = {}
_tickets = {}
_mutex = threading.Lock()

@dataclass
class Principal:
    subject: str = ""
    permissions: set[str] = field(default_factory=set)
    variant: str = "full"
    editor: bool = False
    source: str = "anonymous"
    @property
    def authenticated(self):
        return bool(self.subject)

def author_key():
    if not LOCAL_AUTHORING:
        return None
    folder = ROOT / ".state"
    folder.mkdir(mode=0o700, exist_ok=True)
    target = folder / "author.key"
    try:
        fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w") as stream:
            stream.write(secrets.token_urlsafe(40))
    except FileExistsError:
        pass
    return target.read_text().strip()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def authenticate(token):
    local = author_key()
    if local and secrets.compare_digest(token, local):
        return Principal("local-author", set(CATALOG), "full", True, "local")
    if not PROVIDER:
        raise HTTPException(401, "Вход не настроен")
    if urllib.parse.urlsplit(PROVIDER).scheme not in {"https", "http"}:
        raise HTTPException(503, "Неверная настройка внешней авторизации")
    request = urllib.request.Request(PROVIDER, headers={"Authorization": "Bearer " + token, "Accept": "application/json"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=4) as response:
            raw = response.read(65537)
        if len(raw) > 65536:
            raise ValueError()
        data = json.loads(raw)
        if data.get("active") is not True:
            raise HTTPException(401, "Сеанс недействителен")
        subject = data["subject"]
        codes = data["permissions"]
        if not isinstance(subject, str) or not subject or not isinstance(codes, list) or not all(isinstance(c, str) and c in CATALOG for c in codes):
            raise ValueError()
        if data.get("expires_at", time.time() + 1) <= time.time():
            raise HTTPException(401, "Сеанс истёк")
        variant = data.get("ui_variant", "full")
        if variant not in {"full", "mvp"}:
            raise ValueError()
        return Principal(subject, set(codes), variant, EDIT_CODE in codes, "external")
    except urllib.error.HTTPError as error:
        raise HTTPException(401 if error.code in {401, 403} else 503, "Внешняя авторизация отклонила запрос") from error
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(503, "Источник авторизации недоступен") from error

def principal(request: Request):
    header = request.headers.get("authorization", "")
    token = header[7:] if header.startswith("Bearer ") else ""
    if not token:
        sid = request.cookies.get("ventgr_session", "")
        with _mutex:
            session = _sessions.get(sid)
        if session:
            if session[1] <= time.time():
                with _mutex:
                    _sessions.pop(sid, None)
                raise HTTPException(401, "Сеанс истёк")
            token = session[0]
    if token:
        if len(token) > 4096:
            raise HTTPException(401, "Неверный сеанс")
        return authenticate(token)
    return Principal()

def require_editor(user):
    if not user.editor:
        raise HTTPException(403, "Требуется право редактирования документации")

def allowed(rule, user):
    return (not rule.authenticated or user.authenticated) and set(rule.all) <= user.permissions and (not rule.any or bool(set(rule.any) & user.permissions))

def _hide_callouts(body, *, introduction=True):
    if introduction:
        body.paragraphs = []
    body.note = None
    for step in body.steps:
        _hide_callouts(step, introduction=False)
    if body.blocks:
        kept = []
        leading = introduction
        for block in body.blocks:
            # The branch merge step keeps its approved prerequisites in a reader tip.
            visible_merge_tip = not introduction and body.id == "model-merge-s1"
            callout = (block.type == "note" and not visible_merge_tip) or (
                leading and block.type == "paragraph"
            )
            leading = leading and block.type in {"paragraph", "note"}
            if callout:
                continue
            if block.step:
                _hide_callouts(block.step, introduction=False)
            kept.append(block)
        body.blocks = kept
        if not kept:
            # Removing explicit callouts must not expose unused legacy fields.
            for name in ("paragraphs", "steps", "warnings", "items", "images", "videos"):
                if hasattr(body, name):
                    setattr(body, name, [])
            body.table = None

def visible(documentation, user, variant=None):
    if documentation.access == "authenticated" and not user.authenticated:
        raise HTTPException(401, "Требуется вход")
    result = documentation.model_copy(deep=True)
    empty_sections = {s.id for s in result.sections if not s.articles}
    for section in result.sections:
        section.articles = [a for a in section.articles if not a.hidden and allowed(a.requires, user)]
        group_ids = {a.navigation_group for a in section.articles}
        section.navigation_groups = [group for group in section.navigation_groups if group.id in group_ids]
        for article in section.articles:
            chosen = article.variants.get(variant or user.variant)
            if chosen:
                for key in type(chosen).model_fields:
                    setattr(article, key, getattr(chosen, key))
            article.variants = {}
            _hide_callouts(article)
    result.sections = [s for s in result.sections if not s.hidden and (s.articles or s.id in empty_sections) and allowed(s.requires, user)]
    section_ids = {s.id for s in result.sections}
    for group in result.section_groups:
        group.sections = [key for key in group.sections if key in section_ids]
    result.section_groups = [group for group in result.section_groups if group.sections]
    ids = {a.id for s in result.sections for a in s.articles}
    for section in result.sections:
        for article in section.articles:
            article.links = [key for key in article.links if key in ids]
    for name in ("terms", "references", "documents", "catalog", "changelog"):
        collection = [item for item in getattr(result, name) if not getattr(item, "hidden", False) and allowed(item.requires, user)]
        for item in collection:
            if hasattr(item, "links"):
                item.links = [key for key in item.links if key in ids]
            if name == "references" and item.directory == "formulas":
                item.influence = ""
        if name == "changelog":
            kept=[]
            for item in collection:
                targeted=bool(item.articles or any(group.articles for group in item.changes))
                item.articles = [key for key in item.articles if key in ids]
                for group in item.changes:group.articles=[key for key in group.articles if key in ids]
                item.changes=[group for group in item.changes if group.articles or group.removed]
                if not targeted or item.articles or item.changes:kept.append(item)
            collection=kept
        setattr(result, name, collection)
    from .schema import steps_in
    reference_ids={r.id for r in result.references}
    for section in result.sections:
        for article in section.articles:
            for node in [article,*steps_in(article)]:
                node.reference_ids=[key for key in node.reference_ids if key in reference_ids]
    for change in result.changelog:
        change.highlights={key:value for key,value in change.highlights.items() if key in ids}
    cat_ids = {item.id for item in result.catalog}
    for item in result.catalog:
        item.related = [key for key in item.related if key in cat_ids]
    audience_ids = {key for s in result.sections for a in s.articles for key in a.audiences}
    result.audiences = [a for a in result.audiences if a.id in audience_ids]
    return result

def new_session(token):
    authenticate(token)
    sid = secrets.token_urlsafe(40)
    with _mutex:
        now = time.time()
        for key in [k for k, v in _sessions.items() if v[1] < now]:
            del _sessions[key]
        if len(_sessions) >= 1000:
            raise HTTPException(503, "Превышено число сеансов")
        _sessions[sid] = (token, now + 3600)
    return sid

def new_ticket(token):
    user = authenticate(token)
    require_editor(user)
    ticket = secrets.token_urlsafe(32)
    with _mutex:
        now = time.time()
        for key in [k for k, v in _tickets.items() if v[1] < now]:
            del _tickets[key]
        if len(_tickets) >= 100:
            raise HTTPException(429)
        _tickets[ticket] = (token, now + 60)
    return ticket

def exchange_ticket(ticket):
    with _mutex:
        found = _tickets.pop(ticket, None)
    if not found or found[1] < time.time():
        raise HTTPException(401, "Ссылка редактора истекла")
    return found[0]
