# Verification — v0.1.0

Executed locally, 26 December 2026.

- Node v24.24.0: `npm test`: 21/21 successful tests (core and CLI). Includes malformed/quoted/multiline and bounded CSV, strict lexical typing, duplicate/blank keys, drift, policy switches, zero rows, contract validation and no raw data disclosure.
- Python 3.12.16 with Playwright, Chromium 158.0.8127.0: `CHROMIUM_PATH=/path/to/chromium python browser_test.py`: passed at desktop width 1440 and mobile width 390. Browser test exercises the actual offline HTML, synthetic demo, custom files, malformed data, markup safety, report and contract downloads and saved contract reuse; no HTTP(S) requests observed and no horizontal overflow. Screenshot generated from the real desktop execution.
- Initial browser test selected the prior demo key for a fixture that intentionally used a different header. Test corrected to select the fixture's actual key; the full desktop/mobile suite then passed. No application behavior was altered to conceal this mismatch.
- GitHub Actions workflow is supplied; hosted CI had not been run at the time of this report. Native mobile device, Firefox, WebKit and assistive-technology testing have not been performed.
- All datasets are synthetic. These tests are functional checks, not formal security certification or external user validation.

## Repeat

```bash
npm test
npm run build
python -m pip install playwright
python -m playwright install chromium
CHROMIUM_PATH=/path/to/chromium python browser_test.py
```

The optional browser QA requires a working Playwright-compatible Chromium binary. Runtime application requires no third-party package.
