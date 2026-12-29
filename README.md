# 🎲 CHIŃCZYK Online

Nowoczesna, responsywna gra w klasycznego **Chińczyka (Ludo)** gotowa do hostowania na **GitHub Pages** (oraz Cloudflare Pages / Netlify / Vercel) ze zdalną grą online ze znajomymi przez jeden link!

## ✨ Funkcje

- **🌐 Zdalny multiplayer przez link (bez własnego serwera):** Host zakłada pokój, kopiuje link (`?room=XXXXXX`) i wysyła znajomym. Działa na telefonach (LTE/5G/CGNAT) i komputerach dzięki szyfrowanej komunikacji MQTT over WSS z automatycznym failoverem brokerów (`EMQX` / `HiveMQ`). Do 4 graczy przy planszy + widzowie.
- **🛡️ Opcja 4 pól bezpiecznych:** Włączana/wyłączana w lobby. 4 symetryczne pola z tarczą (po 1 na każdym ramieniu planszy, w identycznej odległości od startu każdego koloru), na których pionki nie mogą zostać zbite i mogą stać obok siebie.
- **🎲 100% uczciwa losowość kostki (CSPRNG):** Kryptograficzne `crypto.getRandomValues()` z *rejection sampling* (zero *modulo bias*), podgląd statystyk rozkładu 1–6 na żywo w oknie **100% RNG**.
- **🔀 Losowanie baz i pozycji startowej:** Automatyczne lub ręczne losowanie kolorów baz oraz kolejności gry (algorytm Fisher-Yates na CSPRNG) z animacją losowania.
- **✨ Nowoczesne animacje GSAP:** Kostka 3D z rzutem i odbiciem, skakanie pionków pole po polu, efekt zbicia z falą uderzeniową i powrotem do bazy, podgląd docelowego pola, reakcje emoji i konfetti po wygranej.
- **🤖 Tryb lokalny i Boty AI:** Możesz dodać boty AI do pokoju lub zagrać offline na jednym ekranie.

## 🚀 Uruchomienie lokalnie

```bash
npm install
npm run dev
```

Testy silnika gry i uczciwości RNG:

```bash
npm test
```

Build produkcyjny:

```bash
npm run build
```

## 🌍 Hostowanie na GitHub Pages

Repozytorium zawiera gotowy workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

1. Wypchnij kod na GitHub (`git push -u origin master` lub `main`).
2. Wejdź w **Settings → Pages** w swoim repozytorium na GitHubie.
3. W sekcji **Build and deployment → Source** wybierz **GitHub Actions**.
4. Po ok. minucie gra będzie dostępna pod adresem `https://lvk4z.github.io/chineeseman/`.

### Alternatywny darmowy hosting (1 kliknięcie)
Projekt buduje się do czystego katalogu statycznego `dist/` (`base: './'`), więc bez żadnych zmian zadziała również na:
- **Cloudflare Pages** (Build command: `npm run build`, Output directory: `dist`)
- **Netlify** / **Vercel** (automatycznie wykrywają Vite)
