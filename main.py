import json
import logging
import os
import secrets
import sqlite3
from threading import BoundedSemaphore, Thread
from queue import Queue
from contextlib import closing
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Header
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal
from agent import run, DEMO

load_dotenv()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
slots = BoundedSemaphore(2)
db = os.getenv("DB_PATH", "relay.db")
with closing(sqlite3.connect(db)) as conn:
    conn.execute(
        "CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, owner TEXT, body TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)"
    )
    conn.execute("CREATE INDEX IF NOT EXISTS recent ON runs(owner,id)")


class Task(BaseModel):
    goal: str = Field(min_length=3, max_length=650)
    mode: Literal["demo", "live"]


@app.middleware("http")
async def protect(request: Request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/config")
def config():
    return dict(
        demo=DEMO,
        live=bool(os.getenv("OPENAI_API_KEY")),
        locked=bool(os.getenv("RELAY_TOKEN")),
    )


@app.get("/runs")
def history(x_session: str = Header(pattern=r"^[a-f0-9]{32}$")):
    with closing(sqlite3.connect(db)) as conn:
        return [
            dict(json.loads(body), created=date)
            for body, date in conn.execute(
                "SELECT body,created FROM runs WHERE owner=? ORDER BY id DESC LIMIT 20",
                (x_session,),
            )
        ]


@app.post("/runs")
def start(
    task: Task,
    x_session: str = Header(pattern=r"^[a-f0-9]{32}$"),
    x_token: str = Header(default=""),
):
    if task.mode == "demo" and task.goal != DEMO or len(task.goal.strip()) < 3:
        raise HTTPException(400, "Choose the sample task or switch to live mode.")
    if task.mode == "live":
        if not config()["live"]:
            raise HTTPException(503, "Set OPENAI_API_KEY on the server.")
        if not secrets.compare_digest(
            x_token.encode(), os.getenv("RELAY_TOKEN", "").encode()
        ):
            raise HTTPException(403, "Check the workspace password.")
    if not slots.acquire(False):
        raise HTTPException(429, "Both workers are busy. Try again shortly.")
    queue = Queue()

    def worker():
        record = dict(goal=task.goal, mode=task.mode, steps=[])

        def emit(event):
            if "result" in event:
                record["steps"].append(event)
            queue.put(event)

        try:
            record["answer"] = run(task.goal, task.mode, emit)
            with closing(sqlite3.connect(db)) as conn:
                conn.execute(
                    "INSERT INTO runs(owner,body) VALUES (?,?)",
                    (x_session, json.dumps(record)),
                )
                conn.execute(
                    "DELETE FROM runs WHERE owner=? AND id NOT IN (SELECT id FROM runs WHERE owner=? ORDER BY id DESC LIMIT 20)",
                    (x_session, x_session),
                )
                conn.commit()
            queue.put({"answer": record["answer"]})
        except Exception as exc:
            logging.warning("Run failed (%s)", type(exc).__name__)
            queue.put(
                {
                    "error": "Run failed. Check the server log, database path, model access and API billing."
                }
            )
        finally:
            slots.release()
            queue.put(None)

    Thread(target=worker, daemon=True).start()

    def stream():
        for item in iter(queue.get, None):
            yield json.dumps(item) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


app.mount("/", StaticFiles(directory="static", html=True))
