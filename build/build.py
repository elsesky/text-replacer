#!/usr/bin/env python3
"""
Text Replacer 通用构建脚本
用法:
  python build.py chrome    # 构建 Chrome CRX
  python build.py firefox   # 构建 Firefox XPI
  python build.py all       # 构建两者
"""
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent.parent
DIST = ROOT / "dist"
WORK = ROOT / "build" / "pack"


def find_chrome() -> str:
    """自动检测 Chromium 系浏览器可执行文件路径"""
    import platform
    system = platform.system()
    if system == "Windows":
        candidates = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ]
    elif system == "Darwin":
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ]
    else:  # Linux
        candidates = [
            "google-chrome", "google-chrome-stable", "chromium-browser",
            "chromium", "microsoft-edge",
        ]
    for c in candidates:
        if Path(c).exists() or (system != "Windows" and Path(c).name == c):
            return c
    # 最后尝试 which/where
    import shutil
    for name in ["chrome", "google-chrome", "chromium-browser", "chromium", "msedge"]:
        found = shutil.which(name)
        if found:
            return found
    raise FileNotFoundError(
        "未找到 Chromium 浏览器。请安装 Chrome/Edge/Chromium，"
        "或设置环境变量 CHROME_PATH 指向可执行文件。"
    )


# 支持环境变量覆盖
import os
CHROME_EXE = os.environ.get("CHROME_PATH", "") or find_chrome()


def load_manifest(browser_dir: Path) -> dict:
    with open(browser_dir / "manifest.json", encoding="utf-8") as f:
        return json.load(f)


def assemble_pack(browser: str, pack_dir: Path):
    """把 shared + 浏览器目录合并到打包目录"""
    if pack_dir.exists():
        shutil.rmtree(pack_dir)
    pack_dir.mkdir(parents=True)

    # 1. 复制 shared/ 下的文件
    shared = ROOT / "shared"
    for item in shared.rglob("*"):
        if item.is_file():
            rel = item.relative_to(shared)
            dest = pack_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, dest)
    print(f"  shared/ -> {len(list(shared.rglob('*.js'))) + len(list(shared.rglob('*.html')))} 个文件")

    # 2. 复制浏览器专用目录
    browser_dir = ROOT / browser
    for item in browser_dir.rglob("*"):
        if item.is_file():
            rel = item.relative_to(browser_dir)
            dest = pack_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, dest)
    print(f"  {browser}/ -> 合并完成")

    # 3. 列出打包内容
    print(f"  打包目录文件:")
    for f in sorted(pack_dir.rglob("*")):
        if f.is_file():
            print(f"    {f.relative_to(pack_dir)}")


def build_chrome():
    manifest = load_manifest(ROOT / "chrome")
    version = manifest["version"]
    name = manifest["name"].lower().replace(" ", "-")
    crx_name = f"{name}-{version}.crx"
    zip_name = f"{name}-{version}.zip"

    print(f"\n[Chrome] {manifest['name']} v{version}")
    pack_dir = WORK / "chrome"
    assemble_pack("chrome", pack_dir)

    # 密钥
    key_file = DIST / f"{name}.pem"
    if not key_file.exists():
        print("  密钥不存在，生成新密钥...")
        try:
            from cryptography.hazmat.primitives.asymmetric import rsa
            from cryptography.hazmat.primitives import serialization
        except ImportError:
            subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "cryptography",
                                   "-i", "https://pypi.tuna.tsinghua.edu.cn/simple"])
            from cryptography.hazmat.primitives.asymmetric import rsa
            from cryptography.hazmat.primitives import serialization
        pk = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        key_file.write_bytes(pk.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption()
        ))
        print(f"  密钥已生成: {key_file.name}")

    # 打包 CRX
    final_crx = DIST / crx_name
    if final_crx.exists():
        final_crx.unlink()
    cmd = [CHROME_EXE, f"--pack-extension={pack_dir}", f"--pack-extension-key={key_file}"]
    print(f"  打包 CRX...")
    try:
        result = subprocess.run(cmd, capture_output=True, timeout=30, cwd=str(DIST))
    except subprocess.TimeoutExpired:
        pass

    # chrome.exe 会把 crx 生成到 pack_dir 的同级目录（即 pack_dir.parent）
    # 文件名是 pack_dir.name + ".crx"
    crx_found = None
    search_dirs = [pack_dir, pack_dir.parent, DIST]
    for d in search_dirs:
        if not d.exists():
            continue
        for f in d.glob("*.crx"):
            crx_found = f
            break
        if crx_found:
            break

    if crx_found:
        if crx_found != final_crx:
            if final_crx.exists():
                final_crx.unlink()
            shutil.move(str(crx_found), str(final_crx))
        print(f"  CRX: {final_crx.name} ({final_crx.stat().st_size} bytes)")
    else:
        print("  [WARN] CRX 未生成")

    # 打包 ZIP
    final_zip = DIST / zip_name
    if final_zip.exists():
        final_zip.unlink()
    with zipfile.ZipFile(final_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(pack_dir.rglob("*")):
            if f.is_file():
                zf.write(f, f.relative_to(pack_dir))
    print(f"  ZIP: {final_zip.name} ({final_zip.stat().st_size} bytes)")

    # 清理
    shutil.rmtree(pack_dir, ignore_errors=True)


def build_firefox():
    manifest = load_manifest(ROOT / "firefox")
    version = manifest["version"]
    name = manifest["name"].lower().replace(" ", "-")
    xpi_name = f"{name}-{version}.xpi"

    print(f"\n[Firefox] {manifest['name']} v{version}")
    pack_dir = WORK / "firefox"
    assemble_pack("firefox", pack_dir)

    # XPI 就是 ZIP 格式
    final_xpi = DIST / xpi_name
    if final_xpi.exists():
        final_xpi.unlink()
    with zipfile.ZipFile(final_xpi, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(pack_dir.rglob("*")):
            if f.is_file():
                zf.write(f, f.relative_to(pack_dir))
    print(f"  XPI: {final_xpi.name} ({final_xpi.stat().st_size} bytes)")

    # 清理
    shutil.rmtree(pack_dir, ignore_errors=True)


def sync_github():
    """把 github 目录同步到本地（脱敏后的代码）"""
    github_dir = ROOT / "github"
    if not github_dir.exists():
        print("\n[GitHub] github/ 目录不存在，跳过同步")
        return

    # 清理旧的
    for item in github_dir.rglob("*"):
        if item.is_file():
            item.unlink()

    # 复制源码（不含 dist/、密钥、构建产物）
    exclude_dirs = {"dist", "build", "github", "node_modules", ".git"}
    exclude_files = {".pem", ".crx", ".xpi", ".zip"}

    for item in ROOT.rglob("*"):
        if item.is_dir():
            if item.name in exclude_dirs:
                continue
            rel = item.relative_to(ROOT)
            dest = github_dir / rel
            dest.mkdir(parents=True, exist_ok=True)
        elif item.is_file():
            if item.suffix in exclude_files:
                continue
            if any(part in exclude_dirs for part in item.relative_to(ROOT).parts):
                continue
            rel = item.relative_to(ROOT)
            dest = github_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, dest)

    count = sum(1 for _ in github_dir.rglob("*") if _.is_file())
    print(f"\n[GitHub] 同步完成: {count} 个文件 -> github/")


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    target = sys.argv[1]
    DIST.mkdir(exist_ok=True)

    if target == "chrome":
        build_chrome()
    elif target == "firefox":
        build_firefox()
    elif target == "all":
        build_chrome()
        build_firefox()
    elif target == "github":
        sync_github()
    else:
        print(f"未知目标: {target}")
        sys.exit(1)

    print(f"\n构建产物目录: {DIST}")
    for f in sorted(DIST.iterdir()):
        if f.is_file():
            print(f"  {f.name} ({f.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
