// Human-written examples. Each group is one intent, with equal prior probability.
const training = [
  [
    "compare package and library",
    "latest version of package",
    "python versions and compatibility",
    "check a library on pypi",
    "what version is available",
    "compare libraries",
    "package vs package",
    "get package details",
    "check release on pypi",
    "compare python packages",
    "version requirements",
    "pypi package info",
  ],
  [
    "discover github projects",
    "find repositories for",
    "search for open source",
    "find tools for",
    "best github repos",
    "top repositories",
    "show projects about",
    "search github",
    "find open source projects",
    "popular repositories for",
    "discover tools on github",
    "search for libraries",
  ],
];
const tokens = (s) => s.toLowerCase().match(/[a-z0-9]+/g) || [];
function train(groups) {
  const vocab = new Set();
  const classes = groups.map((lines) => {
    const counts = new Map(),
      terms = tokens(lines.join(" "));
    for (const t of terms) {
      counts.set(t, (counts.get(t) || 0) + 1);
      vocab.add(t);
    }
    return { counts, n: terms.length };
  });
  return (s) => {
    const known = tokens(s).filter((t) => vocab.has(t));
    const scores = classes.map((c) =>
      known.reduce(
        (total, t) =>
          total + Math.log(((c.counts.get(t) || 0) + 1) / (c.n + vocab.size)),
        0,
      ),
    );
    return scores[1] > scores[0] ? 1 : 0;
  };
}
const classify = train(training);
function plan(input) {
  const s = input
    .replace(/https?:\/\/github\.com\//gi, "")
    .replace(/[?.!]+$/, "")
    .trim();
  const repos = s.match(/[\w-][\w.-]*\/[\w-][\w.-]*/g);
  if (repos) return ["Repository inspection", [...new Set(repos)].slice(0, 2)];
  if (classify(s)) {
    const q = s
      .replace(
        /^(?:(?:find|show|me|search|for|discover|github|repositories|repos|projects|on|about|top|best|popular|open|source|tools)\b[\s:]*)+/i,
        "",
      )
      .trim();
    return ["Repository discovery", q ? [q] : []];
  }
  const ignore = new Set(
    tokens(
      "compare package packages version versions python pypi library libraries vs and versus compatibility what is the latest of for check get show me inspect look up please between with on info details a an from to differences or release requirements available",
    ),
  );
  const args = (s.toLowerCase().match(/[a-z0-9_][\w.-]*/g) || []).filter(
    (t) => !ignore.has(t),
  );
  return ["Python packages", [...new Set(args)].slice(0, 2)];
}
// Split Markdown into small passages. Never interpret remote content as HTML.
function passages(raw) {
  return raw
    .slice(0, 90000)
    .replace(/<[^>]{1,500}>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .split(/\n\s*\n/)
    .flatMap(
      (p) =>
        p
          .replace(/[#*^`]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .match(/.{1,420}(?:\s|$)|.{1,420}/g) || [],
    )
    .filter((p) => p.length >= 20 && !/^(https?:|\[!|!\[)/i.test(p))
    .slice(0, 100);
}
// BM25 with k1=1.2, b=.75, natural-log IDF.
function rank(query, docs) {
  const stop = new Set(
    tokens(
      "how do does i a an in of and for what which is the are to with on can it you",
    ),
  );
  const terms = [...new Set(tokens(query).filter((t) => !stop.has(t)))];
  if (!terms.length || !docs.length) return [];
  const words = docs.map((d) => tokens(d.text)),
    avg = words.reduce((v, a) => v + a.length, 0) / docs.length || 1;
  const idf = terms.map((t) => {
    const n = words.filter((w) => w.includes(t)).length;
    return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
  });
  return docs
    .map((doc, i) => {
      const score = terms.reduce((v, t, j) => {
        const tf = words[i].filter((w) => t === w).length;
        return (
          v +
          (idf[j] * tf * 2.2) /
            (tf + 1.2 * (0.25 + (0.75 * words[i].length) / avg))
        );
      }, 0);
      return { ...doc, score };
    })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}
if (typeof module !== "undefined")
  module.exports = { plan, rank, passages, classify };
