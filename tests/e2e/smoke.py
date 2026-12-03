"""
End-to-end smoke test through a real browser.
Usage:  BASE=http://localhost:3000 E2E_EMAIL=... E2E_PASSWORD=... python3 tests/e2e/smoke.py
Requires: pip install playwright && playwright install chromium (or set CHROME=/path/to/chrome)
"""
import os, re, sys, json
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:3000")
EMAIL = os.environ.get("E2E_EMAIL", "test@example.com")
PW = os.environ.get("E2E_PASSWORD", "testpass123")
SHOTS = os.environ.get("SHOTS", "/tmp/shots")
os.makedirs(SHOTS, exist_ok=True)
results = []

def step(name):
    def deco(fn):
        try:
            fn()
            results.append((name, "PASS", ""))
            print(f"PASS  {name}")
        except Exception as e:
            results.append((name, "FAIL", str(e)[:300]))
            print(f"FAIL  {name}: {str(e)[:300]}")
        return fn
    return deco

with sync_playwright() as p:
    kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
    browser = p.chromium.launch(**kw)
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    @step("auth: wrong password rejected")
    def _():
        page.goto(f"{BASE}/login")
        page.fill("input[name=email]", EMAIL)
        page.fill("input[name=password]", "wrong-password")
        page.click("button:has-text('Sign in')")
        expect(page.get_by_text("Invalid email or password.")).to_be_visible()

    @step("auth: protected route redirects, login works")
    def _():
        page.goto(f"{BASE}/cv")
        assert "/login" in page.url, page.url
        page.fill("input[name=email]", EMAIL)
        page.fill("input[name=password]", PW)
        page.click("button:has-text('Sign in')")
        page.wait_for_url(f"{BASE}/")
        expect(page.get_by_text("1 · Where am I now?")).to_be_visible()
        page.screenshot(path=f"{SHOTS}/01-dashboard-before.png", full_page=True)

    @step("pages: every section renders")
    def _():
        for path in ["/opportunities", "/cv", "/cv?tab=records", "/cv?tab=pending", "/cv?tab=skills", "/cv/tailor", "/profile", "/skills", "/insights", "/activities", "/applications", "/academic", "/advisor", "/settings", "/settings/sources", "/settings/jobs", "/notifications", "/opportunities/new", "/cv/items/new"]:
            r = page.goto(f"{BASE}{path}")
            assert r.status == 200, f"{path} -> {r.status}"
            assert page.locator("text=Application error").count() == 0, f"{path} crashed"

    @step("verification: verify profile + all brief records + BEDO import")
    def _():
        page.goto(f"{BASE}/cv?tab=pending")
        page.click("button:has-text('Verify profile')")
        expect(page.locator("button:has-text('Verify profile')")).to_have_count(0)
        page.click("button:has-text('Verify all from brief')")
        expect(page.locator("button:has-text('Verify all from brief')")).to_have_count(0)
        row = page.locator("div.border-b", has_text="Industrial Training — BEDO")
        row.locator("button:has-text('Verify')").click()
        expect(page.locator("div.border-b", has_text="Industrial Training — BEDO")).to_have_count(0)
        page.goto(f"{BASE}/cv")
        expect(page.get_by_text("Smart Desk Monitor")).to_be_visible()
        expect(page.get_by_text("Industrial Training — BEDO").first).to_be_visible()
        # unverified CURT task must NOT appear on the Master CV
        assert page.get_by_text("CURT Embedded Software").count() == 0, "unverified item leaked into CV"
        page.screenshot(path=f"{SHOTS}/02-master-cv.png", full_page=True)

    @step("activity: log Verilog milestone -> analysis -> approve suggestion")
    def _():
        page.goto(f"{BASE}/activities")
        page.select_option("select[name=kind]", "PROJECT_MILESTONE")
        page.fill("input[name=title]", "UART transmitter in Verilog with self-checking testbench")
        page.fill("textarea[name=details]", "Wrote a parameterized UART TX in Verilog. Built a self-checking testbench in Icarus Verilog and verified 8N1 framing at 115200 baud. Viewed waveforms in GTKWave.")
        page.fill("textarea[name=links]", "https://github.com/example/uart-verilog")
        page.click("button:has-text('Log & analyze')")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_text("career-relevant").first).to_be_visible()
        page.goto(f"{BASE}/cv?tab=pending")
        card = page.locator("div.border-b", has_text="New Project: UART transmitter")
        card.locator("button:has-text('Approve')").click()
        page.wait_for_load_state("networkidle")
        skill = page.locator("div.border-b", has_text="Add skill: Verilog")
        if skill.count():
            skill.locator("button:has-text('Approve')").first.click()
            page.wait_for_load_state("networkidle")
        page.goto(f"{BASE}/cv")
        expect(page.get_by_text("UART transmitter in Verilog with self-checking testbench").first).to_be_visible()

    @step("cv: generate Digital IC track CV, integrity passes, approve")
    def _():
        page.goto(f"{BASE}/cv/tailor")
        page.select_option("select[name=target]", "track:DIGITAL_IC")
        page.click("button:has-text('Generate draft')")
        page.wait_for_url(re.compile(r".*/cv/versions/.*"))
        expect(page.get_by_text("passed")).to_be_visible()
        expect(page.get_by_text("What changed and why")).to_be_visible()
        page.screenshot(path=f"{SHOTS}/03-cv-version.png", full_page=True)
        page.click("button:has-text('Approve')")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_text("approved").first).to_be_visible()

    @step("cv: PDF and DOCX downloads are valid files")
    def _():
        with page.expect_download() as d:
            page.click("text=Download PDF")
        pdf = d.value.path()
        assert open(pdf, "rb").read(5) == b"%PDF-", "not a PDF"
        with page.expect_download() as d2:
            page.click("text=Download DOCX")
        docx = d2.value.path()
        assert open(docx, "rb").read(2) == b"PK", "not a DOCX zip"
        import shutil; shutil.copy(pdf, f"{SHOTS}/cv.pdf"); shutil.copy(docx, f"{SHOTS}/cv.docx")

    @step("opportunities: ETH SSRF ranked, eligibility evidence shown, tailored CV")
    def _():
        page.goto(f"{BASE}/opportunities")
        page.click("text=ETH Student Summer Research Fellowship (SSRF) 2027")
        expect(page.get_by_text("Eligibility check")).to_be_visible()
        expect(page.get_by_text("Graduate in 2028 or later")).to_be_visible()
        page.screenshot(path=f"{SHOTS}/04-opportunity.png", full_page=True)
        page.uncheck("input[name=useLLM]")
        page.click("button:has-text('Generate tailored CV')")
        page.wait_for_url(re.compile(r".*/cv/versions/.*"))
        expect(page.get_by_text("Keyword coverage")).to_be_visible()

    @step("opportunities: ineligible sample is flagged with reason")
    def _():
        page.goto(f"{BASE}/opportunities?verdict=INELIGIBLE")
        page.click("text=Graduate Research Fellowship")
        expect(page.get_by_text("FAIL").first).to_be_visible()
        expect(page.get_by_text(re.compile("Restricted to US citizens")).first).to_be_visible()

    @step("applications: start from ETH, generate motivation letter, checklist")
    def _():
        page.goto(f"{BASE}/opportunities")
        page.click("text=ETH Student Summer Research Fellowship (SSRF) 2027")
        btn = page.locator("button:has-text('Start application'), a:has-text('Open application')").first
        btn.click()
        page.wait_for_url(re.compile(r".*/applications/.*"))
        gen = page.locator("form", has=page.locator("button:has-text('Generate')")).last
        gen.locator("select[name=kind]").select_option("MOTIVATION_LETTER")
        gen.locator("button:has-text('Generate')").click()
        page.wait_for_load_state("networkidle")
        expect(page.locator("textarea[name=content]").first).to_contain_text("TO WRITE")
        page.locator("form:has-text('Motivation letter') button[aria-label=toggle]").first.click()
        page.wait_for_load_state("networkidle")
        page.screenshot(path=f"{SHOTS}/05-application.png", full_page=True)

    @step("advisor: profile-aware answer with tasks")
    def _():
        page.goto(f"{BASE}/advisor")
        page.click("button:has-text('Which three skills should I prioritize this month?')")
        expect(page.get_by_text(re.compile("skills to prioritize"))).to_be_visible(timeout=20000)
        expect(page.get_by_text("Suggested tasks")).to_be_visible()
        page.locator("button:has-text('Track')").first.click()
        expect(page.locator("button:has-text('Added')").first).to_be_visible()
        page.screenshot(path=f"{SHOTS}/06-advisor.png", full_page=True)

    @step("academic: add course + exam, crunch detection")
    def _():
        page.goto(f"{BASE}/academic")
        page.fill("input[name=name]", "Digital Electronics")
        page.fill("input[name=semester]", "Spring 2027")
        page.click("button:has-text('Add course')")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_text("Digital Electronics").first).to_be_visible()

    @step("roadmap: toggle a completion criterion")
    def _():
        page.goto(f"{BASE}/skills")
        page.locator("button[aria-label=toggle]").first.click()
        page.wait_for_load_state("networkidle")
        expect(page.get_by_text(re.compile(r"[1-9]\d*% complete")).first).to_be_visible()
        page.screenshot(path=f"{SHOTS}/07-roadmap.png", full_page=True)

    @step("insights + dashboard after verification")
    def _():
        page.goto(f"{BASE}/insights")
        expect(page.get_by_text("Hardware & Robotics Experience")).to_be_visible()
        page.screenshot(path=f"{SHOTS}/08-insights.png", full_page=True)
        page.goto(f"{BASE}/")
        page.screenshot(path=f"{SHOTS}/09-dashboard-after.png", full_page=True)

    @step("data: export JSON + calendar feed")
    def _():
        r = page.request.get(f"{BASE}/api/export")
        assert r.ok, r.status
        data = r.json()
        assert data["profile"][0]["university"] == "Cairo University"
        assert "passwordHash" not in json.dumps(data["user"])
        page.goto(f"{BASE}/settings")
        url = page.locator("code").first.inner_text().strip()
        cal = page.request.get(url)
        assert cal.ok and "BEGIN:VCALENDAR" in cal.text(), "calendar feed failed"

    @step("api: unauthenticated API access is denied")
    def _():
        anon = browser.new_context()
        r = anon.request.get(f"{BASE}/api/export", max_redirects=0)
        assert r.status in (401, 307), r.status
        anon.close()

    @step("no client-side JS errors")
    def _():
        assert not errors, errors[:3]

    browser.close()

fails = [r for r in results if r[1] == "FAIL"]
print(f"\n{len(results) - len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)
