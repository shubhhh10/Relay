# Relay · Developer research desk

[Try the public website](https://relay-research-desk.glowingclout32.chatgpt.site)

Enter **Compare FastAPI and Flask** and select **Run research**. Expand Tool activity to check each source. Other examples include **Inspect pallets/flask** and **Find repositories for vector database**.

## Two implementations

| | Public website | Python agent |
|---|---|---|
| Location | docs/ | Repository root |
| Decision logic | Multinomial Naive Bayes, explicit repository parsing, BM25 retrieval and comparison rules | LangChain + OpenAI tool calls in live mode |
| Sources | PyPI, GitHub REST and raw README files | GitHub, PyPI, Wikipedia and Python documentation |
| Storage | Last 12 runs in the visitor's browser | SQLite |
| Credentials | None | Server API key for model inference only |

The public site runs independently of the Python server. It sends identifiers and search topics directly to public data services. The planner detects owner/project pairs and classifies other prompts using a local model fitted to 24 labelled examples. It follows GitHub links found in package metadata and checks the first search match. It supports up to two packages or repositories per comparison. Review the target preview before submitting. Free-form questions may be parsed incorrectly. Public API limits, missing README files or network restrictions can affect results. Selected examples have dated fallback records in samples.js. Each lookup is labelled.

To run the public edition locally, use `python3 -m http.server 8080 --directory docs` and open the local server on port 8080. The docs folder is also a standalone static site suitable for GitHub Pages. No secret or build command is required. Repository changes do not automatically update the linked deployment.

## Public v2 walkthrough

1. Run the prefilled comparison. Check Python requirements, versions, stars, language, last push and archived state side by side. A missing value appears as a dash. Click an evidence number to see the URL and observation that supplied a column.
2. Type **installation** under Search the evidence. The app indexes up to 100 passages from the first 90,000 characters of each fetched README and returns up to four matches. BM25 uses term frequency saturation and document length normalization (k1 = 1.2 and b = 0.75). Results are text excerpts with links. Verify commands in the upstream documentation before using them.
3. Use Copy task link to share a query and routing mode in a URL fragment. Recipients run a fresh lookup. This does not share history. Avoid confidential information. Print / PDF opens the browser print dialog. Export text includes source URLs.
4. Try **Find repositories for vector database**. Relay shows up to three matches, then inspects the first match and tries to read its README. Inspect any repository directly with **owner/project**. Stop cancels the current request. Per-source times include network and browser processing and may reflect caching.

### Evaluation and limitations

Run `node docs/test-engine.cjs` from the root with Node installed. The suite has eight assertions covering target parsing, passage extraction, ranking and empty inputs. The local intent classifier uses equal class priors, add-one smoothing and log likelihood. It chose the intended route for 15 of 16 small, hand-written examples, versus 8 of 16 for always selecting packages. These are development checks, not an estimate of performance on real users. The example **requirements for pytest** was misrouted. Choose Python packages manually and enter **pytest**. These checks do not evaluate the Python LLM. The hosted edition uses no OpenAI inference. The Python tests use a simulated model exchange.

The public app makes requests from the visitor's browser. Upstream outages and rate limits can lead to incomplete results. A repository may use a different README path. Package metadata is publisher-supplied. The report does not infer security or quality from star counts. Source timings are per lookup. History records may become stale. Use the time and evidence labels to distinguish new data from snapshots.

## Python edition

A developer research desk for choosing Python libraries. Ask for a comparison, watch the tool calls, then open the evidence behind the answer. Each run leaves a compact research brief you can export.

![Research desk in replay mode](desk1360.png)

[Mobile view](desk390.png) · [Completed comparison](run1360.png) · [Mobile result](run390.png)

## Run locally

Use Python 3.12. On a Mac open the unzipped Relay folder in VS Code and choose Terminal → New Terminal.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n .env.example .env
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Open [the local app](http://127.0.0.1:8000). Keep the terminal running. Use Control-C to stop. On later visits activate the environment and run the last command. If python3.12 is missing, install Python 3.12 from [Python.org](https://www.python.org/downloads/macos/) or use Homebrew with `brew install python@3.12`.

### Three ways to try it

1. **Offline replay** works after installation without internet. Run the fixed FastAPI and Flask example. Expand the four tool events. The calls and final recommendation are scripted using condensed PyPI and GitHub data captured on 23 December 2026.
2. **Free live baseline** runs in a second activated terminal. Try `python compare.py fastapi flask`. This fixed workflow discovers a repository from each package's metadata, checks GitHub and reads the page. It reports numbers and read status without model inference. Verify that the first GitHub link really belongs to the package.
3. **OpenAI live** uses an API account with billing and access to a tool-capable model. Edit the local .env file in VS Code, fill OPENAI_API_KEY and restart the server. OPENAI_MODEL defaults to gpt-4.1-mini. Select Live and try “Find two Python vector database projects on GitHub. Inspect recent activity, read their pages and recommend one for a local prototype.” Each round can incur charges. Set spending alerts and monitor usage. Never commit secrets or put a key in a prompt.

## How it works

```mermaid
flowchart TD
    A[Browser] -->|Goal| B[FastAPI]
    B --> C[LangChain message loop]
    C --> D[OpenAI]
    D -->|Tool requests| E[Validate name, arguments and budget]
    E --> F[Read public API or HTML]
    F -->|ToolMessage with call ID| C
    D -->|Final answer| B
    B --> G[(SQLite)]
    B -->|Stream events| A
```

- **agent.py** binds four typed tools to ChatOpenAI. The model chooses what to look up next based on the previous results. Each accepted invocation costs one of six slots. Duplicate argument sets are rejected. After six planning turns or six attempts, a final prompt requests a summary without tools. A model may finish early. Errors become observations so it can try an alternative.
- **research.py** contains GitHub repository search, GitHub metadata, PyPI metadata and a public HTML reader for GitHub repositories, PyPI projects, Wikipedia articles and Python standard library modules. The reader uses fixed HTTPS templates, rejects redirects and limits reads to 3 MB. It extracts up to 2,800 characters without executing JavaScript. No arbitrary URLs, browser clicks, login, writes or shell commands.
- **main.py** serves the UI and streams newline-delimited JSON from a worker queue. Two workers per process bound concurrency. Data is saved at completion. Closing a tab does not cancel an active run.
- **static/** contains semantic HTML, CSS, local SVG artwork and JavaScript. The browser reads stream chunks, keeps unfinished lines and inserts results as text. Only links constructed by the connectors are clickable.
- **snapshot.json** holds replay inputs. **compare.py** gives a deterministic baseline. **test_relay.py** exercises the backend without calling OpenAI.

## Interface and storage

GET /config returns demo text and live/locked flags. GET /runs returns recent records newest first. POST /runs accepts JSON with goal (3–650 characters) and mode (live or demo). Demo requires the exact goal from /config. Both runs routes require an X-Session header containing 32 lowercase hex characters, generated by the UI. Live POST also requires X-Token when RELAY_TOKEN is set.

Example live request body

```json
{"mode":"live","goal":"Check flask on PyPI and inspect pallets/flask on GitHub."}
```

Read each line separately. A tool start contains tool and args. Its result adds result with source and url or an error. The terminal event contains answer or error. A 200 stream can still end in an error. Check 400 for invalid demo input, 403 for access, 422 for validation, 429 for busy workers and 503 for missing configuration.

SQLite creates runs(id INTEGER PRIMARY KEY, owner TEXT, body TEXT, created TEXT) and an index on (owner,id) at startup. The body is a JSON document containing mode, goal, steps and answer. The last 20 successful runs per identifier remain. Clearing browser storage loses access without deleting server data. The identifier is a bearer secret, not a user login. Keep to personal use. Avoid proprietary prompts. The model receives the goal and observations. External services see lookup terms. Logs report exception types.

## Evaluation and deployment

See [verification and hosting](OPERATIONS.md). The project uses inference with an existing model, so there is no training dataset or accuracy score. Source numbers are model-generated and can be wrong. Read primary sources before choosing a dependency. HTML changes, anti-bot pages, truncated observations and upstream quotas can reduce coverage. Web text may contain misleading instructions. The tool boundary limits actions but cannot guarantee a correct answer.

## Roadmap

- **1.0** Research, inspect evidence, save history and export.
- **1.1 · Months 2–3** Add timing data, a short metadata cache and failed lookup retries with a shared budget.
- **2.0 · Months 4–6** Add version constraints and a reproducible benchmark for citation accuracy.
- **3.0 · Months 7–9** Add user accounts, quotas, cancellable jobs and PostgreSQL if usage warrants them.

Suggested license for original code is MIT after confirming ownership. Third-party data and excerpts retain their original terms. No license is granted by this recommendation.
