"""Atomic JSON revisions and immutable uploads in the persistent volume."""
import fcntl
import hashlib
import json
import os
import tempfile
from contextlib import contextmanager
from pathlib import Path
from fastapi import HTTPException
from pydantic import ValidationError
from .access import CATALOG
from .schema import Documentation

ROOT = Path(os.environ.get("VENTGR_CONTENT_DIR", "/var/lib/ventgr/content"))
MAX_CONTENT = 2 * 1024 * 1024
KEEP_HISTORY = os.environ.get("VENTGR_KEEP_HISTORY", "false").lower() == "true"

def revision(raw):
    return hashlib.sha256(raw).hexdigest()

def safe_path(relative):
    candidate = (ROOT / relative).resolve()
    if not candidate.is_relative_to(ROOT.resolve()) or any(part.startswith(".") for part in Path(relative).parts):
        raise HTTPException(404)
    return candidate

def assets(documentation):
    result = {d.src for d in documentation.documents}
    def body(value):
        result.update(i.src for i in value.images)
        result.update(i.preview_src for i in value.images if i.preview_src)
        for video in value.videos:
            result.add(video.src)
            if video.poster:result.add(video.poster)
        for step in value.steps:body(step)
        for block in value.blocks:
            if block.image:
                result.add(block.image.src)
                if block.image.preview_src:result.add(block.image.preview_src)
            if block.video:
                result.add(block.video.src)
                if block.video.poster:result.add(block.video.poster)
            if block.step:body(block.step)
    for section in documentation.sections:
        for article in section.articles:
            body(article)
            for variant in article.variants.values():
                body(variant)
    return result

def validate(data, files=False):
    try:
        result = Documentation.model_validate(data)
    except ValidationError as error:
        raise HTTPException(422, error.errors(include_input=False, include_context=False)) from error
    rules = [s.requires for s in result.sections]
    rules += [a.requires for s in result.sections for a in s.articles]
    for collection in (result.terms, result.references, result.catalog, result.documents, result.changelog):
        rules += [node.requires for node in collection]
    if any((set(rule.all) | set(rule.any)) - CATALOG for rule in rules):
        raise HTTPException(422, "Неизвестный код разрешения")
    if files:
        for relative in assets(result):
            if not safe_path(relative).is_file():
                raise HTTPException(422, "Не найден файл: " + relative)
    return result

def load():
    target = safe_path("data.json")
    try:
        with target.open("rb") as stream:
            raw = stream.read(MAX_CONTENT + 1)
        if len(raw) > MAX_CONTENT:
            raise ValueError()
        return validate(json.loads(raw)), revision(raw)
    except HTTPException as error:
        raise HTTPException(503, "Ошибка проверки материалов") from error
    except (OSError, ValueError, RecursionError) as error:
        raise HTTPException(503, "Материалы недоступны") from error

@contextmanager
def lock():
    state = ROOT / ".state"
    state.mkdir(mode=0o700, exist_ok=True)
    with (state / "write.lock").open("a") as stream:
        fcntl.flock(stream, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(stream, fcntl.LOCK_UN)

def atomic(target, raw):
    fd, temporary = tempfile.mkstemp(dir=target.parent, prefix=".write-")
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, target)
        folder = os.open(target.parent, os.O_RDONLY)
        try:
            os.fsync(folder)
        finally:
            os.close(folder)
    finally:
        Path(temporary).unlink(missing_ok=True)

def save(data, expected):
    model = validate(data, files=True)
    raw = (model.model_dump_json(indent=2) + "\n").encode()
    if len(raw) > MAX_CONTENT:
        raise HTTPException(413)
    with lock():
        target = safe_path("data.json")
        old = target.read_bytes()
        if not expected or expected.strip('"') != revision(old):
            raise HTTPException(409, "Материалы изменились. Загрузите текущую версию перед сохранением")
        if KEEP_HISTORY:
            history = ROOT / ".history"
            history.mkdir(mode=0o700, exist_ok=True)
            backup = history / (revision(old) + ".json")
            if not backup.exists():
                atomic(backup, old)
        atomic(target, raw)
    return revision(raw)

def history():
    if not KEEP_HISTORY:
        return []
    directory = ROOT / ".history"
    if not directory.exists():
        return []
    return [{"revision": p.stem, "modified": p.stat().st_mtime, "bytes": p.stat().st_size} for p in sorted(directory.glob("*.json"), key=lambda p:p.stat().st_mtime, reverse=True)]

def restore(key, expected):
    if not KEEP_HISTORY:
        raise HTTPException(404)
    if len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
        raise HTTPException(404)
    path = ROOT / ".history" / (key + ".json")
    if not path.is_file():
        raise HTTPException(404)
    return save(json.loads(path.read_bytes()), expected)
