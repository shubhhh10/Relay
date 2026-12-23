# Verification and hosting

## Test report · 23 December 2026

Run `python -m unittest -v` in the activated environment. Seven tests passed in a fresh Linux Python 3.12 environment with the listed requirements.

| Check | Observed result |
|---|---|
| Schema binding | Four tools bound to ChatOpenAI |
| Identifier validation and host selection | Invalid inputs rejected in two tests |
| Feedback and deduplication | Repeated and unknown requests did not trigger new network calls |
| Budget | Six simulated failures then a forced final response |
| HTTP, persistence and access | Replay streamed four results, separate session was empty, invalid requests and wrong token rejected |
| OpenAI wire format | Mock HTTP transport received the tool schemas and matching observation in a second SDK request |
| External services | Live search for vector database repositories, FastAPI repository lookup, FastAPI and Flask metadata and GitHub HTML reads succeeded. A Flask PyPI HTML read failed extraction. |
| Browser | Headless Chromium at 1360 and 390 pixels. Opened help, replayed, expanded evidence, verified no horizontal overflow, downloaded text, refreshed, reopened history, switched theme and checked disabled live mode. Screenshots in README. |

No paid OpenAI request, Docker build, public deployment, Apple Silicon installation or Safari test was performed. The UI has no compile step. Python documentation and Wikipedia connectors need live verification. A successful replay only demonstrates the fixed example.

For live acceptance, set a key, run the README example, expand each call, compare the claims with the linked source, reload and export. Use the CLI as a control for package comparisons. Track correct version fields divided by checked fields, supported claims divided by factual claims, elapsed time, tool failures and API cost. Run the same prompts close together because repository data changes. Record unanswered fields too. Avoid scoring a missing answer as a success.

## Deployment

Keep the personal server on loopback. For remote use, a single Docker web service with persistent storage can serve both UI and API. A static frontend host alone cannot run this Python backend.

1. Keep .env, the database and private notes out of Git. Check `git status --short` and review staged files. Push only this project folder to your own repository.
2. With Docker installed, test locally using the commands below. Set RELAY_TOKEN to a long random ASCII password in .env before enabling the live API. Docker startup refuses a live key without that password. Use the password in the app's workspace field. Leave both secrets empty for replay only.
3. On a Docker host such as Render, create a web service connected to your repository, select the Dockerfile at the project root and keep its default start command. Configure /config as health path. The image reads PORT, default 8000.
4. Set OPENAI_MODEL, OPENAI_API_KEY and RELAY_TOKEN in the host's secret settings only if enabling live use. Mount a writable persistent volume at /data for SQLite. Ensure the container user relay can write there. Keep a single instance. With ephemeral storage, expect history loss on replacement.
5. Require HTTPS. Restrict access to trusted users through a private network or authenticated gateway and add rate limits before exposing a service. The shared password only protects live POST requests. Demo writes can consume disk. Disable proxy buffering and allow time for several model calls. Set usage alerts. Shared public access requires accounts and spending controls.
6. Deploy, check /config, run a replay from another device, reload and verify persistence across a restart. Test a wrong workspace password before a funded live run. Share only the actual HTTPS address after these checks.

```sh
docker build -t relay .
docker run --rm --env-file .env -p 127.0.0.1:8000:8000 -v relay-data:/data relay
```

Hosting, persistent disks and model usage may cost money. Free compute may sleep or time out. Start with local replay or the live CLI if cost matters.

## Troubleshooting

- Missing imports usually mean the terminal is using another Python interpreter. Run `python -m pip check` inside .venv.
- If Live stays disabled, check that .env is alongside main.py and restart. For an authentication error check the API project, model permissions and billing. Never print the key.
- A lookup error may mean a redirect, missing page, unexpected markup or rate limiting. Check spelling and try the repository page instead of a package page.
- If the stream arrives all at once, inspect the Network panel and proxy buffering. If history disappears, check local storage and DB_PATH permissions.
- For database cleanup, stop the server and back up the database before removing any records.

References · [LangChain ChatOpenAI](https://docs.langchain.com/oss/python/integrations/chat/openai) · [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling) · [GitHub REST](https://docs.github.com/en/rest) · [PyPI JSON](https://docs.pypi.org/api/json/)
