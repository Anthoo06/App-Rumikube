#!/usr/bin/env python3
"""Installe l'APK sur l'appareil branché, attend le moteur natif, puis joue un tour contre un bot.

Les textes et les boutons sont lus par les outils d'accessibilité d'Android, sur l'application livrée telle quelle.
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

CHECK = (Path(__file__).parents[3] / "packages/bridge/fixtures/self-test.txt").read_text().strip()
TILE = re.compile(r"^(\d+ (noir|rouge|bleu|orange)|(black|red|blue|orange) \d+|Joker)\b")


def adb(*args: str) -> bytes:
    return subprocess.run(["adb", *args], check=True, capture_output=True, timeout=60).stdout


def read_screen() -> list[ET.Element]:
    try:
        text = adb("exec-out", "uiautomator", "dump", "/dev/tty").decode(errors="replace")
        return list(ET.fromstring(text[text.index("<?xml") : text.rindex(">") + 1].split("</hierarchy>")[0] + "</hierarchy>").iter("node"))
    except (subprocess.SubprocessError, ValueError, ET.ParseError):
        return []  # l'écran bouge encore


def name_of(node: ET.Element) -> str:
    return node.get("text") or node.get("content-desc") or ""


def wait_for(what: str, found, seconds: int = 90):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        nodes = read_screen()
        if result := found(nodes):
            print(f"✓ {what}", flush=True)
            return result
        # L'émulateur vient de démarrer et rame : Android demande s'il faut attendre l'application.
        if wait := button("Wait|Attendre")(nodes):
            tap(wait)
        time.sleep(1.5)
    print("Dernier écran :\n" + "\n".join(filter(None, map(name_of, read_screen()))))
    # Si l'application s'est fermée, Android en garde la raison.
    print(adb("shell", "dumpsys", "activity", "exit-info", "fr.rumikube.jeu").decode(errors="replace")[:1500])
    # Qui a fermé l'écran, et combien de retours sont arrivés.
    events = adb("logcat", "-d", "-b", "events", "-v", "time").decode(errors="replace").splitlines()
    print("\n".join([line for line in events if re.search(r"rumikube", line) and re.search(r"wm_|am_(crash|kill|anr|proc_died)|input_", line)][-40:]))
    log = adb("logcat", "-d").decode(errors="replace").splitlines()
    # Une erreur de Rust n'a pas le nom du jeu dans sa ligne.
    print("\n".join([line for line in log if "RustStdoutStderr" in line][-20:]))
    print("\n".join([line for line in log if re.search("rumikube|chromium|FATAL|DEBUG  ", line, re.I) and "nativeloader" not in line][-60:]))
    sys.exit(f"Pas trouvé : {what}")


def button(pattern: str):
    def find(nodes):
        for node in nodes:
            if re.fullmatch(pattern, name_of(node).strip()) and node.get("enabled") == "true":
                left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds", "")))
                if bottom - top > 20 and right > left:
                    return (left + right) // 2, (top + bottom) // 2
        return None
    return find


def tap(point: tuple[int, int]) -> None:
    adb("shell", "input", "tap", *map(str, point))


def scrolling(find):
    """Ce que l'on cherche est plus bas : on fait défiler d'un tiers d'écran à chaque essai."""
    def search(nodes):
        found = find(nodes)
        if not found and nodes:
            width, height = map(int, re.findall(r"-?\d+", nodes[0].get("bounds", ""))[2:])
            adb("shell", "input", "swipe", str(width // 2), str(height * 2 // 3), str(width // 2), str(height // 3), "300")
        return found
    return search


def tiles(nodes) -> int:
    return sum(bool(TILE.match(name_of(node))) for node in nodes)


def reminder(nodes):
    """Le « Oui » qui suit le titre du rappel."""
    names = [name_of(node) for node in nodes]
    title = next((i for i, name in enumerate(names) if name in ("Rappel à 19 h", "Reminder at 7 pm")), None)
    return None if title is None else button("Oui|On")(nodes[title:])


def back() -> None:
    adb("shell", "input", "keyevent", "KEYCODE_BACK")


def main() -> None:
    # Au démarrage de l'émulateur, les services Google se mettent à jour, et Android ferme alors les applications qui s'en servent.
    subprocess.run(["adb", "shell", "pm", "disable-user", "--user", "0", "com.google.android.gms"], timeout=60)
    time.sleep(5)
    home, settings = button("Reprendre|Resume"), button("Réglages|Settings")
    adb("install", "-r", sys.argv[1])
    adb("shell", "am", "start", "-W", "-n", "fr.rumikube.jeu/.MainActivity")
    tap(wait_for("accueil : Réglages", settings))
    wait_for(f"le moteur natif répond, contrôle {CHECK}", scrolling(lambda nodes: any(
        re.search(rf"(Moteur natif|Native engine) .*{CHECK}", name_of(node)) for node in nodes)))
    back()
    tap(wait_for("retour à l'accueil : Jouer", button("Jouer|Play")))
    tap(wait_for("réglages de la partie : Commencer", scrolling(button("Commencer|Start"))))

    draw = button("Piocher|Draw")
    point, before = wait_for("c'est mon tour", lambda nodes: (p := draw(nodes)) and (p, tiles(nodes)))
    tap(point)
    after = wait_for("tuile piochée, le bot a joué, c'est de nouveau mon tour",
                     lambda nodes: draw(nodes) and tiles(nodes) > before and tiles(nodes))
    print(f"Tuiles à l'écran : {before}, puis {after}")

    tap(wait_for("menu de la partie", button("Menu")))
    wait_for("menu ouvert", button("Abandonner|Resign"))
    back()
    wait_for("un retour ferme le menu, pas la partie", lambda nodes: draw(nodes) and not button("Abandonner|Resign")(nodes))
    back()
    wait_for("de la partie à l'accueil", home)

    # Un autre zoom force Android à recréer l'écran : le bouton retour doit marcher aussi sur le nouveau.
    running = adb("shell", "pidof", "fr.rumikube.jeu")
    zoom = int(re.findall(r"\d+", adb("shell", "wm", "density").decode())[-1])
    adb("shell", "wm", "density", str(zoom - 20))
    time.sleep(5)
    tap(wait_for("écran recréé : Réglages", settings))
    wait_for("écran des réglages", lambda nodes: any(name_of(node) in ("Thème", "Theme") for node in nodes))
    tap(wait_for("rappel : Oui", scrolling(reminder)))
    tap(wait_for("Android demande l'accord", button("Allow|Autoriser")))
    wait_for("le rappel est programmé", lambda nodes: b"fr.rumikube.jeu/app.tauri.notification" in adb("shell", "dumpsys", "alarm"))
    back()
    wait_for("retour à l'accueil sur le nouvel écran", home)

    back()
    wait_for("un retour depuis l'accueil met le jeu de côté", lambda nodes: nodes and not home(nodes))
    adb("shell", "am", "start", "-W", "-n", "fr.rumikube.jeu/.MainActivity")
    wait_for("le jeu revient où il était", home)
    if adb("shell", "pidof", "fr.rumikube.jeu") != running:
        sys.exit("Le jeu s'était fermé entre-temps")


try:
    main()
finally:
    Path("capture-android.png").write_bytes(adb("exec-out", "screencap", "-p"))
