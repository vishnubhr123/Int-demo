"""Independent check (dev only, not shipped): pyx12 reads every 997 / 999 that NexBridge's tests generated.

Usage:
  pip install pyx12
  set NB_ORACLE_OUT=<folder> and run: dotnet test tests/Engine.Formats.X12.Tests
  python tests/oracle/x12_oracle.py <folder>

pyx12 has HIPAA maps only: its 997 map accepts only healthcare group codes in AK101 (HC, HP, HS, HB, HR, HN, HI, BE, RA ...),
and it has no 5010 997 map. Such files are reported as SKIP, not as failures.
Exits with 1 when pyx12 reports an error in any checked file.
"""
import glob, os, re, subprocess, sys

HIPAA_GROUPS = {"HC", "HP", "HS", "HB", "HR", "HN", "HI", "BE", "RA", "FA"}

def skip_reason(text):
    ak1 = re.search(r"AK1\*([A-Z]{2})", text)
    if ak1 and ak1.group(1) not in HIPAA_GROUPS: return f"retail acknowledgment (AK101 {ak1.group(1)}): pyx12 has HIPAA maps only"
    if "ST*999" in text: return None
    if re.search(r"GS\*FA\*[^~]*\*005010~", text): return "5010 997: pyx12 has no 997.5010 map"
    return None

def main(folder):
    files = sorted(glob.glob(os.path.join(folder, "*.x12")))
    if not files:
        print("no files in", folder); return 2
    failed = checked = 0
    for f in files:
        why = skip_reason(open(f, encoding="ascii", errors="replace").read())
        if why:
            print("SKIP " + os.path.basename(f) + "  " + why); continue
        checked += 1
        r = subprocess.run([sys.executable, "-m", "pyx12.scripts.x12valid", f], capture_output=True, text=True)
        out = (r.stdout + r.stderr).strip()
        ok = re.search(r":\s*OK\s*$", out) is not None
        errors = [l for l in out.splitlines() if "ERROR" in l or "Failure" in l]
        print(("OK   " if ok else "FAIL ") + os.path.basename(f) + ("" if ok else "  " + " | ".join(errors)[:600]))
        failed += 0 if ok else 1
    print(f"{checked - failed} of {checked} checked files read without errors by pyx12 ({len(files) - checked} skipped)")
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("NB_ORACLE_OUT", "oracle-out")))
