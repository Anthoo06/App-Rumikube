#!/usr/bin/env python3
"""Règle le projet Android que Tauri vient de créer : le vibreur, le bouton retour, et plus de police d'emojis de Google.

Le jeu ne se sert pas de cette police, et Android ferme toute application qui l'utilise si les services Google plantent.
"""
import re
from pathlib import Path

MAIN = Path(__file__).parents[1] / "src-tauri/gen/android/app/src/main"
MANIFEST = MAIN / "AndroidManifest.xml"
ACTIVITY = MAIN / "java/fr/rumikube/jeu/MainActivity.kt"
# Android recrée parfois l'écran (taille du texte, zoom, thème du téléphone). Tauri n'écoute le bouton retour que
# sur le premier écran : sur le suivant, un retour fermait le jeu. Ici, chaque nouvelle page a son écoute.
BACK = """
  private var back: androidx.activity.OnBackPressedCallback? = null

  override fun onWebViewCreate(webView: android.webkit.WebView) {
    super.onWebViewCreate(webView)
    back?.remove()
    back = object : androidx.activity.OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        // Voir src/back.ts. Rien derrière, ou page pas encore prête : le jeu passe en arrière-plan.
        webView.evaluateJavascript("window.rumikubeBack?.()") { if (it != "true") moveTaskToBack(true) }
      }
    }.also { onBackPressedDispatcher.addCallback(this, it) }
  }

  // Le dernier inscrit répond en premier, et Tauri inscrit le sien après la création de la page.
  override fun onWebViewHistoryChanged(webView: android.webkit.WebView) {
    super.onWebViewHistoryChanged(webView)
    back?.let {
      it.remove()
      onBackPressedDispatcher.addCallback(this, it)
    }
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

code = ACTIVITY.read_text().rstrip()
assert "class MainActivity : TauriActivity() {" in code and code.endswith("}") and "onWebViewCreate" not in code, "l'écran créé par Tauri a changé"
ACTIVITY.write_text(code[:-1].rstrip() + "\n" + BACK)

# L'icône du rappel : une tuile. Android n'en garde que la forme.
(MAIN / "res/drawable").mkdir(parents=True, exist_ok=True)
(MAIN / "res/drawable/rappel.xml").write_text("""<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#fff" android:fillType="evenOdd"
        android:pathData="M7,2h10a2,2 0 0 1 2,2v16a2,2 0 0 1 -2,2h-10a2,2 0 0 1 -2,-2v-16a2,2 0 0 1 2,-2zM12,8a4,4 0 1 0 0,8a4,4 0 1 0 0,-8z" />
</vector>
""")

# La version finale est réduite, et le module de notifications oublie de protéger la classe qui lit l'heure du rappel :
# sans cette ligne, « 19 h » est illisible et rien n'est programmé.
(MAIN.parents[1] / "proguard-rumikube.pro").write_text("-keep class app.tauri.notification.DateMatch { *; }\n")
