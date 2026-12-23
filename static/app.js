const $ = (id) => document.getElementById(id);
const goal = $("goal"),
  mode = $("mode"),
  note = $("note"),
  submit = $("submit");
const session = (localStorage.relaySession ||= crypto
  .randomUUID()
  .replaceAll("-", ""));
const headers = { "X-Session": session, "Content-Type": "application/json" };
let config,
  busy = false,
  report;
function theme(dark) {
  document.body.classList.toggle("dark", dark);
  localStorage.relayTheme = dark ? "dark" : "light";
}
theme(localStorage.relayTheme === "dark");
$("theme").onclick = () => theme(!document.body.classList.contains("dark"));
$("help").onclick = () => document.querySelector("dialog").showModal();
$("close").onclick = () => document.querySelector("dialog").close();
function setup(value, text) {
  if (busy) return;
  mode.value = value;
  const demo = value === "demo";
  goal.readOnly = demo;
  goal.value = demo ? config.demo : text;
  $("token").hidden = demo || !config.locked;
  submit.textContent = demo ? "Run replay　↗" : "Run agent　↗";
  submit.disabled = !demo && !config.live;
  note.textContent = demo
    ? "Recorded example · No API key or live requests. Switch to Live for your own task."
    : config.live
      ? "Live research uses OpenAI API credits. Keep sensitive data out of your prompt."
      : "Live mode needs OPENAI_API_KEY in the server .env file. Restart after setting it.";
  $("starter").hidden = false;
  $("results").hidden = true;
  $("steps").replaceChildren();
}
function step(event) {
  const row = document.createElement("details"),
    title = document.createElement("summary");
  const r = event.result;
  title.textContent =
    (r.source ? "[" + r.source + "] " : "Failed · ") +
    event.tool.replaceAll("_", " ") +
    "　 /　 " +
    Object.values(event.args).join(" · ");
  row.append(title);
  if (r.url) {
    const link = document.createElement("a");
    link.href = r.url;
    link.textContent = "Open source ↗";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    row.append(link);
  }
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(r, null, 2);
  row.append(pre);
  $("steps").append(row);
}
function display(item) {
  report = item;
  $("starter").hidden = true;
  $("results").hidden = false;
  $("answer").textContent = item.answer;
  $("save").hidden = false;
  $("steps").replaceChildren();
  item.steps.forEach(step);
  note.textContent =
    (item.mode === "demo"
      ? "Recorded replay · Prepared answer"
      : "OpenAI · Live run") +
    " · " +
    item.steps.length +
    " tool events" +
    (item.created ? " · " + item.created + " UTC" : "");
}
$("save").onclick = () => {
  const a = document.createElement("a");
  const file = [
    report.mode,
    report.goal,
    report.answer,
    ...report.steps.map((s) => JSON.stringify(s, null, 2)),
  ];
  a.href = URL.createObjectURL(
    new Blob([file.join("\n\n")], { type: "text/plain" }),
  );
  a.download = "relay-brief.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
async function recent() {
  const response = await fetch("/runs", { headers });
  if (!response.ok) throw Error("Cannot load recent runs");
  const runs = await response.json();
  $("history").replaceChildren();
  if (!runs.length) $("history").textContent = "No saved runs yet.";
  runs.forEach((item) => {
    const button = document.createElement("button");
    button.textContent = item.goal;
    button.title = item.goal;
    button.onclick = () => {
      if (!busy) {
        setup(item.mode, item.goal);
        display(item);
      }
    };
    $("history").append(button);
  });
}
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  if (busy || submit.disabled) return;
  const item = { goal: goal.value, mode: mode.value, steps: [] };
  busy = submit.disabled = goal.disabled = mode.disabled = true;
  $("starter").hidden = $("save").hidden = true;
  $("results").hidden = false;
  $("steps").replaceChildren();
  $("answer").textContent = "Collecting evidence…";
  $("answer").classList.add("busy");
  note.textContent = "Starting research…";
  try {
    const response = await fetch("/runs", {
      method: "POST",
      headers: {
        ...headers,
        "X-Token": $("token").hidden ? "" : $("token").value,
      },
      body: JSON.stringify(item),
    });
    if (!response.ok) {
      const data = await response.json();
      throw Error(
        typeof data.detail === "string" ? data.detail : "Check your task.",
      );
    }
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (event.answer) item.answer = event.answer;
        else if (event.result) {
          item.steps.push(event);
          step(event);
        } else {
          note.textContent =
            (item.mode === "demo" ? "Replaying " : "Running ") +
            event.tool.replaceAll("_", " ") +
            "…";
          if (item.mode === "demo")
            await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    }
    if (!item.answer) throw Error("Connection interrupted.");
    display(item);
    await recent().catch(() => {
      $("history").textContent = "History unavailable.";
    });
  } catch (err) {
    note.textContent = "Run interrupted";
    $("answer").textContent = err.message;
  } finally {
    busy = submit.disabled = goal.disabled = mode.disabled = false;
    $("answer").classList.remove("busy");
  }
};
async function init() {
  config = await (await fetch("/config")).json();
  setup(config.live ? "live" : "demo", config.demo);
  mode.onchange = () => setup(mode.value, "");
  $("fresh").onclick = () => {
    if (!busy) {
      setup("live", "");
      goal.focus();
    }
  };
  const tasks = [
    ["Compare frameworks", config.demo],
    [
      "Discover projects",
      "Find two vector database projects on GitHub. Check activity and compare their use cases.",
    ],
    [
      "Read documentation",
      "Read the Python sqlite3 documentation and explain how to save a research task.",
    ],
  ];
  tasks.forEach(([label, text], i) => {
    const button = document.createElement("button"),
      b = document.createElement("b");
    b.textContent = "0" + (i + 1) + "　" + label + " ↗";
    button.append(b, text);
    button.onclick = () => setup(i || config.live ? "live" : "demo", text);
    $("examples").append(button);
  });
  await recent();
}
init().catch(
  () =>
    (note.textContent =
      "Cannot reach Relay. Start the Python server and reload."),
);
