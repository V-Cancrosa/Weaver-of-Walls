# Weaver of Walls — prompty do tekstur (Gemini / GPT)

Ustalenia (2026-12-31, autor): dwa zestawy — **fantasy** (kamień, drewno, cegła, żelazo) i **postapo / industrialny**
(beton, stal, blacha, rdza). Ściany: pełne + płoty i poręcze. Szyb bez windy to nowy rodzaj przejścia.

## Jak generować

- Prompty są po angielsku (modele obrazów lepiej je rozumieją). Każdy kończ **dopiskiem stylu** z sekcji niżej.
- Format: **PNG lub WEBP**, możliwie duży (1024 px na krótszym boku). Nazwij plik tak, jak w nawiasie, i wrzuć do czatu
  (albo do `assets/textures/incoming/` w repo) — przytnę, przeskaluję, zrobię paski ścian i podmienię.
- **Proporcje** podane przy każdym obrazku. Gemini: wybierz proporcje w ustawieniach. GPT: kwadrat 1024×1024,
  pion 1024×1536, poziom 1536×1024.
- **Przezroczystość** (drabiny, poręcze, płoty): GPT umie „transparent background”. Gemini nie zawsze — wtedy tło
  jednolicie **jaskrawozielone (#00FF00)**; wytnę je sam. Nie ma potrzeby poprawiać krawędzi.
- Jeśli obrazek ma cienie „z jednej strony”, to dobrze — byle wszystkie z tego samego kierunku (światło z lewej góry).
- Kierunek: **góra obrazka = północ = strona wyjścia** (schody prowadzą w górę ku górnej krawędzi, drzwi windy u góry).

### Dopisek stylu — fantasy

> top-down orthographic view, battle map asset for a tabletop RPG virtual tabletop, hand-painted realistic style,
> soft light from the upper left, no perspective, no text, no watermark, no border, no characters

### Dopisek stylu — postapo / industrialny

> top-down orthographic view, battle map asset for a post-apocalyptic tabletop RPG virtual tabletop, gritty
> realistic painted style, worn and weathered, soft light from the upper left, no perspective, no text, no watermark,
> no border, no characters

---

## A. Przejścia (kafle pod schodami, drabiną, zapadnią, windą, szybem)

| Plik | Proporcje | Prompt (+ dopisek stylu) |
|---|---|---|
| `stairs-wood` | 1:3 pion | A straight wooden staircase seen exactly from above, filling the whole image, 12 steps running from the bottom edge up to the top edge, the top step brightest and the lower steps progressively darker as they descend, side stringers along the left and right edges |
| `stairs-stone` | 1:3 pion | A straight staircase of worn stone blocks seen exactly from above, filling the whole image, 12 steps running from the bottom edge to the top edge, the top step brightest, lower steps progressively in shadow, low stone side walls on the left and right edges |
| `stairs-metal` | 1:3 pion | A straight industrial steel staircase seen exactly from above, filling the whole image, 12 diamond-plate or grated steel steps from the bottom edge to the top edge, the top step brightest, lower steps darker, rusty steel side rails on the left and right edges |
| `ladder-wood` | 1:3 pion, przezroczyste | A single wooden ladder seen exactly from above, two long rails along the full height and evenly spaced rungs, isolated on a transparent background (or flat #00FF00 green) |
| `ladder-metal` | 1:3 pion, przezroczyste | A single welded steel maintenance ladder seen exactly from above, two long rails along the full height and evenly spaced round rungs, a little rust, isolated on a transparent background (or flat #00FF00 green) |
| `hatch-wood` | 1:1 | An open square hole in a wooden plank floor seen exactly from above, a dark void below, the top three rungs of a wooden ladder visible inside the hole, the plank floor framing the hole on all sides |
| `hatch-metal` | 1:1 | An open square hatch in a concrete floor seen exactly from above, a heavy steel frame, a dark shaft below with the top rungs of a steel ladder visible inside |
| `trapdoor-wood` | 1:1 | A closed square wooden trapdoor seen exactly from above, vertical planks, two black iron straps, an iron ring handle in the middle, set flush into a plank floor around its edges |
| `trapdoor-metal` | 1:1 | A closed square steel floor hatch seen exactly from above, riveted diamond-plate lid, hinges on one side, a recessed pull handle, set into a concrete floor around its edges |
| `lift-wood` | 1:1 | A square wooden freight lift platform seen exactly from above, heavy planks, iron corner brackets, thick ropes at the four corners, the open entry side at the top edge marked with a worn yellow-painted beam |
| `lift-metal` | 1:1 | A square steel elevator cabin floor seen exactly from above, diamond-plate floor, steel walls on the left, right and bottom edges, the open sliding door gap at the top edge with yellow and black hazard stripes on the threshold |
| `shaft-wood` | 1:1 | An empty square stone well shaft seen exactly from above, rough stone walls going down into darkness, a hanging rope and wooden beams across the top, deep black in the centre |
| `shaft-metal` | 1:1 | An empty square elevator shaft seen exactly from above, concrete walls, steel guide rails on two sides, cables hanging down into deep darkness in the centre, an emergency ladder on one wall |

## B. Materiały ścian (kwadratowe, bezszwowe — z nich robię paski dla Threshold)

Każdy: **1:1, „seamless tileable texture”**. To jest *góra muru widziana z lotu ptaka* (korona ściany), nie lico ściany.

| Plik | Prompt (+ dopisek stylu) |
|---|---|
| `wall-stone` | Seamless tileable texture of the top of a thick castle wall seen from above, irregular grey stone blocks with mortar joints, moss in a few cracks, evenly lit |
| `wall-brick` | Seamless tileable texture of the top of a brick wall seen from above, red-brown bricks in a running bond with light mortar, some chipped edges, evenly lit |
| `wall-wood` | Seamless tileable texture of the top of a wooden log palisade wall seen from above, round log ends and bark side by side, evenly lit |
| `wall-plaster` | Seamless tileable texture of the top of a whitewashed timber-frame wall seen from above, cracked lime plaster with dark oak beam ends, evenly lit |
| `wall-concrete` | Seamless tileable texture of the top of a reinforced concrete wall seen from above, stained grey concrete with cracks, exposed rusty rebar in places, evenly lit |
| `wall-metal` | Seamless tileable texture of corrugated sheet metal seen from above, rusted and dented panels with rivets, mismatched patches, evenly lit |
| `wall-scrap` | Seamless tileable texture of a makeshift scrap wall seen from above, welded rusty car doors, sheet metal and planks bolted together, evenly lit |
| `wall-bunker` | Seamless tileable texture of the top of a military bunker wall seen from above, thick poured concrete with formwork lines, painted faded olive stripes, evenly lit |

## C. Płoty i poręcze (paski z przezroczystością)

Każdy: **3:1 poziom (albo 1536×1024 i zostaw pusto u góry i dołu), przezroczyste tło lub #00FF00**, widok z góry,
element biegnie poziomo przez całą szerokość i **powtarza się bez szwu** na lewej i prawej krawędzi.

| Plik | Prompt (+ dopisek stylu) |
|---|---|
| `fence-wood` | A straight wooden picket fence seen exactly from above running horizontally across the whole image, posts and a top rail, seamless on the left and right edges, isolated on a transparent background (or flat #00FF00 green) |
| `railing-wood` | A straight wooden balustrade seen exactly from above running horizontally across the whole image, a smooth handrail on turned balusters, seamless on the left and right edges, isolated on a transparent background (or flat #00FF00 green) |
| `railing-metal` | A straight industrial steel safety railing seen exactly from above running horizontally across the whole image, a round pipe handrail on posts, chipped yellow paint, seamless on the left and right edges, isolated on a transparent background (or flat #00FF00 green) |
| `fence-chainlink` | A straight chain-link fence seen exactly from above running horizontally across the whole image, steel posts and a top pipe, a strand of barbed wire, seamless on the left and right edges, isolated on a transparent background (or flat #00FF00 green) |

---

Razem: 13 przejść + 8 ścian + 4 płoty/poręcze = **25 obrazków**. Nie trzeba wszystkich naraz: każdy brakujący zostaje
na prostej teksturze wektorowej Weavera, dopóki nie przyjdzie obrazek.
