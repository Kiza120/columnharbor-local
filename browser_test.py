"""Real Chromium QA; set CHROMIUM_PATH to an installed executable if needed."""
import json, os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parent
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    for size in [{"width":1440,"height":1080},{"width":390,"height":844}]:
        page=browser.new_page(viewport=size,accept_downloads=True)
        errors=[];network=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request",lambda r:network.append(r.url) if r.url.startswith(("http:","https:")) else None)
        page.goto((ROOT/"index.html").as_uri())
        page.get_by_role("button",name="Load synthetic order demo").click()
        expect(page.locator("#status")).to_contain_text("3 breaking / 3 warning(s)")
        assert page.locator("#rows tr").count()==7
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if size["width"]==1440: page.screenshot(path=str(ROOT/"dashboard.png"),full_page=True)
        with page.expect_download() as downloading: page.locator("#saveReport").click()
        report=json.loads(Path(downloading.value.path()).read_text())
        assert report["breaking"]==3 and report["warnings"]==3
        with page.expect_download() as downloading: page.locator("#saveContract").click()
        contract=json.loads(Path(downloading.value.path()).read_text())
        assert contract["key"]=="customer_id"
        page.locator("#clear").click()
        expect(page.locator("#results")).to_be_hidden()
        page.locator("#baseline").set_input_files(str(ROOT/"baseline.csv"))
        page.locator("#candidate").set_input_files(str(ROOT/"candidate.csv"))
        page.locator("#key").fill("customer_id")
        page.locator("#compare").click()
        expect(page.locator("#status")).to_contain_text("3 breaking / 3 warning(s)")
        with tempfile.TemporaryDirectory() as d:
            d=Path(d); snapshot=d/"contract.json";snapshot.write_text(json.dumps(contract))
            page.locator("#mode").select_option("contract")
            page.locator("#baseline").set_input_files(str(snapshot))
            page.locator("#candidate").set_input_files(str(ROOT/"candidate.csv"))
            page.locator("#compare").click()
            expect(page.locator("#status")).to_contain_text("3 breaking / 3 warning(s)")
            broken=d/"bad.csv";broken.write_text('a\n"unterminated')
            page.locator("#candidate").set_input_files(str(broken))
            page.locator("#compare").click()
            expect(page.locator("#status")).to_contain_text("Unterminated quoted field")
            expect(page.locator("#results")).to_be_hidden()
            expect(page.locator("#saveReport")).to_be_disabled()
            page.locator("#mode").select_option("csv")
            # Header resembling markup must be rendered as text, never executed.
            suspicious=d/"suspicious.csv";suspicious.write_text('id,<img src=x onerror=alert(1)>\nAAA,PRIVATE_CELL_1')
            page.locator("#key").fill("id")
            page.locator("#baseline").set_input_files(str(suspicious))
            page.locator("#candidate").set_input_files(str(suspicious))
            page.locator("#compare").click()
            expect(page.locator("#status")).to_contain_text("0 breaking / 0 warning(s)")
            assert page.locator("#rows img").count()==0
            assert "PRIVATE_CELL_1" not in page.locator("#results").inner_text()
            with page.expect_download() as downloading: page.locator("#saveReport").click()
            assert "PRIVATE_CELL_1" not in Path(downloading.value.path()).read_text()
        assert errors==[],errors
        assert network==[],network
        print("PASS:",size,"demo, import, report/contract export, saved contract, malformed data, markup safety, no raw cells, no HTTP(S) requests, no horizontal overflow")
        page.close()
    browser.close()
