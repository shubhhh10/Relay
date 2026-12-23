import os, tempfile, unittest, json
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage, ToolMessage
from langchain_openai import ChatOpenAI
from agent import run, DEMO
from research import TOOLS, slug

temp = tempfile.TemporaryDirectory()
os.environ["DB_PATH"] = temp.name + "/test.db"
from main import app


def message(name="package_info", pkg="flask", id="a"):
    return AIMessage(
        content="", tool_calls=[dict(name=name, args={"package": pkg}, id=id)]
    )


class Tests(unittest.TestCase):
    def test_bind(self):
        model = ChatOpenAI(
            api_key="placeholder",
            http_client=__import__("httpx").Client(trust_env=False),
        )
        self.assertEqual(len(model.bind_tools(list(TOOLS.values())).kwargs["tools"]), 4)

    def test_paths(self):
        for bad in ("..", "x/y", "a?", "file:", "", "a" * 101):
            with self.assertRaises(ValueError):
                slug(bad)

    def test_host(self):
        with self.assertRaises(ValueError):
            TOOLS["browse_page"].invoke(dict(site="other", topic="test"))

    @patch("research.fetch", return_value={"info": {"version": "2"}})
    def test_feedback(self, fetch):
        model = Mock()
        model.bind_tools.return_value.invoke.side_effect = [
            message(),
            message(id="b"),
            message("other", id="c"),
            AIMessage(content="done"),
        ]
        events = []
        self.assertEqual(run("test", "live", events.append, model), "done")
        fetch.assert_called_once()
        msgs = model.bind_tools.return_value.invoke.call_args.args[0]
        self.assertIsInstance(msgs[3], ToolMessage)
        self.assertIn('"version": "2"', msgs[3].content)
        self.assertIn("error", events[-1]["result"])

    @patch("research.fetch", side_effect=TimeoutError)
    def test_budget(self, fetch):
        model = Mock()
        model.bind_tools.return_value.invoke.side_effect = [
            message(pkg="p" + str(i), id=str(i)) for i in range(6)
        ]
        model.invoke.return_value = AIMessage(content="No evidence")
        self.assertEqual(run("test", "live", lambda x: None, model), "No evidence")
        self.assertEqual(fetch.call_count, 6)

    def test_stream(self):
        client = TestClient(app)
        h = {"X-Session": "1" * 32}
        data = {"mode": "demo", "goal": DEMO}
        result = client.post("/runs", json=data, headers=h)
        events = [json.loads(line) for line in result.text.splitlines()]
        self.assertIn("FastAPI", events[-1]["answer"])
        self.assertEqual(len(client.get("/runs", headers=h).json()[0]["steps"]), 4)
        self.assertEqual(
            client.get("/runs", headers={"X-Session": "2" * 32}).json(), []
        )
        self.assertEqual(client.post("/runs", json=data).status_code, 422)
        self.assertEqual(
            client.post("/runs", json=dict(data, goal="other"), headers=h).status_code,
            400,
        )
        with patch.dict(os.environ, OPENAI_API_KEY="dummy", RELAY_TOKEN="test"):
            self.assertEqual(
                client.post(
                    "/runs", json=dict(data, mode="live"), headers=h
                ).status_code,
                403,
            )


class WireTest(unittest.TestCase):
    @patch("research.fetch", return_value={"info": {"version": "1.2.3"}})
    def test_openai_protocol(self, fetch):
        import httpx

        requests = []

        def respond(request):
            body = json.loads(request.content)
            requests.append(body)
            if len(requests) == 1:
                self.assertEqual(len(body["tools"]), 4)
                msg = dict(
                    role="assistant",
                    content=None,
                    tool_calls=[
                        dict(
                            type="function",
                            id="call_1",
                            function=dict(
                                name="package_info", arguments='{"package":"sample"}'
                            ),
                        )
                    ],
                )
            else:
                observation = body["messages"][-1]
                self.assertEqual(observation["tool_call_id"], "call_1")
                self.assertIn("1.2.3", observation["content"])
                msg = dict(role="assistant", content="Sample 1.2.3 [1]")
            return httpx.Response(
                200,
                json=dict(
                    id="chatcmpl-test",
                    created=1,
                    model="gpt-4.1-mini",
                    object="chat.completion",
                    choices=[
                        dict(
                            index=0,
                            message=msg,
                            finish_reason=(
                                "tool_calls" if len(requests) == 1 else "stop"
                            ),
                        )
                    ],
                ),
            )

        with httpx.Client(
            transport=httpx.MockTransport(respond), trust_env=False
        ) as client:
            model = ChatOpenAI(
                api_key="test",
                http_client=client,
                model="gpt-4.1-mini",
                max_tokens=1000,
                max_retries=0,
            )
            self.assertEqual(
                run("Check sample", "live", lambda e: None, model), "Sample 1.2.3 [1]"
            )
            self.assertEqual(len(requests), 2)
