"""Grouped navigation keeps section identities, visibility and export boundaries."""
import copy
import unittest

from fastapi import HTTPException
from pydantic import ValidationError

from ventgr_docs import access, exports
from ventgr_docs.schema import Documentation


class SectionGroupsTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "schema_version": 2, "access": "public", "title": "Docs",
            "product": "Product", "version": "1", "updated": "2026-12-21",
            "sections": [
                {"id": "first-calculation", "title": "First calculation", "articles": [
                    {"id": "demo-project", "title": "Demo", "paragraphs": ["Demo only"]}]},
                {"id": "projects", "title": "General", "articles": [
                    {"id": "project-create", "title": "Create", "steps": [
                        {"id": "create-step", "title": "Create project", "text": "Action"}]}]},
                {"id": "model", "title": "Model", "articles": [
                    {"id": "model-branch", "title": "Branch"}]},
                {"id": "results", "title": "Results", "articles": [
                    {"id": "results-run", "title": "Calculate"}]},
            ],
            "section_groups": [{"id": "guide", "title": "Guide",
                                "sections": ["projects", "model", "results"]}],
        }

    def test_existing_identifiers_and_content_survive(self):
        model = Documentation.model_validate(self.data)
        view = access.visible(model, access.Principal())
        self.assertEqual([s.id for s in view.sections], [s["id"] for s in self.data["sections"]])
        self.assertEqual(view.sections[1].articles[0].steps[0].id, "create-step")
        self.assertEqual(view.section_groups[0].sections, ["projects", "model", "results"])
        Documentation.model_validate(view.model_dump(mode="json"))
        old = copy.deepcopy(self.data)
        old.pop("section_groups")
        self.assertEqual(Documentation.model_validate(old).section_groups, [])

    def test_groups_follow_visibility_without_mutating_sources(self):
        self.data["sections"][2]["hidden"] = True
        self.data["sections"][3]["requires"] = {"all": ["admin"]}
        model = Documentation.model_validate(self.data)
        view = access.visible(model, access.Principal())
        self.assertEqual(view.section_groups[0].sections, ["projects"])
        self.assertEqual(model.section_groups[0].sections, ["projects", "model", "results"])
        admin = access.visible(model, access.Principal(permissions={"admin"}))
        self.assertEqual(admin.section_groups[0].sections, ["projects", "results"])
        model.sections[1].hidden = True
        view = access.visible(model, access.Principal())
        self.assertEqual(view.section_groups, [])
        with self.assertRaises(HTTPException) as error:
            exports.selected(view, section="guide")
        self.assertEqual(error.exception.status_code, 404)

    def test_group_and_legacy_section_exports_keep_exact_members(self):
        model = Documentation.model_validate(self.data)
        group = exports.selected(model, section="guide")
        self.assertEqual([s.id for s in group.sections], ["projects", "model", "results"])
        self.assertNotIn("Demo only", group.model_dump_json())
        Documentation.model_validate(group.model_dump(mode="json"))
        section = exports.selected(model, section="model")
        self.assertEqual([s.id for s in section.sections], ["model"])
        self.assertEqual(section.section_groups[0].sections, ["model"])
        article = exports.selected(model, articles="project-create")
        self.assertEqual(article.section_groups[0].sections, ["projects"])
        standalone = exports.selected(model, section="first-calculation")
        self.assertEqual(standalone.section_groups, [])
        self.assertEqual(len(model.sections), 4)

    def test_invalid_or_ambiguous_group_members_are_rejected(self):
        mutations = [
            lambda d: d["section_groups"][0].update(sections=["unknown"]),
            lambda d: d["section_groups"][0].update(sections=["model", "model"]),
            lambda d: d["section_groups"][0].update(id="projects"),
            lambda d: d["section_groups"][0].update(id="create-step"),
            lambda d: d["section_groups"].append({"id": "another", "title": "Other", "sections": ["model"]}),
        ]
        for mutate in mutations:
            value = copy.deepcopy(self.data)
            mutate(value)
            with self.assertRaises(ValidationError):
                Documentation.model_validate(value)


if __name__ == "__main__":
    unittest.main()
