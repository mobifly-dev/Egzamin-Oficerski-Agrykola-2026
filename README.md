# Test ABCD - Egzamin oficerski TSW 2026

Statyczna aplikacja HTML/JS/CSS, bez zależności i bez kroku budowania.

## Uruchomienie
- Lokalnie: otwórz `index.html` w przeglądarce (działa offline, bez service workera).
- Serwer / GitHub Pages: wgraj cały katalog. Po pierwszym wejściu service worker cache'uje pliki i aplikacja działa offline.

## Tryby
- Pełny test - wszystkie pytania, wszystkie działy (kolejność wg ustawienia „Losuj kolejność pytań”).
- Test Oficerski - 50 losowych pytań, zaliczenie od 33 poprawnych.
- Wszystkie pytania i poprawne odpowiedzi - przegląd bazy z wyszukiwarką i filtrem działu.
- Test własny - wybór działów, liczby pytań, losowanie, pomijanie [DS], tylko pytania z błędami z poprzednich podejść.

## Pojazdy Federacji Rosyjskiej (osobny test)
Niezależny od egzaminu oficerskiego: własna baza (`vehicles.js`, 36 zdjęć w 8 typach, zestaw wg listy z 2026-12-11), własna historia i pula błędnych pytań. Pytanie zależne od typu („Jaki to czołg?”, „Jaki to śmigłowiec?” itd.) + zdjęcie, 3 dystraktory z tego samego typu. Kliknięcie zdjęcia powiększa je (lightbox, zamykanie kliknięciem lub Esc).
- Pełny test - wszystkie pojazdy (kolejność wg ustawienia „Losuj kolejność pytań”).
- Test własny - wybór typów, liczby pytań, losowanie, tylko pytania z błędami.
- Wszystkie pojazdy i poprawne nazwy - przegląd zdjęć z wyszukiwarką i filtrem typu.

## Patent Strzelecki (osobny test)
Niezależny od egzaminu oficerskiego: własna baza (`patent.js`, 656 pytań w 13 działach, 3 odpowiedzi A-C), własna historia i pula błędnych pytań. Pytania i klucz pochodzą z https://patentstrzelecki.eu/ (stan na 2026-12-23), klucza nie porównano z obowiązującymi przepisami. Pytania 233 i 460 (wątpliwy klucz) oraz 656 (żart autora) mają status [DS] i uwagę.
- Pełny test - wszystkie pytania (kolejność wg ustawienia „Losuj kolejność pytań”).
- Test własny - wybór działów, liczby pytań, losowanie, pomijanie [DS], tylko pytania z błędami.
- Wszystkie pytania i poprawne odpowiedzi - przegląd bazy z wyszukiwarką i filtrem działu.

## Baza wiedzy
Materiał do nauki (bez testów): Historia Polski i Historia Sztuki Wojennej - pytanie, data (z opisem, czego dotyczy), odpowiedź, rozwinięcie i (w Historii Sztuki Wojennej) „Dlaczego o tym mówimy”. W Historii Sztuki Wojennej każdy punkt ma też ramkę „W skrócie” (kto z kim walczył, kto wygrał i jak) - to własne streszczenie na podstawie treści PDF, nie część dokumentu (`zrodla/w_skrocie_hsw.json`).
Wyszukiwarka (z podświetleniem trafień) i filtr działu.
Historia Polski - kalendarium: tabela dat 966 - współcześnie wg okresów, pogrubione = absolutne minimum (filtr „Tylko absolutne minimum”).
`knowledge.js` jest generowany z PDF „Pigułka - Historia Polski”, „Pigułka - Historia Sztuki Wojennej” i „Tabela dat - Historia Polski” skryptem `zrodla/gen_wiedza.py` (tekst 1:1 z PDF, rola linii rozpoznawana po stylu czcionki) - nie edytuj ręcznie.

## Ustawienia (zapisywane w localStorage)
- Pokazuj poprawne / niepoprawne odpowiedzi (domyślnie włączone).
- Dźwięk poprawnej / błędnej odpowiedzi (domyślnie włączony, generowany przez Web Audio - bez plików).
- Czas do następnego pytania: 1, 2, 3, 5, 7 lub 10 s (domyślnie 5 s).
- Losuj kolejność pytań przy każdym uruchomieniu testu (domyślnie włączone) - pełny test każdej bazy, powtórzenie testu własnego; domyślny stan pola „Losuj kolejność pytań” w teście własnym.
- Losuj kolejność odpowiedzi A-D (domyślnie wyłączone).
- Pokazuj status pytania [P] / [PR] / [DS] (domyślnie wyłączone).

## Aktualizacja pytań
1. `questions.js` jest generowany z bazy pytań (skrypty `zrodla/gen.py` w bazie wiedzy projektu) - nie edytuj go ręcznie.
   `vehicles.js` jest generowany skryptem `zrodla/gen_pojazdy.py` (pytania, dystraktory) - też nie edytuj ręcznie. Zdjęcia `img/pojazdy/NN.jpg` (NN = pozycja w `VEHICLES`): część z PDF `pojazdy-rosyjskie.pdf` (`zrodla/extract_pojazdy.py`), brakujące z Wikimedia Commons na wolnych licencjach - autor i licencja są w polu „Źródło” pytania (wymóg CC BY / CC BY-SA). Zdjęcia są w cache service workera (offline). Dodatkowe zdjęcia `img/pojazdy/NN-K.jpg` (K = 2, 3, ...) generator dołącza sam - pytanie ma wtedy pole `images` i w teście pokaz slajdów z kropkami (swipe, kropki, strzałki ←/→, tap = lightbox). `NN-2.jpg` są wycięte z kolaży otrzymanych 2026-12-14 skryptem `zrodla/extract_kolaze.py` (podpisy z nazwą zamazane, źródło zdjęć nieznane).
   `patent.js` jest generowany skryptem `zrodla/gen_patent.py` z `uobia/baza_patentstrzelecki_656.json` - też nie edytuj ręcznie.
2. Podbij wersję: `./bump-version.sh 1.7.1` (ustawia `APP_VERSION` w `app.js`, `?v=` przy plikach w `index.html` i `version.json`). Aplikacja co 10 min i po powrocie do karty pobiera `version.json` z pominięciem cache; jeśli wersja na serwerze różni się od działającej, pokazuje pasek „Przeładuj”. Kliknięcie wyrejestrowuje SW i czyści cache tylko tej aplikacji (inne aplikacje pod tą samą domeną zostają nietknięte), po czym ładuje stronę od nowa. Wersja jest widoczna w prawym górnym rogu.
