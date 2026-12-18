# Weaver of Walls 0.3 — otwory i ciągi ścian (uzupełnienie projektu)

Status: projekt do akceptacji · 2026-12-07 · uzupełnia `2026-12-05-weaver-of-walls-design.md` (sekcja 7).
Mapa wzorcowa: stodoła autora (`docs/milestones.md`).

Decyzje autora (2026-12-07): ciąg ścian wchodzi do 0.3; przejście ma szerokość „cała ściana”;
cięcie zwykłych ścian (spoza Weavera) zostaje na koniec 0.3 (autor ma dziś stodołę na ręcznych ścianach z drzwiami
Threshold, ale jeśli Weaver się sprawdzi, przerysuje ją w nim).

## 1. Model danych

Wszystko żyje w tablicy pokoi sceny (`flags["weaver-of-walls"].rooms`), więc cofanie, przesuwanie, usuwanie
i kolejka zapisu działają bez zmian.

- **Ciąg ścian** = wpis z `source.kind: "chain"` i `source.points` jako **otwarta** łamana.
  Ma `name`, `order`, `levels`, `wall` (ustawienia), `suppressed`, `openings` jak pokój.
  Nie ma wnętrza: nie bierze udziału w owijaniu/wnękach (`computeShapes` go pomija), nie wycina się pokojami
  i nie wycina pokoi. Jego odcinki trafiają do tego samego podziału na odcinki co ściany pokoi, więc płot
  poprowadzony po ścianie pokoju nie podwaja ściany (odcinek ma wtedy dwóch właścicieli; ustawienia daje najstarszy).
- **Otwór** = wpis w `room.openings[]` (pokoju albo ciągu):
  `{ id, kind: "door"|"window"|"bars"|"passage", width: n /*kratki*/ | "full", double: bool, at: [x, y], threshold?: profileId|null }`.
  `at` = środek otworu na ścianie (punkt sceny, liczby całkowite). Przesunięcie pokoju przesuwa `at`.

## 2. Jak otwór zamienia się w ściany (planowanie)

Po wyliczeniu odcinków (jak w 0.2) każdy otwór, w kolejności pokoi:
1. Szuka odcinka swojego pokoju, na którym leży `at`. Gdy go nie ma (pokój zmienił kształt) — najbliższego odcinka
   tego pokoju (rzut `at`).
2. Szerokość: `n × rozmiar kratki` albo cały odcinek (`"full"`). Gdy otwór nie mieści się w miejscu, przesuwa się
   wzdłuż odcinka do najbliższego miejsca, w którym się mieści; gdy odcinek jest za krótki — najbliższy odcinek pokoju,
   na którym się zmieści; gdy żaden — otwór jest pomijany i MG dostaje ostrzeżenie (cofnięcie przywraca stan).
3. Odcinek dzieli się na: ściana | otwór | ściana. Kilka otworów na jednym odcinku dzieli go kolejno.
4. Otwór daje ścianę z flagą `opening: id` i ustawieniami rodzaju:

| rodzaj | ruch | wzrok | światło | dźwięk | drzwi |
|---|---|---|---|---|---|
| drzwi | jak ściana pokoju | jak ściana | jak ściana | jak ściana | DOOR (dwuskrzydłowe: dwie ściany po połowie) |
| okno | blokuje | nie | nie | ograniczony | — |
| kraty | blokuje | nie | nie | nie | — |
| przejście | brak ściany | | | | |

5. Profil Threshold: `opening.threshold` albo mapa rodzaj → profil z ustawień świata (dobierana na start po nazwach
   z `api.profiles.list()`; brak dopasowania = zwykła ściana Foundry). Nakładany tą samą drogą co profil pokoju.

Dopasowanie istniejących ścian zachowuje id (więc Threshold i ręczne ustawienia drzwi zostają): najpierw po kluczu,
potem po przesunięciu pokoju, potem **ściana otworu do nowego miejsca tego samego otworu**, potem po wspólnym odcinku.

**Stan drzwi (otwarte/zamknięte/zamknięte na klucz) to stan gry, nie ustawienie**: Weaver go nie zapisuje jako
ręcznej zmiany i nigdy go nie nadpisuje (to też naprawia odłożone M4).

## 3. Narzędzia

- **Otwór** (nowe narzędzie): mała paleta — rodzaj, szerokość (1, 2, 3, 4, cała ściana), „dwuskrzydłowe” (drzwi ≥ 2).
  Najechanie na ścianę Weavera pokazuje podgląd przyciągnięty do siatki wzdłuż ściany; klik wstawia.
  Klik w istniejący otwór zaznacza; przeciągnięcie przesuwa go wzdłuż ścian pokoju; Delete usuwa;
  dwuklik otwiera jego ustawienia (rodzaj, szerokość, skrzydła, profil Threshold).
  Otwór na ścianie wspólnej należy do najstarszego pokoju tej ściany.
- **Ciąg ścian** (nowe narzędzie): klikanie punktów jak wielokąt, ale bez zamykania; Enter, prawy przycisk albo
  dwuklik kończy, Esc anuluje. Paleta: odmiana **mur** (blokuje wszystko) / **płot** (blokuje ruch, reszta przechodzi) /
  **niski murek** (blokuje ruch, dźwięk ograniczony, reszta przechodzi). Potem wszystko jak przy pokoju:
  zaznaczanie, przesuwanie, ciągnięcie punktów, panel ustawień, otwory (furtka w płocie).

## 4. Poza zakresem 0.3 / na koniec

- Cięcie zwykłych ścian (spoza Weavera) pod otwór — ostatni krok 0.3, może wyjść jako 0.3.1.
- Odłożone drobiazgi M2, M5, M6, M8–M12 — bez zmian.

## 5. Testy

Planowanie otworów (podział, przesunięcie, brak miejsca, cała ściana, dwa skrzydła, wspólna ściana, ruch pokoju
zachowuje id ściany drzwi), ciągi (nakładanie na ścianę pokoju, otwarte końce), obserwator ścian (stan drzwi
ignorowany), narzędzia (podgląd i trafianie w ścianę) — `node:test` na atrapie Foundry jak dotąd.
