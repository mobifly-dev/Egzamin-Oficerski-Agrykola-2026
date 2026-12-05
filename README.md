# Test ABCD - Egzamin oficerski TSW 2026

Statyczna aplikacja HTML/JS/CSS, bez zależności i bez kroku budowania.

## Uruchomienie
- Lokalnie: otwórz `index.html` w przeglądarce (działa offline, bez service workera).
- Serwer / GitHub Pages: wgraj cały katalog. Po pierwszym wejściu service worker cache'uje pliki i aplikacja działa offline.

## Tryby
- Pełny test - wszystkie pytania, wszystkie działy, w kolejności bazy.
- Test Oficerski - 50 losowych pytań, zaliczenie od 33 poprawnych.
- Wszystkie pytania i poprawne odpowiedzi - przegląd bazy z wyszukiwarką i filtrem działu.
- Test własny - wybór działów, liczby pytań, losowanie, pomijanie [DS], tylko pytania z błędami z poprzednich podejść.

## Ustawienia (zapisywane w localStorage)
- Pokazuj poprawne / niepoprawne odpowiedzi (domyślnie włączone).
- Dźwięk poprawnej / błędnej odpowiedzi (domyślnie włączony, generowany przez Web Audio - bez plików).
- Czas do następnego pytania: 1, 2, 3, 5, 7 lub 10 s (domyślnie 5 s).
- Losuj kolejność odpowiedzi A-D (domyślnie wyłączone).
- Pokazuj status pytania [P] / [PR] / [DS] (domyślnie wyłączone).

## Aktualizacja pytań
1. `questions.js` jest generowany z bazy pytań (skrypty `zrodla/gen.py` w bazie wiedzy projektu) - nie edytuj go ręcznie.
2. Podbij wersję: `./bump-version.sh 1.7.0` (zmienia meta `app-version` i `?v=` przy plikach w `index.html`; `sw.js` bierze wersję z adresu). Aplikacja wykryje nową wersję i pokaże pasek „Przeładuj”, który czyści cache i przeładowuje stronę. Wersja jest widoczna w prawym górnym rogu.
