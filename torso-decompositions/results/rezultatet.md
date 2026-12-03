# Torso Decompositions

Problemi është nga SpOC 3 (ESA). Për çdo graf kërkohet një përkëndje e nyjeve dhe një prag.
Gjerësia e torsos dhe pragu minimizohen të dy. Pika e platformës është minus hipervolumi,
me pikë referimi (n, n). Prandaj pika del negative. Sa më negative, aq më mirë.
Lejohen deri në 20 vektorë. Skedarët JSON janë gati për dorëzim.

Metodat, me radhën e kërkuar:

1. GRASP. Ndërtim i pangopur: hiqet një nyje me shkallë të vogël, e zgjedhur rastësisht nga grupi më i mirë. Disa ndërtime përdorin edhe mbushjen (fill-in).
2. Hill climbing. Nis nga ndërtimet e GRASP. Një nyje zhvendoset, ose dy nyje ndërrohen. Lëvizja mbahet vetëm kur fronti përmirësohet.
3. Simulated annealing. E njëjta lëvizje. Një përkeqësim i vogël pranohet me gjasë që bie bashkë me temperaturën.
4. Algoritëm evolutiv. Çdo individ është një varg çelësash. Ndërtimi i pangopur i përdor çelësat për barazitë. Kryqëzimi është uniform, mutacioni ndërron një pjesë të çelësave.
5. Rrjet nervor. Tri tipare (shkalla, mbushja, shkalla e fqinjëve) kalojnë në një shtresë me 4 nyje dhe një dalje. Peshat stërviten me evolution strategy.

Dorëzimi merr 20 vektorët që së bashku japin hipervolumin më të madh, nga të gjitha metodat.

## small-graph

- Nyje: 1357. Brinjë: 2280.
- Gjerësia më e vogël që u arrit për të gjithë grafin: 19.
- Vektorë në skedar: 20.
- Pika: **-1815895**.

| Metoda | Pika pas kësaj metode | Gjerësia më e mirë | Shtesa e hipervolumit | Sekonda |
| --- | ---: | ---: | ---: | ---: |
| GRASP | -1814576 | 20 | 1814576 | 2.0 |
| Hill climbing | -1814576 | 20 | 0 | 1.3 |
| Simulated annealing | -1814576 | 20 | 0 | 1.1 |
| Evolutionary | -1814576 | 20 | 0 | 1.8 |
| Neural | -1815895 | 19 | 1319 | 1.7 |

20 vektorët, si (pragu t, gjerësia):

- t = 0, gjerësia = 19
- t = 1347, gjerësia = 9
- t = 1338, gjerësia = 15
- t = 1352, gjerësia = 4
- t = 1313, gjerësia = 18
- t = 1344, gjerësia = 12
- t = 1349, gjerësia = 7
- t = 1354, gjerësia = 2
- t = 1334, gjerësia = 17
- t = 1340, gjerësia = 14
- t = 1345, gjerësia = 11
- t = 1350, gjerësia = 6
- t = 1355, gjerësia = 1
- t = 1336, gjerësia = 16
- t = 1343, gjerësia = 13
- t = 1346, gjerësia = 10
- t = 1348, gjerësia = 8
- t = 1351, gjerësia = 5
- t = 1353, gjerësia = 3
- t = 1356, gjerësia = 0

## medium-graph

- Nyje: 1399. Brinjë: 13799.
- Gjerësia më e vogël që u arrit për të gjithë grafin: 270.
- Vektorë në skedar: 20.
- Pika: **-1614184**.

| Metoda | Pika pas kësaj metode | Gjerësia më e mirë | Shtesa e hipervolumit | Sekonda |
| --- | ---: | ---: | ---: | ---: |
| GRASP | -1610771 | 273 | 1610771 | 20.4 |
| Hill climbing | -1610771 | 273 | 0 | 6.5 |
| Simulated annealing | -1610771 | 273 | 0 | 4.6 |
| Evolutionary | -1614184 | 270 | 3413 | 16.0 |
| Neural | -1614184 | 270 | 0 | 7.3 |

20 vektorët, si (pragu t, gjerësia):

- t = 0, gjerësia = 270
- t = 1263, gjerësia = 135
- t = 1331, gjerësia = 67
- t = 1195, gjerësia = 203
- t = 1229, gjerësia = 169
- t = 1297, gjerësia = 101
- t = 1365, gjerësia = 33
- t = 1161, gjerësia = 237
- t = 1178, gjerësia = 220
- t = 1212, gjerësia = 186
- t = 1246, gjerësia = 152
- t = 1280, gjerësia = 118
- t = 1314, gjerësia = 84
- t = 1348, gjerësia = 50
- t = 1382, gjerësia = 16
- t = 1144, gjerësia = 254
- t = 1152, gjerësia = 246
- t = 1169, gjerësia = 229
- t = 1186, gjerësia = 212
- t = 1203, gjerësia = 195

## large-graph

- Nyje: 2426. Brinjë: 253895.
- Gjerësia më e vogël që u arrit për të gjithë grafin: 499.
- Vektorë në skedar: 20.
- Pika: **-4804518**.

| Metoda | Pika pas kësaj metode | Gjerësia më e mirë | Shtesa e hipervolumit | Sekonda |
| --- | ---: | ---: | ---: | ---: |
| GRASP | -4793112 | 499 | 4793112 | 78.1 |
| Hill climbing | -4804518 | 499 | 11406 | 34.4 |
| Simulated annealing | -4804518 | 499 | 0 | 24.0 |
| Evolutionary | -4804518 | 499 | 0 | 41.3 |
| Neural | -4804518 | 499 | 0 | 26.4 |

20 vektorët, si (pragu t, gjerësia):

- t = 0, gjerësia = 499
- t = 2176, gjerësia = 249
- t = 2051, gjerësia = 374
- t = 2301, gjerësia = 124
- t = 683, gjerësia = 492
- t = 2113, gjerësia = 312
- t = 2238, gjerësia = 187
- t = 2363, gjerësia = 62
- t = 1992, gjerësia = 433
- t = 1062, gjerësia = 490
- t = 146, gjerësia = 497
- t = 2144, gjerësia = 281
- t = 2269, gjerësia = 156
- t = 2394, gjerësia = 31
- t = 2082, gjerësia = 343
- t = 2207, gjerësia = 218
- t = 2332, gjerësia = 93
- t = 2021, gjerësia = 404
- t = 1963, gjerësia = 462
- t = 529, gjerësia = 493
