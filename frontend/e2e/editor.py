"""Run against the fixture build documented in frontend/README.md."""
import os
from pathlib import Path
import subprocess
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

PORT = os.getenv("EDITOR_TEST_PORT", "16100")
EDITOR = "http://127.0.0.1:" + PORT
BACKEND = "http://localhost:16101"
SUPABASE = "http://localhost:16102"
GITHUB = "https://api.github.com"
TOKEN = "fixture_tab_token"
SESSION = {
    "user": {"id": "fixture-user", "aud": "authenticated", "role": "authenticated",
             "app_metadata": {}, "user_metadata": {}},
    "access_token": "fixture-session", "token_type": "bearer", "refresh_token": "fixture-refresh",
    "expires_in": 3600, "expires_at": int(time.time()) + 3500,
    "provider_token": "old-provider-token", "provider_refresh_token": "old-provider-refresh",
}


def check(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(6000)
    workflows = [{"id": "saved", "user_id": "fixture-user", "repo_name": "sample/first",
                  "name": "Existing", "trigger_event": "issues", "elements": []}]
    registrations = []
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda msg: errors.append("Token in console") if TOKEN in msg.text else None)

    def intercept(route):
        req = route.request
        url = req.url
        if url.startswith(EDITOR + "/"):
            return route.continue_()
        headers = {"Access-Control-Allow-Origin": EDITOR}
        if req.method == "OPTIONS":
            headers.update({"Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, DELETE"})
            return route.fulfill(status=204, headers=headers)
        if url.startswith(SUPABASE + "/rest/v1/workflows"):
            assert TOKEN not in str(req.headers)
            if req.method == "POST":
                duplicate = req.post_data_json
                assert duplicate["id"] != "saved" and duplicate["user_id"] == "fixture-user"
                workflows.append(duplicate)
                return route.fulfill(json=duplicate, headers=headers)
            if req.method == "DELETE":
                assert len(workflows) == 2 and "id=eq." + workflows[-1]["id"] in url
                return route.fulfill(json=workflows.pop(), headers=headers)
            assert req.method == "GET"
            data = workflows[0] if "id=eq.saved" in url else workflows
            return route.fulfill(json=data, headers=headers)
        if url.startswith(GITHUB + "/user/repos"):
            assert req.headers["authorization"].endswith(TOKEN)
            if "page=2" in url:
                return route.fulfill(json=[{"id": 2, "full_name": "sample/second"}], headers=headers)
            headers["Access-Control-Expose-Headers"] = "Link"
            headers["Link"] = '<https://api.github.com/user/repos?page=2>; rel="next"'
            return route.fulfill(json=[{"id": 1, "full_name": "sample/first"}], headers=headers)
        if url == BACKEND + "/register-webhook":
            assert req.headers["authorization"] == "Bearer fixture-session"
            registrations.append(req.post_data_json)
            return route.fulfill(json={"id": 42}, headers=headers)
        if url.startswith(BACKEND + "/socket.io/"):
            return route.abort()
        errors.append("Unexpected request to " + url.split("?")[0])
        return route.abort()

    page.route("**/*", intercept)
    page.goto(EDITOR + "/dashboard")
    page.get_by_role("button", name="Continue with GitHub").wait_for()
    page.evaluate("session => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(session))", SESSION)
    page.goto(EDITOR + "/dashboard")

    page.get_by_role("button", name="Duplicate Existing").click()
    remove = page.get_by_role("button", name="Delete Copy of Existing")
    page.once("dialog", lambda dialog: dialog.dismiss())
    remove.click()
    assert len(workflows) == 2
    page.once("dialog", lambda dialog: dialog.accept())
    remove.click()
    remove.wait_for(state="detached")
    assert len(workflows) == 1

    def connect(button):
        page.get_by_role("button", name=button, exact=True).click()
        page.get_by_label("Personal access token").fill(TOKEN)
        page.get_by_role("button", name="Continue", exact=True).click()
        page.get_by_text("sample/second", exact=True).first.wait_for()
        storage = page.evaluate("JSON.stringify([localStorage, sessionStorage])")
        assert TOKEN not in storage and "old-provider" not in storage
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")

    connect("Create Workflow")
    page.get_by_role("button", name="Disconnect token").click()
    connect("Connect GitHub")
    page.reload()
    connect("Connect GitHub")
    page.get_by_role("button", name="sample/second").click()
    page.get_by_role("button", name="Open editor").click()
    page.get_by_text("Bug or regression", exact=True).wait_for()
    assert not registrations
    page.go_back()
    page.get_by_role("button", name="sample/second").click()
    page.get_by_role("button", name="Register webhook").click()
    page.get_by_text("Bug or regression", exact=True).wait_for()
    assert registrations == [{"owner": "sample", "repo": "second", "userId": "fixture-user", "token": TOKEN}]
    assert not errors, errors
    print("PASS sign-in guard, duplicate, confirmed deletion, repository pagination, disconnect, reload, no token persistence and opt-in registration")


def main():
    process = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "preview", "--port", PORT, "--strictPort", "--host", "127.0.0.1"],
        cwd=Path(__file__).resolve().parents[1],
    )
    try:
        for _ in range(60):
            if process.poll() is not None:
                raise RuntimeError("Could not start Vite")
            try:
                with urlopen(EDITOR, timeout=1):
                    break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), headless=True)
            check(browser)
            browser.close()
    finally:
        process.terminate()
        process.wait(timeout=8)


if __name__ == "__main__":
    main()
