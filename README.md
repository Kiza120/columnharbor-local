# ColumnHarbor Local

**Catch CSV contract drift before it breaks your pipeline.**

A lightweight, local-first CSV contract and batch review tool for analysts, data engineers and small teams. Compare a known-good export with a new one, decide which changes should block ingestion, and save a reusable contract for the next run. No account, upload, hosted service or runtime dependencies.

![Actual application screenshot with synthetic data](dashboard.png)

## Why this exists

Upstream exports can silently add, remove or reorder columns, change inferred types, or introduce missing values and duplicate keys. [Microsoft's schema drift documentation](https://github.com/MicrosoftDocs/azure-docs/blob/main/articles/data-factory/concepts-data-flow-schema-drift.md) describes the fragility of fixed ETL schemas. [pandas issue #56480](https://github.com/pandas-dev/pandas/issues/56480) illustrates mixed-type inference problems, while [issue #54665](https://github.com/pandas-dev/pandas/issues/54665) discusses loss of leading zeros. These are concrete examples of a known engineering problem, not claims about the current status of those issues.

Existing tools already solve parts of this problem: [Great Expectations](https://docs.greatexpectations.io/docs/reference/learn/data_quality_use_cases/schema/) supports broader data quality rules; [OpenMetadata data contracts](https://docs.open-metadata.org/v2.1.x/how-to-guides/data-contracts) cover organizational contracts; [SchemaGlow](https://github.com/goutamadwant/schemaglow) and [dsdiff](https://github.com/jmweb-org/dsdiff) address schema and dataset comparison. ColumnHarbor's deliberately narrow positioning is a dependency-free offline browser and CLI with the same deterministic CSV rules, whole-file bounded inspection, leading-zero identifiers preserved as text, reusable JSON contracts and reports without cell values. It is not a novel data quality methodology or evidence of guaranteed popularity.

## Try it

1. Download/open `index.html` in a modern browser. It works without a network connection.
2. Select **Load synthetic order demo**.
3. Review findings, column-level evidence and null-rate changes. Export the report and reusable contract as JSON.
4. Compare your own two CSV files, or switch to **Saved contract** to review another batch locally.

The synthetic order demo deliberately returns **3 breaking findings and 3 warnings**: an incompatible price value, missing region and duplicate customer ID; an increased null rate, added source column and changed shared-column order. This is intentionally a failed batch, not a bug. Both datasets are synthetic examples.

### CLI (Node.js 20+)

No package installation is required.

```bash
node cli.mjs compare baseline.csv candidate.csv --key=customer_id
node cli.mjs contract baseline.csv --key=customer_id > baseline-contract.json
node cli.mjs check baseline-contract.json candidate.csv
node cli.mjs compare baseline.csv baseline.csv --key=customer_id
npm test
npm run build
```

JSON is sent to standard output. Exit codes: **0** = pass or warnings only, **1** = invalid input/usage, **2** = breaking findings (or warnings when `--fail-warn` is set).

Options: `--key=column`, `--null-pp=5`, `--row-pct=20`, `--strict-order`, `--deny-added`, `--fail-warn`, `--semicolon`, `--tab`. Use the same selected delimiter for both files; when checking a saved contract, select the candidate's delimiter explicitly. The contract stores policy, not delimiter.

## Review model

| Check | Default result |
|---|---|
| Expected column missing, previously unseen lexical type | Breaking |
| Empty candidate; selected key blank or repeated | Breaking |
| Added column, changed shared-column order | Warning, optionally breaking |
| Null rate increases above 5 percentage points; previously populated column becomes fully null | Warning |
| Absolute row count change above 20%; a previously all-null baseline column receives a non-null type | Warning |

Threshold comparisons are strictly greater than the specified threshold (with a tiny floating-point tolerance). Lexical types are integer, decimal, boolean (true/false), valid ISO calendar date (YYYY-MM-DD), and text; whitespace-only means null. Values like `00123` remain text. A decimal contract accepts integers, but an integer-only baseline flags later decimals. No conversion or truncation is performed. Keys are compared as exact strings; whitespace-only keys are blank. A sampled contract is descriptive: a bad or unrepresentative baseline can encode bad assumptions.

## Architecture and privacy

```
CSV files  →  strict bounded parser  →  lexical profile  →  baseline contract
                              candidate profile + contract  →  drift report
                                  shared core.mjs
                            ↙                         ↘
                     Node CLI                    Offline HTML
```

The build script embeds the same checked-in core into the offline HTML. Input data is retained in process/browser memory only; the app does not intentionally persist or transmit it and has CSP restrictions on network access. Reports and contracts contain metadata, not cell values. Review exported schema names and aggregates before sharing: they may still be sensitive. The application cannot control browser extensions, operating-system caches, download storage or a compromised host.

## Limitations

- UTF-8 only; comma, semicolon or tab; 5 MiB, 50,000 data rows, 128 columns and 500,000 total cells maximum per CSV. No streaming, Excel/XLSX, Parquet, database integration or huge-data support. Headers must be unique, trimmed and nonempty. Ragged and malformed records are rejected.
- Lexical inference is not a database type, numeric-range, date-time, currency, locale, precision or semantic validation. Literal `NULL`/ `NA` are text, not null. Composite keys and business-rule validation are outside this release.
- No distribution drift testing, change impact/lineage analysis, statistical inference, or production performance claims. A valid batch is not proof of correct data.
- Browser QA was performed in Chromium desktop and mobile-width viewport, not a native mobile device, Firefox, WebKit or screen-reader session. See [verification](VERIFICATION.md).
- Project is an educational v0.1.0; it is not production certification. Development was AI-assisted; source and results should be reviewed before operational use. License selection has not been made.

## Files

`core.mjs`: parser, type/profile logic and contract checks; `cli.mjs`: file/command adapter; `web.template.html` + `build.mjs`: offline UI build; `index.html`: standalone application; `*.test.mjs` and `browser_test.py`: reproducible tests; CSV examples are synthetic.
