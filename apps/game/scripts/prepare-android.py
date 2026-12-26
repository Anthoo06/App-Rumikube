#!/usr/bin/env python3
"""Règle le projet Android que Tauri vient de créer : le vibreur, le bouton retour, et plus de police d'emojis de Google.

Le jeu ne se sert pas de cette police, et Android ferme toute application qui l'utilise si les services Google plantent.
"""
import re
from pathlib import Path

MAIN = Path(__file__).parents[1] / "src-tauri/gen/android/app/src/main"
MANIFEST = MAIN / "AndroidManifest.xml"
ACTIVITY = MAIN / "java/fr/rumikube/jeu/MainActivity.kt"
# Android peut recréer la fenêtre à tout moment. Chaque fenêtre a donc son propre bouton retour,
# ce que Tauri ne fait pas : le sien reste lié à la première, et le jeu se fermait.
ACTIVITY_CODE = """package fr.rumikube.jeu

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  private var page: WebView? = null

  private val back = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      val web = page ?: return finish()
      // La page rend false quand il faut quitter. Pas encore prête : on quitte aussi.
      web.evaluateJavascript("window.rumikubeBack ? window.rumikubeBack() : false") { stays ->
        if (stays != "true") finish()
      }
    }
  }

  /** Le dernier inscrit répond le premier : on repasse devant celui de Tauri. */
  private fun listenToBack() {
    back.remove()
    onBackPressedDispatcher.addCallback(this, back)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    listenToBack()
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    page = webView
    listenToBack()
  }

  override fun onWebViewHistoryChanged(webView: WebView) {
    super.onWebViewHistoryChanged(webView)
    listenToBack()
  }
}
"""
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
assert "class MainActivity : TauriActivity()" in ACTIVITY.read_text(), "le projet créé par Tauri a changé"
ACTIVITY.write_text(ACTIVITY_CODE)
