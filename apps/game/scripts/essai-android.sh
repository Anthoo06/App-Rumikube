#!/usr/bin/env bash
# Installe l'APK sur l'appareil branché (ou l'émulateur) et attend la réponse du moteur natif.
set -euo pipefail

apk="$1"
check="$(tr -d '[:space:]' < "$(dirname "$0")/../../../packages/bridge/fixtures/self-test.txt")"

adb install -r "$apk"
adb shell am start -W -n fr.rumikube.jeu/.MainActivity

for _ in $(seq 1 30); do
  # Le texte de la page est lisible par les outils d'accessibilité d'Android.
  screen="$(adb exec-out uiautomator dump /dev/tty 2>/dev/null || true)"
  if grep -Eq "(Moteur natif|Native engine) [^\"]*$check" <<< "$screen"; then
    adb exec-out screencap -p > capture-android.png
    echo "Le moteur natif répond : contrôle $check"
    exit 0
  fi
  sleep 3
done

adb exec-out screencap -p > capture-android.png || true
echo "Pas de réponse du moteur natif. Dernier écran :"
echo "$screen"
adb logcat -d | grep -iE 'rumikube|chromium|AndroidRuntime' | tail -60 || true
exit 1
