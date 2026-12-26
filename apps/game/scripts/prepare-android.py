#!/usr/bin/env python3
"""Règle le projet Android que Tauri vient de créer : le vibreur, et plus de police d'emojis de Google.

Le jeu ne se sert pas de cette police, et Android ferme toute application qui l'utilise si les services Google plantent.
"""
import re
from pathlib import Path

MANIFEST = Path(__file__).parents[1] / "src-tauri/gen/android/app/src/main/AndroidManifest.xml"
WITHOUT_EMOJIS = """
        <provider android:name="androidx.startup.InitializationProvider" android:authorities="${applicationId}.androidx-startup"
            android:exported="false" tools:node="merge">
            <meta-data android:name="androidx.emoji2.text.EmojiCompatInitializer" tools:node="remove" />
        </provider>
    </application>"""

text = MANIFEST.read_text()
assert text.count("</application>") == 1 and "androidx.startup" not in text, "le projet créé par Tauri a changé"
if "xmlns:tools" not in text:
    text = re.sub(r"<manifest\b", '<manifest xmlns:tools="http://schemas.android.com/tools"', text, count=1)
# Le vibreur du téléphone, pour sentir les tuiles se poser.
text = text.replace("<application", '<uses-permission android:name="android.permission.VIBRATE" />\n    <application', 1)
MANIFEST.write_text(text.replace("</application>", WITHOUT_EMOJIS.strip()))
