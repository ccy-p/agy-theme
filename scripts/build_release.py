"""Build both install ZIPs from one agy-theme source or release checkout."""

import argparse
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


SIDECAR = Path("sidecars/agy_theme/sidecar.json")
ROOT_FILES = ("plugin.json", "logo.svg", "README.md", "THIRD-PARTY-NOTICES.md")


def build_release(source, output):
    plugin = json.loads((source / "plugin.json").read_bytes())
    version = plugin["version"]
    if plugin["name"] != "agy-theme" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected an agy-theme plugin with a stable version")

    sidecar = json.loads((source / SIDECAR).read_bytes())
    if sidecar["command"] != "node" or sidecar["args"] != ["bootstrap.cjs"]:
        raise ValueError("Expected the canonical node bootstrap.cjs entry point")

    paths = [Path(name) for name in ROOT_FILES] + [SIDECAR.parent / "bootstrap.cjs"]
    if (source / "LICENSE").is_file():
        paths.append(Path("LICENSE"))
    for directory in (SIDECAR.parent, Path("LICENSES")):
        for path in (source / directory).rglob("*"):
            rel = path.relative_to(source)
            if any(part.startswith(".") or part == "node_modules" for part in rel.parts):
                continue
            if path.is_symlink():
                raise ValueError(f"Unexpected symlink in release inputs: {rel}")
            if path.is_file():
                paths.append(rel)

    files = {rel: (source / rel).read_bytes() for rel in sorted(set(paths))}
    windows_manifest = json.dumps({**sidecar, "command": "node.exe"}, ensure_ascii=False, indent=2) + "\n"
    output.mkdir(parents=True, exist_ok=True)
    for platform in ("windows", "macos-linux"):
        archive = output / f"agy-theme-v{version}-{platform}.zip"
        with ZipFile(archive, "w") as package:
            for rel, content in files.items():
                if platform == "windows" and rel == SIDECAR:
                    content = windows_manifest.encode("utf-8")
                entry = ZipInfo(f"agy-theme/{rel.as_posix()}")
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                package.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=9)
        print(archive)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory containing plugin.json")
    parser.add_argument("output", type=Path, help="Directory for the two ZIP files")
    args = parser.parse_args()
    build_release(args.source, args.output)
