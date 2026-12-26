# Installer Rumikube

Sur GitHub : **Actions → Applications →** le dernier passage vert **→ Artifacts**. Chaque fichier arrive dans un `.zip`.

| Appareil | Fichier | Installer |
|---|---|---|
| Windows | `rumikube-windows` | Ouvrir le `.exe`. Windows ne connaît pas l'auteur : « Informations complémentaires », puis « Exécuter quand même ». |
| Android | `rumikube-android` | Ouvrir `rumikube.apk` sur le téléphone, et accepter l'installation depuis cette source. |
| Linux | `rumikube-linux` | Le `.deb` (Ubuntu 22.04 ou Debian 12 et suivants), ou le `.AppImage` à rendre exécutable. |

## Une fois pour toutes : la clé Android

Sans elle, chaque version a une clé différente : il faut désinstaller l'ancienne, et ses parties partent avec (Réglages → Exporter les garde).

1. Sur un ordinateur avec Java, dans un terminal. La commande demande d'inventer un mot de passe :

   ```
   keytool -genkeypair -keystore rumikube.jks -alias rumikube -keyalg RSA -keysize 2048 -validity 10000 -dname CN=Rumikube
   ```
2. Garder `rumikube.jks` et le mot de passe en lieu sûr. Perdus, plus aucune mise à jour n'est possible. Ne jamais les mettre dans le dépôt.
3. Transformer le fichier en texte :
   - Windows (PowerShell) : `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\rumikube.jks")) | Set-Clipboard`
   - Linux : `base64 -w0 rumikube.jks`
4. Sur GitHub, **Settings → Secrets and variables → Actions → New repository secret**, deux fois :
   - `ANDROID_KEYSTORE` : le texte de l'étape 3 ;
   - `ANDROID_KEYSTORE_PASSWORD` : le mot de passe.
