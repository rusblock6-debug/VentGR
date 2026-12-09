"""Preview assets keep original images available and follow media path rules."""
import unittest
from pydantic import ValidationError
from ventgr_docs.schema import Documentation, Image
from ventgr_docs.storage import assets

class ImagePreviewTests(unittest.TestCase):
    def test_existing_image_has_no_preview(self):
        image = Image(src="media/original.png", caption="Original")
        self.assertEqual(image.preview_src, "")

    def test_unsafe_preview_paths_are_rejected(self):
        for path in ["../media/crop.png", "media/../crop.png", "https://example.com/crop.png", "media/crop.svg", "media/crop.mp4"]:
            with self.subTest(path=path), self.assertRaises(ValidationError):
                Image(src="media/original.png", caption="Original", preview_src=path)

    def test_original_and_previews_are_collected_in_nested_bodies(self):
        image = {"src":"media/original.png", "caption":"Original", "preview_src":"media/crop.png"}
        model = Documentation.model_validate({"schema_version":2,"access":"public","title":"Guide","product":"Product","version":"1","updated":"2026-12-09","sections":[{"id":"guide","title":"Guide","articles":[{"id":"article","title":"Article","steps":[{"id":"step","title":"Step","images":[image]}],"blocks":[{"type":"image","image":{**image,"preview_src":"media/block-crop.webp"}}]}]}]})
        self.assertEqual(assets(model), {"media/original.png", "media/crop.png", "media/block-crop.webp"})

if __name__ == "__main__":
    unittest.main()
