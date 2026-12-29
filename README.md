# Chińczyk Online

Klasyczny Chińczyk ze znajomymi na GitHub Pages — tryb 2D i 3D, figurki postaci z cieszynkami piłkarskimi, 100% uczciwa kostka CSPRNG i gra zdalna przez link.

## Funkcje

- **Gra online przez link:** Pokoje przez MQTT over WSS (`HiveMQ` z failoverem na `EMQX`), retained state dla natychmiastowego odzyskiwania połączenia po przełączeniu karty czy odświeżeniu, kolejka akcji i ponowne przejmowanie miejsca.
- **Widok 2D i 3D:** Przełączanie między płaską mapą z góry a drewnianą planszą 3D ze stojącymi figurkami + obrót planszy co 90°.
- **Figurki postaci i cieszynki piłkarskie:** 4 drużyny maskotek (Byczek, Pingwin, Żaba, Kaczor) z numerami 1–4 na koszulkach, które po zbiciu przeciwnika robią losową cieszynkę (`SIUUU!!`, `Wślizg`, `Salto`, `Taniec`). Można też przełączyć na klasyczne pionki.
- **Szybkie sterowanie:** `Spacja` rzuca kostką, klawisze `1 2 3 4` wybierają pionek, a przełącznik **Auto-ruch** automatycznie wykonuje jedyny dostępny ruch.
- **4 pola bezpieczne (opcja):** 4 symetryczne pola z tarczą, na których nie da się zbić pionka.
- **100% losowa kostka (CSPRNG):** `crypto.getRandomValues()` z rejection sampling + statystyki rzutów na żywo.

## Uruchomienie i testy

```bash
npm install
npm run dev
npm test
npm run build
```
