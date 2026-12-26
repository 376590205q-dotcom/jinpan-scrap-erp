"""Helper script for build_apk.ps1: sync web assets & pack unsigned APK."""
import os
import shutil
import sys
import zipfile


def cmd_sync(web_src: str, assets_dst: str, promo_intro: str) -> None:
    if os.path.exists(assets_dst):
        shutil.rmtree(assets_dst)
    os.makedirs(assets_dst, exist_ok=True)

    skip_dirs = {"tests", "__pycache__", ".git", ".pytest_cache", "node_modules"}
    skip_exts = {".py", ".pyc", ".pyo", ".md"}
    count = 0
    for root, dirs, files in os.walk(web_src):
        dirs[:] = [d for d in dirs if d not in skip_dirs]
        rel = os.path.relpath(root, web_src)
        dst_dir = assets_dst if rel == "." else os.path.join(assets_dst, rel)
        os.makedirs(dst_dir, exist_ok=True)
        for fname in sorted(files):
            if fname.startswith(".") or os.path.splitext(fname)[1].lower() in skip_exts:
                continue
            shutil.copy2(os.path.join(root, fname), os.path.join(dst_dir, fname))
            count += 1

    intro_dst = os.path.join(assets_dst, "intro.html")
    if not os.path.exists(intro_dst) and promo_intro and os.path.exists(promo_intro):
        shutil.copy2(promo_intro, intro_dst)
        count += 1

    print(f"Synced {count} asset files to {assets_dst}")


def cmd_pack(base_apk: str, unsigned_apk: str, classes_dex: str, assets_dir: str) -> None:
    shutil.copyfile(base_apk, unsigned_apk)
    stored_exts = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff2"}
    asset_count = 0
    with zipfile.ZipFile(unsigned_apk, "a") as zf:
        zf.write(classes_dex, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
        for root, _, files in os.walk(assets_dir):
            for fname in sorted(files):
                full = os.path.join(root, fname)
                rel = os.path.relpath(full, assets_dir).replace("\\", "/")
                ext = os.path.splitext(fname)[1].lower()
                ctype = zipfile.ZIP_STORED if ext in stored_exts else zipfile.ZIP_DEFLATED
                zf.write(full, f"assets/{rel}", compress_type=ctype)
                asset_count += 1
    print(f"Packed classes.dex + {asset_count} assets into {unsigned_apk}")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: apk_pack.py sync|pack ...", file=sys.stderr)
        return 2
    action = sys.argv[1]
    if action == "sync":
        cmd_sync(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else "")
        return 0
    if action == "pack":
        cmd_pack(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5])
        return 0
    print(f"Unknown action: {action}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
