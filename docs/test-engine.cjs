const assert = require("node:assert/strict");
const { plan, rank, passages, classify } = require("./engine.js");
const cases = [
  ["Compare FastAPI and Flask", 0],
  ["requests vs httpx", 0],
  ["Check version of pandas", 0],
  ["get latest pypi details for Django", 0],
  ["compare scipy with numpy", 0],
  ["httpx", 0],
  ["latest flask release", 0],
  ["requirements for pytest", 0],
  ["find repositories for machine learning", 1],
  ["discover python tools", 1],
  ["search github for compilers", 1],
  ["popular open source databases", 1],
  ["show me repositories about devops", 1],
  ["github projects for students", 1],
  ["best repos for java", 1],
  ["find vector database projects", 1],
];
let right = 0;
for (const [q, y] of cases) {
  if (classify(q) === y) right++;
  else console.log("Miss:", q);
}
console.log(
  "Intent checks",
  right,
  "/",
  cases.length,
  "; constant baseline 8/16",
);
assert.deepEqual(plan("Compare Flask and FastAPI")[1], ["flask", "fastapi"]);
assert.deepEqual(plan("Inspect https://github.com/pallets/flask")[1], [
  "pallets/flask",
]);
assert.deepEqual(plan("Find repositories for vector database")[1], [
  "vector database",
]);
assert.equal(
  rank("install", [{ text: "python" }, { text: "install via pip" }])[0].text,
  "install via pip",
);
assert.deepEqual(rank("missing", [{ text: "abc" }]), []);
assert.equal(
  passages("## Header\n\nInstall the system with pip.")[0],
  "Install the system with pip.",
);
assert.equal(plan("")[1].length, 0);
assert.equal(rank("a", []).length, 0);
console.log("8 assertions passed");
