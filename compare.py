"""Free fixed workflow for comparing two packages against an agent run."""

import argparse
from urllib.parse import urlsplit
from research import package_info, inspect_repo, browse_page, repo_name


def compare(package):
    info = package_info.invoke({"package": package})
    print(
        info["name"], info["version"], "• Python", info["requires_python"], info["url"]
    )
    for link in (info["project_urls"] or {}).values():
        parsed = urlsplit(link)
        if parsed.hostname != "github.com":
            continue
        candidate = "/".join(parsed.path.strip("/").split("/")[:2])
        try:
            repository = repo_name(candidate)
        except ValueError:
            continue
        for tool, args in [
            (inspect_repo, {"repository": repository}),
            (browse_page, {"site": "github", "topic": repository}),
        ]:
            try:
                result = tool.invoke(args)
                print(result["url"])
                if "excerpt" in result:
                    print("Page read •", len(result["excerpt"]), "characters")
                else:
                    print(
                        "Stars",
                        result["stargazers_count"],
                        "• Last push",
                        result["pushed_at"],
                    )
            except Exception as exc:
                print(tool.name, "unavailable", type(exc).__name__)
        return
    print("No usable GitHub link in package metadata.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("packages", nargs=2)
    for package in parser.parse_args().packages:
        try:
            compare(package)
        except Exception as exc:
            print("Package lookup failed", type(exc).__name__)
