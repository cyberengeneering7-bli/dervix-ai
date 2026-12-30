# Drevix AI — Phase 1 setup

## 1. Firebase (ek baar)
1. Authentication → Sign-in method → **Google = Enabled**
2. Firestore Database banao (Mumbai, Production mode)
3. Firestore → **Rules** tab → `firestore.rules` ka content paste karo → **Publish**

## 2. GitHub
1. Private repo banao, is folder ki saari files push karo
2. Repo → Settings → Secrets and variables → Actions → **New repository secret** (5 secrets):

| Secret | Value |
|---|---|
| `GOOGLE_SERVICES_JSON` | `google-services.json` ka poora content (project `drevix-ai-b1513`) |
| `KEYSTORE_BASE64` | `drevix.keystore.base64.txt` ka poora content |
| `KEYSTORE_PASSWORD` | Keystore ka password, sirf GitHub Actions Secret mein |
| `KEY_ALIAS` | Signing key ka alias, sirf GitHub Actions Secret mein |
| `KEY_PASSWORD` | Key ka password, sirf GitHub Actions Secret mein |

`google-services.json`, keystore, aur uska Base64 text project/repository mein commit na karein. Signing secrets ko source files ya logs mein na likhein. Play Store release se pehle test signing credentials ko rotate karein.

3. Actions tab → **Build Drevix APK** → Run workflow (ya push karo)
4. Build khatam hone par page ke neeche **Artifacts → drevix-ai-apk** se `drevix-ai.apk` download karo

## 3. Phone par
APK install karo (Unknown sources allow) → "Continue with Google".

## Is phase mein kya chalta hai
- Login (ek baar, phir seedha dashboard), projects save/load/rename/delete (Firestore, offline cache)
- Editor, file sidebar, preview, code run (Judge0)

## Abhi nahi chalta (agle phase)
- AI chat / Ask AI: purana Replit server hata diya, isliye "AI abhi connected nahi" dikhega. Providers (API key) phase mein aayega.
- API usage panel hata diya (wo bhi server par tha).

## Purana backend
`_old-replit-backend/` mein rakha hai (build mein shamil nahi). Reference ke liye.
