"""Verify both install ZIPs and their reproducibility."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile


workspace = Path(__file__).resolve().parents[1]
source = workspace if (workspace / "plugin.json").is_file() else workspace / "agy-theme-1.9.1-webwallgl"
manifest = "sidecars/agy_theme/sidecar.json"
default_manifest = (source / manifest).read_bytes()
version = json.loads((source / "plugin.json").read_bytes())["version"]

with TemporaryDirectory() as temporary:
    first, second = (Path(temporary) / name for name in ("first", "second"))
    for output in (first, second):
        subprocess.run([sys.executable, str(workspace / "scripts/build_release.py"), str(source), str(output)], check=True)

    archives = {}
    for platform in ("windows", "macos-linux"):
        name = f"agy-theme-v{version}-{platform}.zip"
        assert (first / name).read_bytes() == (second / name).read_bytes(), name
        with ZipFile(first / name) as package:
            assert package.testzip() is None
            archives[platform] = {name: package.read(name) for name in package.namelist()}

    windows, unix = archives["windows"], archives["macos-linux"]
    expected_files = {
        f"agy-theme/{path.relative_to(source).as_posix()}"
        for path in (*source.glob("*"), *(source / "sidecars").rglob("*"), *(source / "LICENSES").rglob("*"))
        if path.is_file() and not path.name.startswith(".")
    }
    assert set(windows) == set(unix) == expected_files
    assert [name for name in unix if unix[name] != windows[name]] == [f"agy-theme/{manifest}"]
    assert unix[f"agy-theme/{manifest}"] == (source / manifest).read_bytes() == default_manifest
    canonical = json.loads(default_manifest)
    assert canonical["command"] == "node"
    assert json.loads(windows[f"agy-theme/{manifest}"]) == {**canonical, "command": "node.exe"}

print("Release ZIPs: both manifests, full file tree and reproducibility passed")
