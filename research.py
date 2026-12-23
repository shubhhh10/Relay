"""Read-only connectors. Hosts and URL templates are application controlled."""

import json
import re
from urllib.parse import quote, urlencode
from urllib.request import build_opener, HTTPRedirectHandler, Request
from lxml import html
from langchain_core.tools import tool


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url, page=False):
    request = Request(
        url, headers={"User-Agent": "RelayResearch/1.0 (educational research client)"}
    )
    with build_opener(NoRedirect).open(request, timeout=9) as response:
        data = response.read(3_000_001)
    if len(data) > 3_000_000:
        raise ValueError("Response too large")
    return data.decode("utf8", "replace") if page else json.loads(data)


def slug(value):
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}", value):
        raise ValueError("Invalid identifier")
    return value


def repo_name(value):
    owner, project = value.split("/")
    return slug(owner) + "/" + slug(project)


def summary(item):
    return {
        k: item.get(k)
        for k in (
            "full_name",
            "description",
            "stargazers_count",
            "pushed_at",
            "archived",
            "language",
            "open_issues_count",
        )
    }


@tool
def search_projects(query: str) -> dict:
    """Search public GitHub repositories by topic or name. Returns up to four matches."""
    url = "https://api.github.com/search/repositories?" + urlencode({"q": query[:120]})
    return {"url": url, "matches": [summary(x) for x in fetch(url)["items"][:4]]}


@tool
def inspect_repo(repository: str) -> dict:
    """Check activity and popularity from GitHub. Use owner/project."""
    url = "https://api.github.com/repos/" + repo_name(repository)
    return {"url": url, **summary(fetch(url))}


@tool
def package_info(package: str) -> dict:
    """Look up the published version, Python requirements and project links on PyPI."""
    url = "https://pypi.org/pypi/" + slug(package.lower()) + "/json"
    info = fetch(url)["info"]
    return {
        "url": url,
        **{
            k: info.get(k)
            for k in ("name", "version", "requires_python", "summary", "project_urls")
        },
    }


@tool
def browse_page(site: str, topic: str) -> dict:
    """Read public HTML. site is github (owner/project), pypi (package), wikipedia (article title) or python (standard library module)."""
    if site == "github":
        url = "https://github.com/" + repo_name(topic)
    elif site == "pypi":
        url = "https://pypi.org/project/" + slug(topic.lower()) + "/"
    elif site == "python":
        url = "https://docs.python.org/3/library/" + slug(topic) + ".html"
    elif site == "wikipedia" and 0 < len(topic) <= 120 and topic.strip(". "):
        url = "https://en.wikipedia.org/wiki/" + quote(topic.replace(" ", "_"), safe="")
    else:
        raise ValueError("Unsupported site")
    root = html.fromstring(fetch(url, True))
    for el in root.xpath("//script|//style|//nav|//aside|//footer"):
        el.drop_tree()
    nodes = root.xpath(
        "//article|//*[@id='description']|//*[@id='mw-content-text']|//*[@role='main']"
    )
    if not nodes:
        nodes = root.xpath("//main")
    if not nodes:
        raise ValueError("No content")
    excerpt = " ".join(nodes[0].text_content().split())[:2800]
    if len(excerpt) < 40:
        raise ValueError("No useful text")
    return {"url": url, "excerpt": excerpt}


TOOLS = {t.name: t for t in [search_projects, inspect_repo, package_info, browse_page]}
