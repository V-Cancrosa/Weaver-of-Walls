# Weaver of Walls — projekt pierwszej wersji (rdzeń: pokoje, otwory, poziomy)

Status: do akceptacji · 2026-12-05 · źródło ustaleń: rozmowa z autorem, `docs/milestones.md`

## 1. Po co

MG obrysowuje gotowe battlemapy (kierunek **A**). Dziś stawianie ścian w Foundry to klikanie odcinek po odcinku, poprawianie
dublujących się ścian na styku pomieszczeń, ręczne cięcie ściany pod drzwi i ręczne zakładanie pięter. Weaver ma z tego zrobić
rysowanie **pomieszczeń**: kształt → gotowe, czyste ściany, sąsiedzi łączą się sami, drzwi wstawia się jednym klikiem,
piętra powstają z obrysu parteru. Kierunek **B** (podłogi i ściany jako kafelki z teksturami, assety, światła) przyjdzie później
i oprze się na tym samym modelu pokoju (podłoga = kształt pokoju).

## 2. Cele, niecele, antycele

**Cele**
- Pokój = obiekt (kształt zapamiętany w scenie); ściany są z niego wyprowadzane i przebudowywane po każdej zmianie.
- Przyciąganie do siatki i do linii ścian sąsiadów; wspólny odcinek = jedna ściana.
- Owijanie: rysowany/edytowany pokój zajmuje tylko wolne miejsce (np. „elka” wokół narożnika).
- Wstawianie drzwi/okna/krat/przejścia w ścianę; otwory jadą razem z pokojem.
- Natywne poziomy V14: kreator piętra, pokoje wielokondygnacyjne (antresole), schody/drabiny/windy/zapadnie z przejściem, które trwa.
- Z Threshold: profile przeszkód dla otworów; bez niego: zwykłe drzwi/okna Foundry.

**Niecele (ta wersja)**: kafelki podłóg/ścian, tekstury, assety, auto-światła; owale/okręgi/romby/trapezy (następna wersja po rdzeniu);
emulacja modułu Levels; edycja ścian, które nie są Weavera.

**Antycele (porażka, nawet jeśli „działa”)**
- Zdublowane albo rozjechane o piksele ściany na styku pokoi.
- Weaver po cichu nadpisuje ręczną poprawkę MG albo rusza ściany, których nie stworzył (w tym ściany pomocnicze Threshold).
- Operacja, której nie da się cofnąć.
- Przebudowa, która na dużej mapie mieli wszystkie ściany sceny (powinna zmieniać tylko to, co się zmieniło).
- Profil Threshold / ustawienia drzwi znikają po przesunięciu pokoju.

## 3. Ograniczenia

- Foundry V13–V14; poziomy, kreator pięter i przejścia tylko na V14 (na V13 te narzędzia są ukryte; pokoje i otwory działają).
- ES modules bez bundlera; testy `node:test` z atrapą Foundry; tłumaczenia PL/EN; wydanie po podbiciu `version`;
  wpis w `docs/changelog.json` dla każdej wersji; okno powitalne/przewodnik aktualizowany przy każdej funkcji.
- Edytuje tylko MG. Gracze mają styczność wyłącznie z przejściami między poziomami.
- Threshold: tylko publiczne API (`api.apply`, `api.profiles.list`, hook `threshold.ready`); niczego w nim nie zmieniamy.

## 4. Podejścia (silnik kształtów)

| | Podejście | Za | Przeciw |
|---|---|---|---|
| **A (wybrane)** | `ClipperLib` wbudowany w Foundry (V13/V14, globalny, używany przez rdzeń do regionów i wizji) | zero obcych bibliotek w paczce; sprawdzona suma/różnica wielokątów; obsługuje dziury i łuki zamienione na odcinki | zależność od tego, że Foundry go zachowa (jest głęboko w rdzeniu); w testach trzeba dołączyć kopię |
| B | własny kod na kratkach siatki | banalne operacje | wyklucza owale, romby, ściany poza siatką |
| C | osobna biblioteka (`polygon-clipping`) w repo | niezależność od Foundry | kolejny kod do utrzymania, dubluje to, co Foundry ma |

Autor wybrał **A**. Kod geometrii dostaje `ClipperLib` przez parametr (w Foundry `globalThis.ClipperLib`, w testach kopia
`clipper-lib` 6.4.2 w `tests/vendor/` z licencją Boost — ta sama gałąź portu JS co w Foundry). Skala: `CONST.CLIPPER_SCALING_FACTOR`
w Foundry, stała testowa w testach; współrzędne wyjściowe zaokrąglane do pełnych pikseli.

## 5. Model danych

Wszystko w flagach sceny `flags["weaver-of-walls"]` (jeden zapis = jedna operacja; łatwe cofanie):

```js
rooms: {
  [id]: {
    id, name, order,                 // order: kolejność pierwszeństwa (patrz 6.3)
    levels: [levelId...],            // V14; [] = wszystkie (V13). Pokój wielokondygnacyjny ma kilka poziomów.
    source: { kind: "rect"|"polygon", points: [[x,y]...] },   // narysowany kształt, przed owinięciem
    wall: { move, sight, light, sound, threshold: profileId|null },  // domyślne ustawienia ścian pokoju
    suppressed: [segmentKey...]      // odcinki skasowane ręcznie przez MG — nie odrastają
  }
},
openings: {
  [id]: { id, kind: "door"|"window"|"bars"|"passage", width /*w kratkach*/, roomId,
          anchor: { x, y, dir } /*względem początku source pokoju*/, wall: {...} /*nadpisania*/, threshold: profileId|null }
},
connectors: { ... }                  // schody/drabiny/windy/zapadnie, wersja 0.5 (sekcja 9)
```

Kształt wynikowy pokoju (po owinięciu) **nie jest zapisywany** — liczy się go z `source` i kolejności (deterministycznie).

Ściany Weavera mają flagę `flags["weaver-of-walls"].wall = { key, rooms: [ids], opening?: id, detached?: true }`.
`key` = znormalizowane końce odcinka (posortowane, zaokrąglone) + poziomy. Każdy zapis Weavera idzie z opcją `weaverSync: true`.

## 6. Pokoje

### 6.1 Rysowanie
- Narzędzia: **prostokąt** (przeciągnij), **wielokąt** (klikaj wierzchołki, zamknij klikiem w pierwszy / Enter / prawym).
- Podgląd na żywo: kształt po owinięciu, ściany, które powstaną (wspólne wyróżnione), wymiary w jednostkach sceny.
- Esc anuluje; Shift wyłącza przyciąganie.

### 6.2 Przyciąganie
1. Do siatki (`canvas.grid.getSnappedPoint`, tryb wierzchołków; na siatkach heksagonalnych tylko wierzchołki).
2. Do linii ścian Weavera i zwykłych ścian: gdy kursor jest w odległości ≤ ¼ kratki od prostej przez ścianę, współrzędna
   „przykleja się” do tej prostej (łagodne trzymanie, jak opisał autor). Przyciąganie do ściany ma pierwszeństwo przed siatką.
3. Do wierzchołków ścian (≤ ¼ kratki).

### 6.3 Owijanie i pierwszeństwo
- Kształt pokoju = `source` − suma `source` pokoi o wcześniejszym `order` na tych samych poziomach.
- Nowy pokój dostaje `order` = ostatni ⇒ istniejące są nienaruszalne, nowy owija się wokół nich.
- **[decyzja do potwierdzenia]** Edytowany (przesunięty/zmieniony) pokój też staje się ostatni ⇒ to on ustępuje innym.
  Skutek uboczny: pokój, który wcześniej musiał go omijać, może „odrosnąć” w zwolnione miejsce.
- **[decyzja do potwierdzenia] Wnęka:** jeśli `source` nowego pokoju leży w całości wewnątrz innego pokoju, dostaje
  pierwszeństwo przed nim i wycina w nim dziurę (schowek, kolumna, klatka schodowa w hali).
- Jeśli owinięcie rozcina pokój na kilka kawałków, pokój zostaje jednym obiektem z kilkoma kawałkami.
- Pokój, z którego po owinięciu nic nie zostaje, nie powstaje (komunikat).

### 6.4 Z kształtów do ścian
Dla każdego poziomu osobno:
1. Zbierz krawędzie (obwody i dziury) kształtów wszystkich pokoi na tym poziomie.
2. Rozetnij krawędzie współliniowe i nachodzące na siebie w punktach końcowych; połącz identyczne ⇒ unikalne odcinki
   z listą właścicieli (1 = ściana zewnętrzna, 2 = wspólna).
3. Odrzuć odcinki z `suppressed` i te, na których stoi ściana `detached` z tym samym kluczem.
4. Otwory (sekcja 7) dzielą swój odcinek na: ściana | otwór | ściana.
5. Porównaj z istniejącymi ścianami Weavera (po `key`) ⇒ jedna partia `create` / `update` / `delete`.
   Ściany, których klucz się nie zmienił, zachowują id — Threshold i ręczne ustawienia drzwi zostają.
Ustawienia ściany: z pokoju-właściciela; przy ścianie wspólnej o różnych ustawieniach — od pokoju z wcześniejszym `order`.
Ściany pomocnicze Threshold (`flags.threshold.helperOf`) i ściany spoza Weavera nie są nigdy ruszane.

### 6.5 Edycja
- Narzędzie **wybierz pokój**: klik w obszar pokoju ⇒ obrys z uchwytami; przeciąganie przesuwa, uchwyty narożników
  i krawędzi zmieniają rozmiar (prostokąt) / przesuwają wierzchołki (wielokąt); Delete usuwa pokój i jego ściany.
- Panel pokoju: nazwa, domyślne ustawienia ścian, profil Threshold dla ścian pełnych (zwykle brak).
- **Ręczna zmiana ustawień ściany Weavera** (ruch/wzrok/światło/dźwięk/drzwi, profil Threshold) bez ruszania jej końców:
  zmiana zostaje zapamiętana jako nadpisanie tego odcinka (flaga ściany) i przeżywa przebudowę, dopóki odcinek istnieje;
  przy przesunięciu pokoju jego odcinki przesuwają się razem z nadpisaniami.
- **Ręczne przesunięcie końców ściany Weavera**: ściana zostaje `detached` — Weaver nią już nie zarządza, w narzędziach
  Weavera jest oznaczona; akcja „przywróć do pokoju” usuwa `detached` i przebudowuje.
- Usunięcie pokoju usuwa jego ściany (poza wspólnymi z innymi pokojami) i jego otwory.
- **Ręczne usunięcie** ściany Weavera: jej klucz trafia do `suppressed` pokoju (nie odrośnie); „przywróć” go zdejmuje.

### 6.6 Cofanie
Własny stos Weavera na scenę (ostatnie 20 operacji): przed operacją zapamiętuje flagi sceny; „cofnij” (Ctrl+Z przy aktywnym
narzędziu Weavera, przycisk w pasku) przywraca flagi i przebudowuje ściany. Stos żyje w pamięci klienta MG.

## 7. Otwory

- Narzędzie **wstaw otwór**: wybór rodzaju (drzwi / okno / kraty / przejście bez skrzydła) i szerokości (w kratkach, domyślnie 1);
  najechanie na ścianę Weavera pokazuje podgląd przyciągnięty do siatki wzdłuż ściany; klik wstawia.
- Otwór w ścianę spoza Weavera: rozcinamy tę ścianę zwykłym podziałem (bez modelu pokoju) — **funkcja drugorzędna, na koniec 0.3**.
- Wynik bez Threshold: drzwi = ściana z `door: DOOR`; okno = ściana blokująca ruch, przepuszczająca wzrok i światło,
  tłumiąca dźwięk; kraty = blokuje ruch, przepuszcza resztę; przejście = przerwa bez ściany.
- Z Threshold: po utworzeniu ściany `api.apply(profileId, [wall])`. Mapa rodzaj → profil w ustawieniach modułu
  (domyślnie dobierana po nazwach z `api.profiles.list()`; brak dopasowania ⇒ zwykła ściana Foundry).
- Przy przebudowie: otwór jedzie z pokojem (kotwica względem `source`). Gdy nie mieści się w swoim miejscu ⇒ najbliższe
  pasujące miejsce na tej samej prostej, potem na obwodzie pokoju; brak ⇒ usunięty z ostrzeżeniem (cofnięcie przywraca).
  Otwór na ścianie, która stała się wspólna, zostaje — jest przejściem między pokojami.

## 8. Poziomy (V14)

- **Wysokość kondygnacji**: ustawienie sceny (domyślnie z ustawienia świata), zestawy: „nowe budownictwo 2,5 m”,
  „kamienica 3,25 m”, „własna”. Zapis w metrach, przeliczenie na jednostki sceny (`grid.units`/`grid.distance`; ft = m × 3,28).
- **Kreator piętra**: tworzy `Level` nad oglądanym (`elevation.bottom` = `top` niższego, `top` = `bottom` + wysokość), nazwa,
  opcjonalnie tło (obraz piętra z battlemapy). Potem pokazuje obrys pokoi poziomu niżej jako półprzezroczystą sugestię:
  „przyjmij wszystko”, klik w pokój = przyjmij ten, Esc = pomiń. Przyjęty = kopia `source` i ustawień na nowym poziomie.
- **Pokój wielokondygnacyjny** (sala z antresolą): w panelu pokoju „wysokość: N kondygnacji” ⇒ `levels` obejmuje kolejne poziomy,
  ściany powstają na wszystkich. Na wyższych poziomach jego wnętrze to **pustka**. Pokój (kładka) narysowany na wyższym poziomie
  wewnątrz pustki działa jak wnęka (6.3), a odcinek między kładką a pustką dostaje ustawienia **poręczy**
  (blokuje ruch; wzrok, światło, dźwięk przechodzą). Poziom z pustką dostaje poziom niżej w `visibility.levels`.
  Przezroczystość tła w miejscu pustki to sprawa obrazu mapy — Weaver jej nie maluje (kierunek B).

## 9. Przejścia: schody, drabiny, windy, zapadnie (V14)

- Obiekt `connector`: rodzaj, prostokąt (footprint), poziomy, które łączy, czas przejścia (s; domyślnie: schody 3, drabina 4,
  winda 5 + 1 na każde piętro ponad pierwsze, zapadnia 1), tryb: automatyczny / z pytaniem.
  Domyślnie automatyczny dla schodów i drabin łączących 2 poziomy; z pytaniem dla windy i połączeń > 2 poziomów.
- Skutki na poziomach: schody ⇒ na wyższym poziomie dziura w podłodze (wnęka w pokoju) z poręczą z trzech stron
  (od strony wejścia otwarte); winda ⇒ szyb = pokój wielokondygnacyjny z drzwiami na każdym poziomie, na którym staje;
  drabina/zapadnia ⇒ dziura bez ścian (zapadnia może dostać profil Threshold, gdy taki istnieje).
- Region: jeden `Region` na każdym końcu przejścia, z własnym zachowaniem Weavera `weaver-of-walls.transit`
  (rejestrowane w `CONFIG.RegionBehavior.dataModels`). Wbudowanego `changeLevel` nie używamy: ma tylko wybór rodzajów
  ruchu, bez czasu i celu.
- Przebieg: token wchodzi w region (zdarzenie wejścia przy ruchu chodzonym, nie teleportem) ⇒ (pytanie u właściciela, jeśli tryb
  z pytaniem) ⇒ MG-klient: token dostaje flagę „w drodze do T”, blokada ruchu dla graczy (`preUpdateToken`), właściciele widzą
  pasek jak przy pauzie: „Wchodzisz po schodach… 3 s” ⇒ po czasie: `level`, `x`, `y`, `elevation` na drugim końcu, widok
  właściciela przełącza się na ten poziom. Komunikacja przez socket modułu (`"socket": true` w manifeście).
- MG może przerwać przejście (przycisk na pasku) — token zostaje na starcie.
- Bez zalogowanego MG przejście się nie wykona: gracz dostaje komunikat, token zostaje na miejscu.

## 10. Interfejs

- Własna grupa w pasku narzędzi sceny **Weaver** (ikona kielni, tylko MG) z własną warstwą płótna do podglądów:
  prostokąt, wielokąt, wybierz pokój, wstaw otwór, piętro (V14), przejście (V14), cofnij, ustawienia.
- Mała paleta (ApplicationV2) z opcjami bieżącego narzędzia: rodzaj i szerokość otworu, domyślne ustawienia ścian,
  przyciąganie wł./wył.
- Przewodnik i changelog rosną z każdą funkcją (rozdział na funkcję, ilustracje w stylu Threshold).

## 11. Testy

Czyste moduły bez Foundry, testowane z atrapą + `tests/vendor/clipper.js`:
geometria (owijanie, wnęki, kawałki, rozcinanie współliniowe, klucze odcinków), wyprowadzanie ścian i diff
(id zachowane, `detached`/`suppressed` respektowane, ściany Threshold nietykane), otwory (kotwice, przesuwanie, usuwanie),
przeliczanie wysokości, logika przejścia (czasy, wybór celu). Interakcje na płótnie sprawdzane ręcznie w Foundry
(lista kontrolna w opisie wydania).

## 12. Kolejność wydań

| Wersja | Zakres |
|---|---|
| 0.2 | Pokoje: prostokąt, wielokąt, przyciąganie, owijanie, wnęki, ściany wspólne, edycja, detached/suppressed, cofanie |
| 0.3 | Otwory: drzwi/okno/kraty/przejście, Threshold, jazda z pokojem; na koniec cięcie zwykłych ścian |
| 0.4 | Poziomy: wysokość kondygnacji, kreator z sugestią obrysu, pokoje wielokondygnacyjne, poręcze |
| 0.5 | Przejścia: schody, drabiny, windy, zapadnie, przejście, które trwa |
| 0.6 | Kształty: owal, okrąg, romb, trapez |

## 13. Zostawione budowniczemu

Rysowanie podglądów (PIXI), dokładna postać warstwy płótna, tolerancje (¼ kratki to punkt startu), format kluczy,
nazewnictwo plików; dopasowanie nadpisań odcinka po zmianie kształtu innej niż przesunięcie (rozsądnie: odcinek współliniowy
o największym pokryciu; bez dopasowania nadpisanie przepada z komunikatem).

## 14. Do sprawdzenia w Foundry przed/podczas budowy

- Jak V14 zachowuje się przy zapisie `levels` ścian i przy `canvas.level` w trakcie przebudowy (przerysowanie płótna).
- Czy zdarzenie wejścia regionu daje się bezpiecznie obsłużyć dla tokena w ruchu (przerwanie ruchu + teleport po czasie).
- Rejestracja własnej grupy narzędzi na V13 i V14 (API pasków narzędzi zmieniło się w V13).
