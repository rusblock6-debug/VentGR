"""Versioned documentation format. Plain text is escaped by every renderer."""
import re
from datetime import date
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

Identifier = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,79}$")]
Text = Annotated[str, Field(min_length=1, max_length=10000)]
Code = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$")]
MediaPath = Annotated[str, Field(pattern=r"^(?:media|documents)/[a-z0-9][a-z0-9_-]*\.(?:png|jpg|jpeg|webp|gif|mp4|webm|pdf|docx|xlsx|csv|txt)$")]

class ContentModel(BaseModel):
    model_config = ConfigDict(extra="forbid")
    @model_validator(mode="before")
    @classmethod
    def printable_text(cls, value):
        stack = [value]
        while stack:
            item = stack.pop()
            if isinstance(item, str) and re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", item):
                raise ValueError("Недопустимый служебный символ в тексте")
            if isinstance(item, dict):stack.extend(item.values())
            elif isinstance(item, list):stack.extend(item)
        return value

class Access(ContentModel):
    authenticated: bool = False
    all: list[Code] = Field(default_factory=list, max_length=300)
    any: list[Code] = Field(default_factory=list, max_length=300)

class Image(ContentModel):
    src: Annotated[str, Field(pattern=r"^media/[a-z0-9][a-z0-9_-]*\.(png|jpg|jpeg|webp|gif)$")]
    caption: Text
    preview_src: str = Field(default="", pattern=r"^(?:media/[a-z0-9][a-z0-9_-]*\.(?:png|jpg|jpeg|webp))?$")

class Video(ContentModel):
    src: Annotated[str, Field(pattern=r"^media/[a-z0-9][a-z0-9_-]*\.(mp4|webm)$")]
    caption: Text
    tab: str = Field(default="", max_length=1000)
    poster: str = Field(default="", max_length=300)

class Step(ContentModel):
    id: Identifier
    title: Text
    navigation_title: str = Field(default="", max_length=1000)
    text: str = Field(default="", max_length=10000)
    images: list[Image] = Field(default_factory=list, max_length=10)
    images_export_only: bool = False
    videos: list[Video] = Field(default_factory=list, max_length=10)
    items: list[Text] = Field(default_factory=list, max_length=100)
    ordered: bool = True
    warnings: list[Text] = Field(default_factory=list, max_length=30)
    note: str | None = Field(default=None, max_length=10000)
    table: "Table | None" = None
    steps: list["Step"] = Field(default_factory=list, max_length=100)
    blocks: list["Block"] = Field(default_factory=list, max_length=300)
    reference_ids: list[Identifier] = Field(default_factory=list, max_length=100)
    @model_validator(mode="after")
    def readable_step(self):
        if not self.title.strip():
            raise ValueError("Empty instruction step title")
        return self

class Table(ContentModel):
    id: str = Field(default="", pattern=r"^(?:[a-z][a-z0-9-]{0,79})?$")
    navigation_title: str = Field(default="", max_length=1000)
    columns: list[Text] = Field(min_length=1, max_length=20)
    rows: list[list[str]] = Field(max_length=1000)
    @model_validator(mode="after")
    def consistent_columns(self):
        if bool(self.id) != bool(self.navigation_title):
            raise ValueError("Table navigation needs both identifier and title")
        if any(len(row) != len(self.columns) for row in self.rows):
            raise ValueError("A table row does not match the column count")
        return self

class Block(ContentModel):
    type: Literal["paragraph", "warning", "note", "list", "table", "image", "video", "step"]
    text: str = Field(default="", max_length=10000)
    items: list[Text] = Field(default_factory=list, max_length=100)
    ordered: bool = False
    table: Table | None = None
    image: Image | None = None
    video: Video | None = None
    step: Step | None = None
    @model_validator(mode="after")
    def complete_block(self):
        target = {"paragraph":"text", "warning":"text", "note":"text", "list":"items"}.get(self.type, self.type)
        if not getattr(self, target):
            raise ValueError("Empty content block: " + self.type)
        for name in ("text", "items", "table", "image", "video", "step"):
            if name != target and getattr(self, name):
                raise ValueError("Unexpected block field: " + name)
        return self

Step.model_rebuild()
Block.model_rebuild()

def steps_in(body):
    for step in body.steps:
        yield step
        yield from steps_in(step)
    for block in body.blocks:
        if block.step:
            yield block.step
            yield from steps_in(block.step)

def tables_in(body):
    for node in [body, *steps_in(body)]:
        if node.table:
            yield node.table
        for block in node.blocks:
            if block.table:
                yield block.table

class Body(ContentModel):
    paragraphs: list[Text] = Field(default_factory=list, max_length=100)
    steps: list[Step] = Field(default_factory=list, max_length=100)
    warnings: list[Text] = Field(default_factory=list, max_length=30)
    note: str | None = Field(default=None, max_length=10000)
    table: Table | None = None
    images: list[Image] = Field(default_factory=list, max_length=30)
    images_export_only: bool = False
    videos: list[Video] = Field(default_factory=list, max_length=30)
    items: list[Text] = Field(default_factory=list, max_length=100)
    ordered: bool = False
    blocks: list[Block] = Field(default_factory=list, max_length=300)

class Article(Body):
    hidden: bool = False
    navigation_group: str = Field(default="", pattern=r"^(?:[a-z][a-z0-9-]{0,79})?$")
    id: Identifier
    title: Text
    navigation_title: str = Field(default="", max_length=1000)
    description: str = Field(default="", max_length=10000)
    links: list[Identifier] = Field(default_factory=list, max_length=100)
    requires: Access = Field(default_factory=Access)
    variants: dict[Literal["full", "mvp"], Body] = Field(default_factory=dict)
    audiences: list[Identifier] = Field(default_factory=list, max_length=30)
    offline_allowed: bool = True
    reference_ids: list[Identifier] = Field(default_factory=list, max_length=100)

class NavigationGroup(ContentModel):
    id: Identifier
    title: Text

class Section(ContentModel):
    hidden: bool = False
    navigation_groups: list[NavigationGroup] = Field(default_factory=list, max_length=100)
    layout: Literal["continuous", "articles"] = "continuous"
    id: Identifier
    title: Text
    description: str = Field(default="", max_length=10000)
    icon: Literal["folder", "model", "results", "settings", "book", "file-text", "rocket", "circle-play", "workflow", "gauge", "sigma", "messages-square"] = "book"
    articles: list[Article] = Field(default_factory=list, max_length=300)
    requires: Access = Field(default_factory=Access)

class SectionGroup(ContentModel):
    id: Identifier
    title: Text
    sections: list[Identifier] = Field(min_length=1, max_length=50)

class ChangeGroup(ContentModel):
    label: Text
    articles: list[Identifier] = Field(default_factory=list, max_length=100)
    removed: list[Text] = Field(default_factory=list, max_length=100)

class Change(ContentModel):
    date: date
    version: Text
    section: Text
    text: Text
    articles: list[Identifier] = Field(default_factory=list, max_length=100)
    requires: Access = Field(default_factory=Access)
    highlights: dict[Identifier, list[Text]] = Field(default_factory=dict)
    changes: list[ChangeGroup] = Field(default_factory=list, max_length=100)

class Term(ContentModel):
    id: Identifier
    term: Text
    definition: Text
    requires: Access = Field(default_factory=Access)

class ReferenceItem(ContentModel):
    text: Text
    tag: str = Field(default="", max_length=1000)

class Reference(ContentModel):
    id: Identifier
    hidden: bool = False
    directory: Annotated[str, Field(pattern=r"^(?:[a-z][a-z0-9-]{0,79})?$")] = ""
    directory_title: str = Field(default="", max_length=1000)
    title: Text
    symbol: str = Field(default="", max_length=1000)
    unit: str = Field(default="", max_length=1000)
    description: Text
    formula: str = Field(default="", max_length=3000)
    influence: str = Field(default="", max_length=3000)
    source: str = Field(default="", max_length=3000, exclude=True)
    specification_numbers: list[Annotated[int, Field(ge=1, le=1000)]] = Field(default_factory=list, max_length=100, exclude=True)
    group: str = Field(default="", max_length=1000)
    shown_in: list[ReferenceItem] = Field(default_factory=list, max_length=100)
    impact: list[ReferenceItem] = Field(default_factory=list, max_length=100)
    color: Annotated[str, Field(pattern=r"^(?:#[0-9a-fA-F]{3,8})?$")] = ""
    links: list[Identifier] = Field(default_factory=list, max_length=50)
    requires: Access = Field(default_factory=Access)

class LibraryFile(ContentModel):
    id: Identifier
    title: Text
    category: Text
    groups: dict[str, str] = Field(default_factory=dict, max_length=20)
    archived: bool = False
    src: Annotated[str, Field(pattern=r"^documents/[a-z0-9][a-z0-9_-]*\.(pdf|docx|xlsx|csv|txt)$")]
    requires: Access = Field(default_factory=Access)
    offline_allowed: bool = True

class CatalogNode(ContentModel):
    id: Identifier
    title: Text
    description: Text
    links: list[Identifier] = Field(default_factory=list, max_length=100)
    related: list[Identifier] = Field(default_factory=list, max_length=100)
    requires: Access = Field(default_factory=Access)

class Audience(ContentModel):
    id: Identifier
    title: Text

class Documentation(ContentModel):
    schema_version: Literal[1, 2]
    access: Literal["public", "authenticated"]
    title: Text
    product: Text
    description: str = Field(default="", max_length=10000)
    version: Text
    product_version: str = Field(default="", max_length=100)
    updated: date
    introduction: list[Text] = Field(default_factory=list, max_length=20)
    changelog: list[Change] = Field(default_factory=list, max_length=300)
    sections: list[Section] = Field(min_length=1, max_length=50)
    section_groups: list[SectionGroup] = Field(default_factory=list, max_length=50)
    terms: list[Term] = Field(default_factory=list, max_length=1000)
    references: list[Reference] = Field(default_factory=list, max_length=1000)
    documents: list[LibraryFile] = Field(default_factory=list, max_length=500)
    catalog: list[CatalogNode] = Field(default_factory=list, max_length=500)
    audiences: list[Audience] = Field(default_factory=list, max_length=30)
    @model_validator(mode="after")
    def consistent_identifiers(self):
        identifiers = {"home"}
        article_ids = {a.id for s in self.sections for a in s.articles}
        audience_ids = {a.id for a in self.audiences}
        def add(key):
            if key in identifiers:
                raise ValueError("Duplicate identifier: " + key)
            identifiers.add(key)
        section_ids = {section.id for section in self.sections}
        grouped_sections = set()
        for group in self.section_groups:
            add(group.id)
            members = set(group.sections)
            if not members <= section_ids:
                raise ValueError("Unknown section in group")
            if len(members) != len(group.sections) or members & grouped_sections:
                raise ValueError("Section belongs to more than one group")
            grouped_sections.update(members)
        for section in self.sections:
            add(section.id)
            group_ids = {group.id for group in section.navigation_groups}
            for group in section.navigation_groups:
                add(group.id)
            for article in section.articles:
                if article.navigation_group and article.navigation_group not in group_ids:
                    raise ValueError("Unknown navigation group")
                add(article.id)
                if not set(article.links) <= article_ids or not set(article.audiences) <= audience_ids:
                    raise ValueError("Unknown article link or audience")
                for step in steps_in(article):
                    add(step.id)
                for table in tables_in(article):
                    if table.id:
                        add(table.id)
        for collection in (self.terms, self.references, self.documents, self.catalog, self.audiences):
            for node in collection:
                add(node.id)
                if hasattr(node, "links") and not set(node.links) <= article_ids:
                    raise ValueError("Unknown article link")
        variant_owners = {step.id: a.id for s in self.sections for a in s.articles for step in steps_in(a)}
        variant_owners.update({table.id: a.id for s in self.sections for a in s.articles for table in tables_in(a) if table.id})
        for section in self.sections:
            for article in section.articles:
                for variant in article.variants.values():
                    local = set()
                    for step in [*steps_in(variant), *[table for table in tables_in(variant) if table.id]]:
                        if step.id in local or (step.id in identifiers and variant_owners.get(step.id) != article.id) or variant_owners.get(step.id, article.id) != article.id:
                            raise ValueError("Duplicate variant step: " + step.id)
                        local.add(step.id)
                        variant_owners[step.id] = article.id
        reference_ids = {r.id for r in self.references}
        for section in self.sections:
            for article in section.articles:
                for node in [article, *steps_in(article), *[step for body in article.variants.values() for step in steps_in(body)]]:
                    if not set(node.reference_ids) <= reference_ids:
                        raise ValueError("Unknown reference link")
                for body in [article, *article.variants.values()]:
                    for video in [*body.videos, *[b.video for b in body.blocks if b.video], *[v for step in steps_in(body) for v in [*step.videos, *[b.video for b in step.blocks if b.video]]]]:
                        if video.poster and not re.fullmatch(r"media/[a-z0-9][a-z0-9_-]*\.(png|jpg|jpeg|webp|gif)", video.poster):
                            raise ValueError("Invalid video poster")
        if any(not set(c.highlights) <= set(c.articles+[key for group in c.changes for key in group.articles]) for c in self.changelog):
            raise ValueError("Unknown change highlight target")
        catalog_ids = {c.id for c in self.catalog}
        if any(not set(c.related) <= catalog_ids for c in self.catalog):
            raise ValueError("Unknown catalog link")
        if any(not set(c.articles+[key for group in c.changes for key in group.articles]) <= article_ids for c in self.changelog):
            raise ValueError("Unknown changelog article")
        return self
