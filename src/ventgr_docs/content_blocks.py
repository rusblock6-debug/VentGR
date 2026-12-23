"""Ordered content blocks shared by document exports."""
import re


def blocks(article, prefix="", *, styled=False):
    def explicit(values):
        step_index = 0
        for block in values:
            if block.type in {"paragraph", "warning", "note"}:
                yield block.type if styled and block.type != "paragraph" else "text", block.text
            elif block.type == "list":
                yield "list", (block.items, block.ordered)
            elif block.step:
                step_index += 1
                yield from step_blocks(block.step, prefix + str(step_index) + ".")
            else:
                yield block.type, getattr(block, block.type)

    def step_blocks(step, number):
        action_only = not any((step.text.strip(),step.note,step.table,step.items,step.warnings,step.steps)) and all(
            block.type in {"image","video"} for block in step.blocks
        )
        yield "text" if styled and action_only else "step", number + " " + step.title
        if step.text:
            yield "text", step.text
        yield from blocks(step, number, styled=styled)

    if article.blocks:
        yield from explicit(article.blocks)
        return
    for text in getattr(article, "paragraphs", []):
        yield "text", text
    if article.items:
        yield "list", (article.items, article.ordered)
    for i, step in enumerate(article.steps):
        yield from step_blocks(step, prefix + str(i + 1) + ".")
    for warning in article.warnings:
        yield "warning" if styled else "text", warning
    if article.note:
        yield "note" if styled else "text", article.note
    if article.table:
        yield "table", article.table
    for image in article.images:
        yield "image", image
    for video in article.videos:
        yield "video", video


def appendices(documentation, *, included_guides_only=False):
    article_titles = {a.title for section in documentation.sections for a in section.articles}
    result = []
    if documentation.references:
        result.append((
            "Справочники",
            [
                (r.title, [
                    r.group, r.symbol, r.unit, r.description, r.formula,
                    *([r.influence] if r.directory != "formulas" else []),
                    *[x.tag + " " + x.text for x in r.shown_in
                      if not included_guides_only or x.tag != "Руководство" or x.text in article_titles],
                    *[x.tag + " " + x.text for x in r.impact],
                ])
                for r in documentation.references
            ],
        ))
    if documentation.terms:
        result.append(("Термины", [(t.term, [t.definition]) for t in documentation.terms]))
    if documentation.catalog:
        result.append(("Каталог", [(c.title, [c.description]) for c in documentation.catalog]))
    if documentation.documents:
        result.append(("Библиотека документов", [(d.title, [d.category]) for d in documentation.documents]))
    return result


def inline_runs(value):
    for index, part in enumerate(re.split(r"!!([^!]+)!!", value)):
        for token in re.split(r"(«[^»]+»|\bCtrl\+F\b)", part):
            if token:
                yield token, token.startswith("«") or token == "Ctrl+F", bool(index % 2)
