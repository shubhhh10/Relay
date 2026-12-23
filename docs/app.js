const $ = (id) => document.getElementById(id);
const tasks = [
  ["Compare packages", "Compare FastAPI and Flask"],
  ["Inspect a repository", "Inspect fastapi/fastapi"],
  ["Discover projects", "Find repositories for vector database"],
];
const goal = $("goal"),
  note = $("note"),
  submit = $("submit");
const api = "https://api.github.com/";
let busy = false,
  current,
  historyList = [];
try {
  historyList = JSON.parse(localStorage.relayRuns || "[]");
  document.body.classList.toggle("dark", localStorage.relayTheme === "dark");
} catch {}
function element(tag, text) {
  let e = document.createElement(tag);
  e.textContent = text;
  return e;
}
let controller,
  stopped = false;
function route(s) {
  const m = $("mode").value;
  if (m === "search") return ["Repository discovery", s ? [s] : []];
  if (m === "package")
    return [
      "Python packages",
      (s.toLowerCase().match(/[a-z0-9_][a-z0-9_.-]*/g) || [])
        .filter(
          (x) =>
            ![
              "compare",
              "vs",
              "and",
              "with",
              "versus",
              "requirements",
              "for",
              "version",
              "latest",
              "package",
              "of",
              "check",
              "get",
            ].includes(x),
        )
        .slice(0, 2),
    ];
  return plan(s);
}
function preview() {
  const [type, inputs] = route(goal.value.trim());
  note.textContent = inputs.length
    ? type + " · " + inputs.join(" / ")
    : "Enter package names, owner/project or a search topic.";
  submit.disabled = !inputs.length || busy;
  $("share").disabled = submit.disabled;
}
function showTable() {
  const box = $("matrix");
  box.replaceChildren();
  if (!current.rows?.length) return;
  const table = element("table", "");
  const header = element("tr", "");
  header.append(element("th", "Metric"));
  current.rows.forEach((r) => header.append(element("th", r.name)));
  table.append(header);
  for (const [key, title] of Object.entries({
    version: "Version",
    python: "Python",
    stars: "Stars",
    push: "Last push",
    language: "Language",
    archived: "Archived",
    source: "Evidence",
  })) {
    if (!current.rows.some((r) => r[key] != null)) continue;
    const tr = element("tr", "");
    tr.append(element("th", title));
    for (const r of current.rows) {
      const td = element("td", r[key] ?? "—");
      if (key === "source") {
        td.textContent = "";
        for (const i of r.source) {
          const b = element("button", "[" + i + "]");
          b.onclick = () => {
            const item = $("steps").children[i - 1];
            item.open = true;
            item.scrollIntoView({ block: "center" });
          };
          td.append(b);
        }
      }
      tr.append(td);
    }
    table.append(tr);
  }
  box.append(table);
}
function matches() {
  const box = $("matches");
  box.replaceChildren();
  if (!$("query").value.trim()) {
    box.append(
      element(
        "p",
        "Search across the retrieved README passages. Results link to the original source.",
      ),
    );
    return;
  }
  const hits = rank($("query").value, current.docs);
  if (!hits.length)
    box.append(
      element(
        "p",
        "No passages matched. Try a word used in the documentation.",
      ),
    );
  for (const hit of hits) {
    const a = element("a", hit.name + " · [" + hit.id + "]");
    a.href = current.steps[hit.id - 1].url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const block = element("blockquote", hit.text);
    block.append(a);
    box.append(block);
  }
}
$("query").oninput = matches;
function edit(text, mode = "auto") {
  if (busy) return;
  $("mode").value = mode;
  goal.value = text;
  $("query").value = "";
  $("starter").hidden = false;
  $("results").hidden = true;
  preview();
}
function recent() {
  $("history").replaceChildren();
  if (!historyList.length)
    $("history").append(element("p", "Your research will appear here."));
  historyList.forEach((r) => {
    const b = element("button", r.goal);
    b.title = r.goal;
    b.onclick = () => {
      if (!busy) {
        edit(r.goal, r.mode || "auto");
        current = r;
        render(true);
      }
    };
    $("history").append(b);
  });
}
function render(done = false) {
  $("starter").hidden = true;
  $("results").hidden = false;
  $("exports").hidden = !done;
  $("reader").hidden = !done || !current.docs?.length;
  if (done && current.docs?.length) matches();
  showTable();
  $("answer").textContent = current.brief || "Gathering evidence…";
  $("steps").replaceChildren();
  for (const step of current.steps) {
    const row = element("details", "");
    row.append(
      element(
        "summary",
        "[" +
          (current.steps.indexOf(step) + 1) +
          "] " +
          step.label +
          "  ·  " +
          step.status +
          (step.ms != null ? " · " + step.ms + " ms" : ""),
      ),
    );
    const link = element("a", "Open source");
    link.href = step.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    row.append(link, element("pre", step.detail));
    $("steps").append(row);
  }
  const count = current.steps.filter((s) => s.status === "Live").length;
  const saved = current.steps.filter((s) =>
    s.status.startsWith("Snapshot"),
  ).length;
  if (done)
    note.textContent = [
      new Date(current.time).toLocaleString(),
      count + " live lookups at run time",
      saved ? saved + " saved samples" : "",
      current.steps.length - count - saved
        ? current.steps.length - count - saved + " unavailable"
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
}
async function lookup(url, label, format, raw = false) {
  if (stopped) throw Error("Stopped");
  const start = performance.now();
  note.textContent = "Checking " + label + "…";
  let data,
    status = "Live";
  const ctrl = (controller = new AbortController()),
    timer = setTimeout(() => ctrl.abort(), 6500);
  try {
    const response = await fetch(url, {
      signal: ctrl.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    data = raw ? await response.text() : await response.json();
  } catch {
    if (stopped) throw Error("Stopped");
    data = samples[url];
    status = data ? "Snapshot · 23 Dec 2026" : "Unavailable";
  } finally {
    clearTimeout(timer);
  }
  let detail = "Connection, rate limit or missing record. Try again later.";
  if (data)
    try {
      detail = format(data);
    } catch {
      data = null;
      status = "Unavailable";
    }
  current.steps.push({
    url,
    label,
    status,
    detail,
    ms: Math.round(performance.now() - start),
  });
  render();
  return data;
}
function stats(d) {
  return (
    d.full_name +
    " · " +
    d.stargazers_count.toLocaleString() +
    " stars · " +
    (d.language || "Language unknown") +
    " · Last push " +
    d.pushed_at.slice(0, 10) +
    (d.archived ? " · Archived" : "") +
    "\n" +
    (d.description || "")
  );
}
async function inspect(name, row) {
  const d = await lookup(api + "repos/" + name, "GitHub · " + name, stats);
  if (!d) return null;
  const id = current.steps.length;
  if (!row) {
    row = { name, source: [] };
    current.rows.push(row);
  }
  row.source.push(id);
  Object.assign(row, {
    stars: d.stargazers_count.toLocaleString(),
    push: d.pushed_at.slice(0, 10),
    language: d.language,
    archived: d.archived ? "Yes" : "No",
  });
  const excerpt = (text) =>
    text
      .replace(/<[^>]*>/g, " ")
      .replace(/!?\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 600);
  const raw = await lookup(
    "https://raw.githubusercontent.com/" + name + "/HEAD/README.md",
    "README · " + name,
    excerpt,
    true,
  );
  if (raw) {
    const id = current.steps.length;
    row.source.push(id);
    for (const text of passages(raw)) current.docs.push({ text, name, id });
  }
  return d;
}
async function research() {
  const [type, targets] = route(current.goal);
  if (type === "Repository discovery") {
    const url =
      api + "search/repositories?" + new URLSearchParams({ q: targets[0] });
    const data = await lookup(url, "GitHub search", (d) =>
      d.items.slice(0, 3).map(stats).join("\n\n"),
    );
    if (!data)
      return "Search unavailable. Try the vector database example or check your connection.";
    if (!data.items.length) return "No repositories matched. Try fewer words.";
    const list = data.items.slice(0, 3);
    for (const d of list)
      current.rows.push({
        name: d.full_name,
        stars: d.stargazers_count.toLocaleString(),
        push: d.pushed_at.slice(0, 10),
        language: d.language,
        archived: d.archived ? "Yes" : "No",
        source: [1],
      });
    await inspect(list[0].full_name, current.rows[0]);
    return (
      "Top GitHub matches for “" +
      targets[0] +
      "”\n\n" +
      list.map(stats).join("\n\n") +
      "\n\nThe first match was selected for closer inspection. Expand Tool activity for the evidence."
    );
  }
  const paragraphs = [],
    repos = [],
    packages = [];
  for (const target of targets) {
    let name = target,
      row;
    if (type === "Python packages") {
      const data = await lookup(
        "https://pypi.org/pypi/" + target + "/json",
        "PyPI · " + target,
        (d) =>
          [
            d.info.name,
            d.info.version,
            d.info.requires_python || "Python requirement unspecified",
            d.info.summary,
          ].join(" · "),
      );
      if (!data) {
        paragraphs.push(
          target +
            " · No package data available. Check the spelling or try again later.",
        );
        continue;
      }
      const p = data.info;
      packages.push(p);
      row = {
        name: p.name,
        version: p.version,
        python: p.requires_python,
        source: [current.steps.length],
      };
      current.rows.push(row);
      paragraphs.push(
        p.name +
          " " +
          p.version +
          " · Python " +
          (p.requires_python || "requirement unspecified") +
          "\n" +
          (p.summary || ""),
      );
      const urls = Object.entries(p.project_urls || {}).sort(
        ([a], [b]) =>
          Number(/source|repo|code/i.test(b)) -
          Number(/source|repo|code/i.test(a)),
      );
      name = urls
        .map(
          ([, u]) =>
            u.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)/i)?.[1],
        )
        .find(Boolean);
      if (!name) continue;
    }
    const d = await inspect(name, row);
    if (d) {
      repos.push(d);
      paragraphs.push(stats(d));
    } else paragraphs.push(name + " · Repository details unavailable.");
  }
  if (packages.length === 2)
    paragraphs.unshift(
      "Python compatibility · " +
        packages
          .map((p) => p.name + " " + (p.requires_python || "unspecified"))
          .join("  /  "),
    );
  if (repos.length === 2) {
    const [a, b] = repos.sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
    paragraphs.push(
      (a.pushed_at === b.pushed_at
        ? "Both have the same push time."
        : a.full_name + " has the more recent push.") +
        " Star count and push dates alone cannot establish quality.",
    );
  }
  return paragraphs.join("\n\n");
}
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  if (busy || submit.disabled) return;
  stopped = false;
  $("cancel").hidden = false;
  $("mode").disabled = true;
  $("query").value = "";
  current = {
    rows: [],
    docs: [],
    mode: $("mode").value,
    goal: goal.value.trim(),
    time: Date.now(),
    steps: [],
    brief: "",
  };
  busy = submit.disabled = goal.disabled = true;
  submit.textContent = "Researching…";
  render();
  try {
    current.brief = await research();
  } catch {
    current.brief = "Some results could not be read. Try another example.";
  }
  $("cancel").hidden = true;
  $("mode").disabled = false;
  busy = submit.disabled = goal.disabled = false;
  submit.textContent = "Run research";
  if (stopped) {
    edit(goal.value, current.mode);
    note.textContent = "Research stopped. No result saved.";
    return;
  }
  render(true);
  historyList = [current, ...historyList].slice(0, 12);
  try {
    localStorage.relayRuns = JSON.stringify(historyList);
  } catch {}
  recent();
};
$("save").onclick = () => {
  const link = element("a", "");
  link.href = URL.createObjectURL(
    new Blob(
      [
        [
          current.goal,
          note.textContent,
          current.brief,
          ...current.steps.map((s) =>
            [s.label, s.status, s.url, s.detail].join("\n"),
          ),
        ].join("\n\n"),
      ],
      { type: "text/plain" },
    ),
  );
  link.download = "Relay-research.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
};
$("theme").onclick = () => {
  const dark = document.body.classList.toggle("dark");
  try {
    localStorage.relayTheme = dark ? "dark" : "light";
  } catch {}
};
$("help").onclick = () => document.querySelector("dialog").showModal();
$("close").onclick = () => document.querySelector("dialog").close();
$("fresh").onclick = () => {
  edit("");
  goal.focus();
};
goal.oninput = () => {
  $("starter").hidden = false;
  $("results").hidden = true;
  preview();
};
tasks.forEach(([name, text], i) => {
  const b = element("button", "");
  b.append(element("b", "0" + (i + 1) + "　" + name), text);
  b.onclick = () => {
    edit(text);
    goal.focus();
  };
  $("examples").append(b);
});
$("mode").onchange = () => goal.oninput();
$("cancel").onclick = () => {
  stopped = true;
  controller?.abort();
};
$("print").onclick = () => window.print();
$("share").onclick = async () => {
  const url = new URL(location.href);
  url.hash = new URLSearchParams({
    q: goal.value,
    m: $("mode").value,
  }).toString();
  try {
    await navigator.clipboard.writeText(url.href);
    $("share").textContent = "Link copied";
    setTimeout(() => ($("share").textContent = "Copy task link"), 1800);
  } catch {
    window.prompt("Copy task link", url.href);
  }
};
function loadTask() {
  const params = new URLSearchParams(location.hash.slice(1));
  edit(
    (params.get("q") || tasks[0][1]).slice(0, 200),
    ["search", "package"].includes(params.get("m")) ? params.get("m") : "auto",
  );
}
window.onhashchange = loadTask;
loadTask();
recent();
