# Weaver of Walls — kamienie milowe i ustalenia

Dziennik projektu: ustalenia z rozmów, żeby nie ginęły między sesjami. Aktualizuj przy każdej decyzji i każdym wydaniu.

## Podział między czatami (ustalone 2026-12-27)

| Czat | Odpowiada za | Nie rusza |
|---|---|---|
| **Czat budowy** (pokoje, otwory, poziomy) | `scripts/rooms`, `scripts/geometry`, `scripts/canvas`, `scripts/ui` poza przewodnikiem, `lang` dla narzędzi, testy mechaniki; prowadzi ten plik | grafik, opisu modułu, okna przewodnika |
| **Wątek projektu** (marka, przewodnik) | `assets/media`, `tools/media`, README i opis w `module.json`, `scripts/ui/guide.js`, `scripts/ui/draft.js`, `styles/guide.css`, `docs/guide.*.html` w warstwie wyglądu | `scripts/rooms`, `scripts/geometry`, `scripts/canvas` |

- Kto wydaje wersję, dopisuje ją do tabeli **Wydania** poniżej (jedna linijka: co i czy zmienia mechanikę).
- Treść przewodnika o działaniu narzędzi pisze czat budowy (wie, jak działa); wątek projektu może ją przeredagować bez zmiany sensu.
- Przed pracą: `git pull` i rzut oka na tabelę wydań — żeby nie zgadywać, co zmienił drugi czat.

## Relacje z innymi projektami

- **Threshold** (V-Cancrosa/Threshold-Forge-Module, id `threshold`): Weaver **tylko korzysta** z jego publicznego API
  (`api.apply(profile, walls, overrides)`, `api.profiles.list()`, hook `threshold.ready`). Niczego w Threshold nie zmieniamy.
  Potrzeba nowej funkcji API → zlecenie do czatu/repo Threshold.
- Threshold tworzy **ściany pomocnicze** uchylonych drzwi (flaga `flags.threshold.helperOf`). Weaver musi je pomijać
  przy scalaniu, przecinaniu i przebudowie ścian.
- Threshold przenosi ścianę pomocniczą na poziomy drzwi; Weaver nadaje ścianom `levels` właściwego poziomu.

## Ustalenia (2026-12-03)

**Kierunek:** A — obrysowywanie gotowych map. B (podłogi i ściany jako kafelki z teksturami, assety) później.

**Pomieszczenia**
- Pokój = zapamiętany kształt (dane sceny), ściany powstają z niego. Pokój zostaje obiektem: przesunięty/zmieniony przebudowuje ściany.
- Przyciąganie: krawędź nowego pokoju przykleja się do linii ściany sąsiada; wspólny odcinek = jedna ściana. Asymetria dozwolona (dobudówka).
- Owijanie: istniejący pokój jest nienaruszalny, nowy zajmuje tylko wolne miejsce (np. „elka” na narożniku).
- Potwierdzone: edytowany pokój ustępuje innym (staje się „najmłodszy”); pokój, który go omijał, może odrosnąć w zwolnione miejsce.
- Potwierdzone: kształt w całości wewnątrz innego wycina z niego wnękę (schowek, kolumna).
- Ściany Weavera są oznaczone flagą; ręczna zmiana ściany Weavera ją „odpina” (Weaver przestaje nią zarządzać), z akcją „przywróć do pokoju”.
- Ustawienia ścian (ruch/światło/dźwięk, profil Threshold) przeżywają przebudowę: domyślne na pokoju, nadpisanie na odcinku.
- Kształty: prostokąt, wielokąt; później owal, okrąg (odcinki, gęstość do ustawienia), romb, trapez.

**Otwory**
- Drzwi zapisane jako pozycja na krawędzi pokoju (odległość od narożnika). Przy przebudowie bez miejsca: przesunięcie do
  najbliższego pasującego miejsca, a jeśli brak — usunięcie z ostrzeżeniem i możliwością cofnięcia. Drzwi na ścianie, która
  stała się wspólna, zostają jako przejście między pokojami.
- Z Threshold: profil przez `api.apply`; bez: zwykłe drzwi/okna Foundry.

**Poziomy (V14)**
- Kreator piętra: obrys poziomu niżej jako sugestia (półprzezroczysty podgląd, przyjmowany w całości/po kawałku/wcale).
- Przejścia w osi Z mają skutki na drugim poziomie: schody → otwór z poręczą/ścianą, winda → szyb ze ścianami na każdym
  poziomie i drzwiami tam, gdzie staje, zapadnia/drabina → otwór.
- Poręcz = ściana blokująca ruch, nie wzrok/światło/dźwięk.
- Wysokość kondygnacji: domyślna w ustawieniach sceny, edytowalna per poziom; zestawy „nowe budownictwo 2,5 m”,
  „kamienica 3,25 m”; przeliczanie na jednostki sceny (ft/m). Domyślne V14 = 4 × grid.distance.
- Studnia/antresola: pokój może obejmować kilka kondygnacji (ściany na obu poziomach); kładka = pokój na wyższym poziomie,
  krawędź od pustki dostaje poręcz; V14 `Level.visibility.levels` pozwala widzieć poziom niżej.
- Przejście tokena: automatyczne dla schodów i drabin; okno wyboru (w górę/w dół/zostań) dla windy i schodów łączących >2 poziomy.
  Przejście trwa: komunikat jak przy pauzie („wchodzisz po schodach…”), token zablokowany kilka sekund wg długości drogi.
  Do sprawdzenia: co daje natywne zachowanie regionu `changeLevel`, a co trzeba dopisać.

**Na później:** automatyczne światła i assety (kinkiety, żyrandole, kominki); kierunek B.

## Wydania

| Wersja | Data | Zakres |
|---|---|---|
| 0.1.0 | 2026-12-03 | Szkielet: manifest, okno powitalne/przewodnik PL/EN, wykrywanie Threshold, testy, CI z wydaniem, baner i ikona. |
| 0.2.0 | 2026-12-05 | Pokoje: prostokąt, wielokąt, przyciąganie, owijanie, wnęki, ściany wspólne, edycja, odpinanie/tłumienie ścian, cofanie, panel pokoju, profil Threshold. Plan: `docs/superpowers/plans/2026-12-05-rooms-0.2.md`. |
| 0.2.1 | 2026-12-06 | Poprawka: grupa narzędzi nie aktywowała warstwy kanwy (V13+ wymaga `onChange` w kontrolce, który woła `canvas.weaver.activate()`). Objaw: narzędzia widoczne, nic się nie rysuje. |
| 0.2.2 | 2026-12-07 | Poprawka: chwyt narożnika liczony od `event.interactionData.origin` (Foundry startuje przeciąganie dopiero po ~10 px ekranu, więc wskaźnik był już poza uchwytem → przesuwał się cały pokój); promień uchwytu min. 12 px ekranu. Nowe: Alt na narożniku prostokąta = tylko ten narożnik (pokój → wielokąt). |
| 0.3.0 | 2026-12-08 | Otwory (drzwi/okno/kraty/przejście, szerokość w kratkach lub cała ściana, dwuskrzydłowe, profile Threshold per rodzaj), ciągi ścian (mur/płot/niski murek), paleta narzędzi, panel otworu. Stan drzwi nie jest już nadpisaniem (M4). |
| 0.3.1 | 2026-12-22 | (wątek projektu) Nowy baner, ikona i diegetyczny opis modułu. Bez zmian mechaniki. |
| 0.3.2 | 2026-12-27 | (wątek projektu) Nowe okno przewodnika: arkusz kreślarski do rysowania na próbę (`scripts/ui/draft.js`, `styles/guide.css`). Bez zmian mechaniki. |
| 0.3.3 | 2026-12-27 | (wątek projektu; wpis dopisał czat budowy) Skrzydła drzwi dwuskrzydłowych wieszane lustrzanie (`scripts/rooms/leaves.js`, Threshold ≥ 0.12.3), jednorazowa naprawa starych drzwi; przewodnik w wersji dla graczy. **Zmienia mechanikę** w obszarze czatu budowy. |
| 0.3.4 | 2026-12-28 | Cięcie zwykłych ścian Foundry narzędziem Otwór (`scripts/rooms/wall-cut.js`): jednorazowe, przez odcinki w jednej linii, profil Threshold z palety, dwa skrzydła wieszane parą (`hangPair`), cofanie Ctrl+Z (wpis cofania typu „ściany”). |
| 0.4.0 | 2026-12-28 | Narzędzie Piętro (V14): nowy poziom nad/pod oglądanym z wysokością kondygnacji (świat: 3 m, scena może mieć własną; m/ft), nazwą i tłem; sugestia obrysu poziomu niżej (klik / przyjmij wszystkie, kopia bez otworów); usunięty poziom zabiera pokoje (cofalne). `scripts/levels/`. |
| 0.4.1 | 2026-12-28 | Pokoje wielokondygnacyjne: silnik liczy kształty per poziom (`onLevel`, `computeShapes(rooms, clipper, level)`), te same odcinki tych samych pokoi scalane w jedną ścianę z wieloma `levels`; pustka na wyższych kondygnacjach, poręcz (ruch 20, reszta 0) między pustką a pokojem w niej (nie na obrysie pustki), `room.railing=false` wyłącza; otwór ma `level` (domyślnie najniższa kondygnacja); `visibility.levels` wyższych kondygnacji dostaje niższe; ściany zmieniają `levels` przy zmianie wysokości pokoju. Panel pokoju: kondygnacje, poręcz. |
| 0.5.0 | 2026-12-28 | Przejścia (V14): `connectors` w flagach sceny (`{id, kind, rect, dir, from, to, seconds}`); narzędzie Przejście (paleta = też ustawienia zaznaczonego, Delete, Ctrl+Z przez wpis `connectors` w undo); dwa regiony na przejście z zachowaniem `weaver-of-walls.transit` (`documentTypes.RegionBehavior`, `socket: true`), `syncRegions` dorabia/usuwa; poręcz schodów to ukryty ciąg `connector:<id>` dokładany w `rebuild`; przebieg: `tokenMoveIn` → socket → aktywny MG trzyma token (flaga `transit`, blokada `preUpdateToken`), pasek u właściciela i MG (Przerwij), po czasie `level/x/y/elevation`, flaga `arrived` chroni przed powrotem; usunięty poziom zabiera przejścia. |
| 0.5.1 | 2026-12-28 | Tekstury: `assets/textures/{stairs,ladder,hatch,trapdoor}.svg` (własne, wektorowe; katalog należy do czatu budowy), `tileData` (obrót wg `dir`, przy e/w kafel wysoki obrócony o 90°, drabina wzdłuż dłuższego boku), `syncTiles` obok `syncRegions`, `connector.texture` = własny obraz na oba końce, `ensureTiles` przy `canvasReady` (sceny z 0.5.0). Ściany: `wallProfile` — `room.wall.threshold` null → domyślny ze świata (`openingProfiles.wall` dla pełnych, `.fence` dla move>0 i sight 0), `"none"` = bez; bez zgadywania po nazwach (stare sceny bez zmian). Paleta Prostokąt/Wielokąt (tylko z Threshold) i Ciąg: dwa wybory profilu. |
| 0.5.2 | 2026-12-28 | Poprawka po nagraniu autora: w V14 `x/y` kafla to jego punkt zaczepienia (środek przy `anchor 0.5`), w V13 lewy górny róg — `tileData` daje środek prostokąta i jawny anchor 0.5. Stare kafle wymienia `ensureTiles` (inna sygnatura pozycji). Winda przesunięta na 0.5.3. |
| 0.5.3 | 2026-12-28 | Winda: `kind: "lift"`, `stops` (od dołu), `from/to` = skrajne; `endsOf`/`levelOfEnd` uogólniają końce (dla windy `end` = id poziomu; schody dalej from/to), `liftSeconds` = seconds + (piętra − 1); szyb = ukryty pokój `connector:<id>` (rect) na wszystkich przystankach z drzwiami (`opening.level`) w środku boku `dir`; region i kafel `lift.svg` na każdym przystanku; `onTokenIn` pyta właściciela (`DialogV2`, „Zostań”), cel idzie socketem (`target`); paleta: liczba przystanków, zmiana rodzaju przelicza `stops`; `updateConnector` usuwa pola z `null`; usunięty przystanek zabiera windę. |
| 0.5.4 | 2026-12-31 | Tekstury i szyb: `kind: "shaft"` (wiele przystanków jak winda, przejścia `passage`, czas = seconds × piętra), `MULTI_STOP`; winda `cabin` (kafel kabiny tylko tam, `shaft-*` gdzie indziej, `setCabin` bez undo po jeździe, czekanie na kabinę wliczone w czas); `material` przejścia (`CONNECTOR_MATERIALS`, paleta); pliki `assets/textures/<nazwa>-<materiał>.svg` (zastępniki z `tools/textures/placeholders.py`), `PAINTED` przełącza na `.webp`; profile Threshold `weaver-*` (`scripts/core/wall-profiles.js`, hak `threshold.registerProfiles` + rezerwa przez `api.profiles`), paski `assets/textures/walls/*.svg` 5:1; `tools/textures/import.py` (zielone tło → przezroczyste, przycięcie, paski ścian); prompty: `docs/superpowers/texture-prompts.md`. Katalogi `assets/textures` i `tools/textures` należą do czatu budowy. |

## Lista kontrolna 0.2 (do sprawdzenia w Foundry przez autora — w środowisku Claude nie ma Foundry)

1. Prostokąt na pustej scenie → 4 ściany. 2. Drugi obok, przyciągnięty → wspólna ściana pojedyncza.
3. Drugi na narożniku → „elka”. 4. Schowek w hali → wnęka. 5. Przesunięcie pokoju → ściany jadą, sąsiad odrasta.
6. Ręczne przeciągnięcie końca ściany → odpięta, przebudowa jej nie rusza; usunięta ręcznie nie wraca; „Oddaj je pokojowi” przywraca.
7. Ctrl+Z i przycisk Cofnij. 8. Z Threshold: profil w panelu pokoju trafia na jego ściany.
9. Narzędzie „edycja” (dawniej „select”): przeciąganie pokoju i uchwytów działa (bez ramki zaznaczania).
10. Ctrl+Z na warstwie Ściany po operacji Weavera (czy rdzeń nie cofa zapisów Weavera).
11. Profil Threshold przetrwa drugą, niezwiązaną operację na pokojach.
12. Klawisze Esc/Delete/Ctrl+Z na V13 (rdzeń woła _onDismissKey/_onDeleteKey/_onUndoKey — sprawdzić, czy V13 też).

## Ustalenia 0.3 (2026-12-07)

- Ciąg ścian (otwarta łamana: mur / płot / niski murek) wchodzi do 0.3.
- Przejście ma szerokość „cała ściana” (boksy, wiaty).
- Cięcie zwykłych ścian spoza Weavera: na koniec 0.3 (autor przerysuje stodołę w Weaverze, jeśli się sprawdzi).
- Projekt: `docs/superpowers/specs/2026-12-07-openings-chains-0.3.md` (zaakceptowany 2026-12-08).
- Otwory i ciągi żyją w tablicy pokoi (ciąg = `source.kind: "chain"`, otwór = `room.openings[]` z punktem `at`), więc cofanie, przesuwanie i kolejka działają bez zmian. Mapa rodzaj otworu → profil Threshold: ustawienie świata `openingProfiles`.
- Threshold: Weaver używa tylko publicznego `api.apply` i `api.profiles.list()` — bez zmian po stronie Threshold.

## Mapa wzorcowa: stodoła (od autora, 2026-12-07)

Mapa testowa autora do sprawdzania kolejnych wersji: prostokątna drewniana stodoła z poddaszem (pas u góry, drabina w lewym górnym rogu, dziury w podłodze poddasza), rzędem 4 boksów przy prawej ścianie (niskie przegrody, otwarte do środka), 3–4 słupami i belką w środku, nieregularną dziurą w dachu (plama światła), dwuskrzydłową bramą na dole (jedno skrzydło otwarte, drugie leży), wyłamanymi deskami w lewej i prawej ścianie. Na zewnątrz: ruiny kamiennych murków (otwarte linie w kształcie L), okrągła ruina wieży, płot na dole, koryto, drzewo.

| Element | Jak w Weaver | Wersja |
|---|---|---|
| obrys stodoły, słupy (mały pokój w środku = wnęka) | pokoje | 0.2 ✔ |
| boksy: przegrody blokują ruch, nie wzrok; otwarte do środka | pokoje z ustawieniami ścian + usunięta ściana (dziś) / przejście „cała ściana” | 0.2 ✔ / 0.3 |
| brama, wyłamane drzwi, dziury w deskach | otwory: drzwi / przejście o szerokości | 0.3 |
| murki, płot (linie, nie pokoje) | **brak w planie** → narzędzie „ciąg ścian” (otwarta łamana, z presetem: mur / płot / niski murek) | do ustalenia |
| okrągła ruina | kształt okrąg + otwory | 0.6 |
| poddasze nad częścią stodoły, dziury w podłodze | poziomy: galeria nad halą | 0.4 |
| drabina | przejście (trwa kilka sekund) | 0.5 |
| dziura w dachu ze światłem | światła automatyczne | później |

## Ustalenia 0.4 (2026-12-28)

Projekt: `docs/superpowers/specs/2026-12-28-levels-0.4.md`. Domyślnie 3 m na kondygnację; dwa wydania (0.4.0 kreator pięter + sugestia obrysu, 0.4.1 pokoje wielokondygnacyjne/pustka/poręcze); pokój z sugestii kopiowany bez otworów.

## Ustalenia 0.5 (2026-12-28, autor)

- Dwa wydania: 0.5.0 schody, drabina, zapadnia (2 poziomy, automatycznie); 0.5.1 winda (wiele poziomów, wybór piętra, szyb z drzwiami).
- Schody prowadzą na drugi koniec prostokąta (kierunek przeciągnięcia); drabina i zapadnia — to samo miejsce.
- Pasek przejścia tylko u właściciela tokenu; MG widzi wszystkie i może przerwać.
- Spec: `docs/superpowers/specs/2026-12-28-transits-0.5.md`.

## Ustalenia 0.5.1 (2026-12-28, autor)

- Wynik testów 0.5.0: przechodzi; brak tekstur schodów, ściany też mogłyby mieć.
- Tekstury przejść: własne SVG Weavera + możliwość podmiany na własny obraz.
- Tekstury ścian przez profile Threshold (bez własnego rysowania).
- Tekstury jako 0.5.1, winda przesunięta na 0.5.2 (po poprawce kafli 0.5.2 — na 0.5.3).
- Nagranie testu 0.5.1: przełączanie schody/drabina/zapadnia i tekstury działają; kafle przesunięte o pół rozmiaru w lewo i w górę → poprawka 0.5.2.

## Ustalenia 0.5.4 (2026-12-31, autor)

- Tekstury ścian, schodów, windy i szybów; obrazki autor generuje w Gemini / GPT z promptów (`docs/superpowers/texture-prompts.md`, 25 plików).
- Dwa zestawy: fantasy i postapo / industrialny. Ściany: pełne + płoty i poręcze (bez wersji zniszczonych).
- Szyb bez windy = nowy rodzaj przejścia; kabina windy widoczna tylko tam, gdzie stoi.

## Lista kontrolna 0.5.4 (do sprawdzenia w Foundry V14 przez autora)

1. Paleta Przejście: rodzaje z Szybem, rząd materiałów (schody: drewno/kamień/metal; reszta: drewno/metal); zmiana materiału zaznaczonego przejścia zmienia kafel.
2. Winda na 3 przystanki: kafel kabiny tylko na parterze, na wyższych pusty szyb; jazda na strych → kabina na strychu, parter pokazuje szyb.
3. Wezwanie windy z parteru, gdy kabina jest na strychu: czas = dojazd + jazda (np. 6 + 5 s).
4. Szyb na 3 poziomy: ściany z przerwą na każdym poziomie, pytanie o piętro, wspinaczka 6 s za piętro.
5. Z Threshold: w liście profili pozycje `weaver-…`; profil `weaver-stone-wall` jako domyślny dla ścian → ściany pokoi dostają pasek tekstury; `weaver-steel-railing` dla płotów → poręcz strychu.
6. Bez Threshold: nic się nie psuje (brak profili, reszta działa).

## Lista kontrolna 0.5.3 (do sprawdzenia w Foundry V14 przez autora)

1. Trzy poziomy (parter, piętro, strych); paleta Przejście → Winda, przystanki 3, przeciągnięcie kabiny w dół (strzałka na południe).
2. Na każdym poziomie szyb: ściany + drzwi od południa; na każdym kafel kabiny (żółty pas = strona drzwi) i region „Winda (nazwa poziomu)”.
3. Gracz otwiera drzwi, wchodzi do kabiny → okno „Na które piętro?” z Strych / Piętro / Zostań tylko u niego.
4. Strych → pasek „Jedziesz windą w górę… 6 s”; token na strychu w tym samym miejscu, widok przechodzi.
5. Token nie rusza od razu znowu; wyjście z kabiny i wejście → znowu pytanie.
6. „Zostań” → nic się nie dzieje, token stoi w kabinie.
7. Zmiana przystanków zaznaczonej windy na 2 → strych traci szyb, drzwi, region i kafel.
8. Szyb w hali (pokój wokół): hala dostaje wnękę, ściany szybu się nie dublują.

## Lista kontrolna 0.5.1 (do sprawdzenia w Foundry V14 przez autora)

1. Istniejące schody z 0.5.0: po otwarciu sceny mają kafel z teksturą na obu poziomach.
2. Nowe schody przeciągnięte na wschód: stopnie obrócone, kafel pokrywa prostokąt; na górze ta sama tekstura (widok w dół).
3. Drabina: na dole drabina, na górze otwór z drabiną; zapadnia: na górze klapa.
4. Własny obraz z palety (zaznaczone przejście) → kafel się zmienia; wyczyszczenie pola → tekstura Weavera.
5. Kafel nie zasłania tokenów (nie jest „nad głową”); jeśli zasłania, zanotować elevation poziomu.
6. Z Threshold: profil ścian w palecie Prostokąta → ściany pokoi bez własnego profilu dostają teksturę; „Bez profilu” w pokoju → zostaje bez.
7. Profil płotów → ciąg „płot” i poręcz strychu dostają go; pełne ściany nie.
8. Bez Threshold: paleta Prostokąta się nie otwiera, nic się nie zmienia.

## Lista kontrolna 0.5.0 (do sprawdzenia w Foundry V14 przez autora)

1. Narzędzie Przejście widoczne tylko na scenie z poziomami; paleta: Schody / Drabina / Zapadnia, czas.
2. Stodoła: drabina w hali na parterze → dwa regiony (parter, poddasze) w liście regionów, z zachowaniem „Przejście Weavera”.
3. Gracz wchodzi tokenem w drabinę → pasek „Wspinasz się po drabinie… 4 s” tylko u niego, MG ma pasek z „Przerwij”; ruch gracza w tym czasie odrzucony; po 4 s token na poddaszu w tym samym miejscu, widok gracza na poddaszu.
4. Token na poddaszu nie wraca od razu; zejście z regionu i wejście ponownie → w dół.
5. Schody przeciągnięte z południa na północ → na poddaszu poręcz z trzech stron (otwarta od północy); wejście na dole → wyjście przy północnym końcu na górze.
6. „Przerwij” u MG → token zostaje na parterze, może się ruszać.
7. Bez MG → komunikat „Przejście wymaga zalogowanego MG”, token stoi.
8. Delete na zaznaczonym przejściu → znikają regiony i poręcz; Ctrl+Z → wracają. Usunięcie poddasza w Foundry → przejścia znikają.

## Lista kontrolna 0.4.1 (do sprawdzenia w Foundry V14 przez autora)

1. Stodoła: dwuklik → Wysokość 2 → ściany stodoły widoczne na parterze i poddaszu (jedna ściana na oba poziomy), brama tylko na parterze.
2. Na poddaszu wnętrze stodoły bez wypełnienia (pustka); strych narysowany w środku przy jednej ścianie → poręcz od strony hali (token nie przejdzie, widać przez nią).
3. Ze strychu widać parter przez pustkę (visibility poddasza obejmuje parter).
4. Odznaczenie „Poręcz od strony pustki” w strychu → pełna ściana w miejscu poręczy.
5. Wysokość 3 przy dwóch poziomach → ostrzeżenie, nic się nie zmienia; powrót do 1 → ściany tylko na parterze.
6. Stare sceny (pokoje na jednym poziomie) bez zmian po aktualizacji: żadnych nowych/zniknięć ścian.

## Lista kontrolna 0.4.0 (do sprawdzenia w Foundry V14 przez autora)

1. Narzędzie Piętro widać tylko na V14; otwiera paletę, zmiana narzędzia ją zamyka.
2. Zestaw 3 m na scenie w stopach pokazuje ≈ 10 ft; „Piętro wyżej” tworzy poziom 10 ft nad oglądanym i przełącza widok.
3. Nazwa i tło (wybór pliku) trafiają do nowego poziomu; „Piwnica niżej” tworzy poziom pod oglądanym.
4. Na nowym piętrze stodoły widać blado pokoje parteru; klik w stodołę przyjmuje ją (ściany na piętrze, bez bramy); „Przyjmij wszystkie” bierze resztę.
5. Usunięcie poziomu w Foundry usuwa jego pokoje i ściany; Ctrl+Z (warstwa Weavera) przywraca pokoje.
6. Na V13 nic się nie zmieniło (brak narzędzia, pokoje działają).

## Lista kontrolna 0.3 (do sprawdzenia w Foundry przez autora)

1. Narzędzie Otwór otwiera paletę; zmiana narzędzia ją zamyka.
2. Najechanie na ścianę pokazuje podgląd otworu (czerwony, gdy się nie mieści); klik wstawia drzwi; drzwi się otwierają i zamykają.
3. Szerokość 2 + dwuskrzydłowe = dwa skrzydła; „cała ściana” z przejściem otwiera bok boksu.
4. Przeciągnięcie otworu przesuwa go po ścianach pokoju; Delete usuwa; dwuklik otwiera ustawienia.
5. Przesunięcie pokoju zabiera drzwi (ten sam profil Threshold, ta sama ściana).
6. Z Threshold: drzwi dostają profil z palety; zmiana profilu w palecie działa dla nowych otworów.
7. Ciąg ścian: płot (ruch blokuje, wzrok przechodzi), furtka w płocie, płot po ścianie pokoju nie dubluje ściany.
8. Wybierz pokój: klik w linię ciągu zaznacza go, punkty da się przeciągać.
9. (0.3.4) Stodoła: narzędzie Otwór na ręcznie narysowanej ścianie pokazuje podgląd; klik tnie ścianę (kawałki mają te same ustawienia); otwór przez łączenie dwóch odcinków; dwuskrzydłowa brama z profilem Threshold otwiera się parą; Ctrl+Z przywraca ścianę.
10. (0.3.4) Ściana pokoju Weavera obok zwykłej ściany: wygrywa ściana Weavera (otwór należy do pokoju).

## Następne kroki

1. Silnik kształtów: **wbudowany ClipperLib Foundry** (decyzja 2026-12-05). Projekt: `docs/superpowers/specs/2026-12-05-weaver-of-walls-design.md` (zaakceptowany 2026-12-05).
2. ~~0.2 pokoje~~ · ~~0.3 otwory i ciągi~~ (czeka na sprawdzenie w Foundry; cięcie zwykłych ścian w 0.3.4) · 0.4 poziomy (~~0.4.0 kreator pięter~~; ~~0.4.1 pokoje wielokondygnacyjne, pustka, poręcze~~; czeka na sprawdzenie w Foundry) · 0.5 przejścia (~~0.5.0 schody, drabina, zapadnia~~ — sprawdzone; ~~0.5.1 tekstury schodów i ścian~~; ~~0.5.2 poprawka kafli~~; ~~0.5.3 winda~~; ~~0.5.4 tekstury, szyb~~; czeka na sprawdzenie w Foundry i na obrazki) · 0.6 kształty.
