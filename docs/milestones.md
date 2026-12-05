# Weaver of Walls — kamienie milowe i ustalenia

Dziennik projektu: ustalenia z rozmów, żeby nie ginęły między sesjami. Aktualizuj przy każdej decyzji i każdym wydaniu.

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

## Następne kroki

1. Silnik kształtów: **wbudowany ClipperLib Foundry** (decyzja 2026-12-05). Projekt: `docs/superpowers/specs/2026-12-05-weaver-of-walls-design.md` (zaakceptowany 2026-12-05).
2. 0.2 pokoje · 0.3 otwory · 0.4 poziomy · 0.5 przejścia (schody/windy, przejście trwa) · 0.6 kształty.
