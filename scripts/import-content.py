"""Import an initial content set into an empty persistent directory."""

import argparse
import os
import tempfile
from pathlib import Path

from ventgr_docs.schema import Documentation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    source = args.source.resolve()
    target = Path(os.environ["VENTGR_CONTENT_DIR"])
    raw = (source / "data.json").read_bytes()
    documentation = Documentation.model_validate_json(raw)
    from ventgr_docs.storage import assets, validate
    documentation = validate(documentation.model_dump(mode="json"))
    media = assets(documentation)
    for relative in media:
        image = (source / relative).resolve()
        if not image.is_relative_to(source) or not image.is_file():
            raise SystemExit("Referenced file is missing or outside the source directory")
    if not target.is_dir() or any(p.name != ".state" for p in target.iterdir()):
        raise SystemExit("The destination must be an existing empty content directory (internal .state is allowed)")
    for relative in sorted(media):
        destination = target / relative
        destination.parent.mkdir(exist_ok=True)
        with destination.open("xb") as stream:
            stream.write((source / relative).read_bytes())
    # Publish data.json last, after all referenced files have been copied.
    with tempfile.NamedTemporaryFile(dir=target, prefix=".import-", delete=False) as stream:
        temporary = Path(stream.name)
        stream.write(raw)
    try:
        temporary.replace(target / "data.json")
    finally:
        temporary.unlink(missing_ok=True)
    print(f"Imported {sum(len(s.articles) for s in documentation.sections)} articles")


if __name__ == "__main__":
    main()
