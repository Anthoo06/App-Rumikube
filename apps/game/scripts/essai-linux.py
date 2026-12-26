#!/usr/bin/env python3
"""Ouvre l'application Linux installée, attend le moteur natif, puis joue un tour contre un bot.

WebKitWebDriver (paquet webkit2gtk-driver) lit et touche la page de l'application livrée telle quelle.
Usage : xvfb-run python3 essai-linux.py /usr/bin/rumikube-app
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

CHECK = (Path(__file__).parents[3] / "packages/bridge/fixtures/self-test.txt").read_text().strip()
PORT = 4555
# L'essai parle à cette machine, jamais à travers un proxy.
LOCAL = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def ask(method: str, path: str, body: dict | None = None):
    data = json.dumps(body or {}).encode() if method == "POST" else None
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", data, {"Content-Type": "application/json"}, method=method)
    with LOCAL.open(request, timeout=60) as answer:
        return json.load(answer)["value"]


def main(app: str) -> None:
    driver = subprocess.Popen(["WebKitWebDriver", f"--port={PORT}"], env={**os.environ, "TAURI_AUTOMATION": "true", "TAURI_WEBVIEW_AUTOMATION": "true"})
    session = ""
    try:
        time.sleep(1)
        session = "/session/" + ask("POST", "/session", {"capabilities": {"alwaysMatch": {"webkitgtk:browserOptions": {"binary": app}}}})["sessionId"]
        run = lambda script: ask("POST", f"{session}/execute/sync", {"script": script, "args": []})

        def wait_for(what: str, script: str):
            end = time.monotonic() + 60
            while time.monotonic() < end:
                if result := run(script):
                    print(f"✓ {what}", flush=True)
                    return result
                time.sleep(0.3)
            print("Dernier écran :\n" + str(run("return document.body.innerText")))
            sys.exit(f"Pas trouvé : {what}")

        def click(what: str, pattern: str) -> None:
            wait_for(what, f"""
                const it = [...document.querySelectorAll('a, button')].find((it) => !it.disabled
                    && /^({pattern})$/.test((it.getAttribute('aria-label') ?? it.textContent).trim()));
                it?.click();
                return Boolean(it);""")

        tiles = "document.querySelectorAll('.rack .tile').length"
        my_turn = "[...document.querySelectorAll('button')].some((it) => !it.disabled && /^(Piocher|Draw)$/.test(it.textContent.trim()))"
        click("accueil : Réglages", "Réglages|Settings")
        said = wait_for("le moteur natif répond", "return document.body.innerText.match(/(Moteur natif|Native engine) .*/)?.[0]")
        if not re.search(rf"\b{CHECK}\b", said):
            sys.exit(f"Le moteur natif calcule autrement : {said}, attendu {CHECK}")
        click("réglages : Accueil", "Accueil|Home")
        click("accueil : Jouer", "Jouer|Play")
        click("réglages de la partie : Commencer", "Commencer|Start")
        before = wait_for("c'est mon tour", f"return {my_turn} && {tiles}")
        click("Piocher", "Piocher|Draw")
        after = wait_for("tuile piochée, le bot a joué, c'est de nouveau mon tour", f"return {my_turn} && {tiles} > {before} && {tiles}")
        print(f"Tuiles sur mon chevalet : {before}, puis {after}")
    finally:
        try:
            if session:
                Path("capture-linux.png").write_bytes(base64.b64decode(ask("GET", f"{session}/screenshot")))
                ask("DELETE", session)
        finally:
            driver.terminate()


main(sys.argv[1])
