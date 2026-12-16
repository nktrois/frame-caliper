# Frame Caliper

*[English](README.md) · Français*

[![tests](https://github.com/nktrois/frame-caliper/actions/workflows/tests.yml/badge.svg)](https://github.com/nktrois/frame-caliper/actions/workflows/tests.yml)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25197547.svg)](https://doi.org/10.5281/zenodo.25197547)
![licence : MIT](https://img.shields.io/badge/licence-MIT-blue)
![dans le navigateur](https://img.shields.io/badge/tourne%20dans-le%20navigateur-0e7490)
![rien à installer](https://img.shields.io/badge/installation-aucune-2ea44f)

**Mesurer des distances sur les images d'une vidéo ou sur des photos, avec un affinage des bords au sous-pixel.**

**[▶ Ouvrir l'appli](https://nktrois.github.io/frame-caliper/)**, rien à installer.

<p align="center">
  <img src="docs/demo.webp" alt="Mesure de l'écart entre deux blocs sur plusieurs images d'une vidéo, puis zoom sur un bord affiné" width="820">
</p>

Tu cliques près des bords, Frame Caliper recale chaque clic sur le bord le plus net à proximité, et une règle ou deux points dont tu connais l'écart convertissent les pixels en millimètres. Tu passes d'une image à l'autre de la vidéo, tu mesures aux mêmes endroits, et tu exportes le tout en CSV.

Tout se passe dans le navigateur. **Les vidéos et les images ne quittent jamais ton ordinateur.**

## Prise en main

1. Ouvre une vidéo ou des photos (bouton, ou glisser-déposer sur la page).
2. Pour une vidéo, choisis les images à mesurer : début, fin et pas. Le nombre d'images par seconde est lu dans le fichier.
3. Clic gauche sur le bord gauche, clic droit sur le bord droit. Maj + clic sur deux points dont tu connais l'écart pour l'échelle.
4. Image suivante avec `Espace`, reprise des points précédents avec `P`, ajustement, et ainsi de suite. Export avec `S`.

Pour essayer sans fichier à toi, les boutons **Example video** et **Example photo** chargent une scène de test générée.

## Comment marche l'affinage

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/refinement-dark.png">
    <img src="docs/refinement-light.png" alt="Pixels autour d'un clic, profil d'intensité moyenné, son gradient et la parabole passant par le pic du gradient" width="820">
  </picture>
</p>

Autour de chaque clic, l'intensité est moyennée sur 11 lignes (± 5) pour réduire le bruit, puis légèrement lissée. Le bord est le gradient le plus fort à ± 6 px du clic, et une parabole passant par les trois points autour de ce pic donne sa position à une fraction de pixel près. Les deux plages sont réglables.

En mode épaisseur, le profil est horizontal. En mode distance, il suit la ligne qui relie les deux points, donc les bords peuvent avoir n'importe quelle orientation.

Les traits cyan et magenta montrent les bords après affinage. Si l'un d'eux a sauté sur le mauvais bord, annule (`U`) et reclique plus près, réduis la plage de recherche, ou désactive l'affinage (`A`).

## Fonctionnalités

- **Vidéo ou photos**, ouvertes en local. Images choisies par début, fin et pas, nombre d'images par seconde lu dans les fichiers MP4 et MOV.
- **Deux modes** : épaisseur (bords gauche et droit à la même hauteur, largeur mesurée à l'horizontale) et distance entre deux points quelconques.
- **Échelle** à partir de deux points de référence, reprise sur les images suivantes jusqu'à la prochaine référence (pratique quand la caméra bouge), ou valeur fixe en mm/px.
- **Rotation** par pas de 90°, zoom à la molette jusqu'à 80×, déplacement en faisant glisser.
- **Reprise des points de l'image précédente**, annuler, effacer, et **poubelle** pour les images inutilisables (caméra qui bouge, main devant l'objectif).
- **Export CSV** avec les clics bruts, les positions affinées, les distances en px et en mm et l'échelle utilisée. Le CSV se réimporte pour reprendre un pointage. La session est aussi gardée dans le navigateur.
- **Export PNG** de l'image courante avec les mesures tracées dessus.

![L'interface complète, avec deux mesures sur une image de vidéo et l'échelle prise sur une règle](docs/screenshot.png)

## Précision

- Les tests vérifient que l'affinage donne exactement les mêmes valeurs qu'une implémentation de référence en NumPy.
- Sur une marche floue synthétique, le bord est retrouvé à moins de 0,15 px, où que tombe le clic dans la plage de recherche.
- Sur la vidéo d'exemple (H.264, flou, bruit), les distances mesurées sont à moins de 0,3 px des valeurs qui ont servi à la dessiner, soit environ 0,02 mm à 12 px/mm.

Sur une vraie vidéo, ce qui limite la mesure est surtout l'image elle-même (mise au point, flou de bougé, compression, éclairage) et la référence d'échelle, qui doit être dans le même plan que ce que tu mesures.

## Clavier et souris

| Commande | Action |
|---|---|
| Clic gauche | bord gauche / point suivant |
| Clic droit (ou Ctrl + clic) | bord droit |
| Maj + clic | point de référence pour l'échelle |
| Glisser · molette | déplacer · zoomer |
| `F` · `1` | ajuster à la fenêtre · 100 % |
| `Espace` `N` `→` · `B` `←` | image suivante · précédente |
| `P` | reprendre les points de l'image précédente |
| `U` ou `Ctrl Z` | annuler |
| `C` | effacer l'image |
| `X` ou `Suppr` | mettre l'image à la poubelle (à nouveau pour la récupérer) |
| `A` | affinage oui / non |
| `M` · `R` | changer de mode · tourner de 90° |
| `S` | exporter le CSV |

## Colonnes du CSV

Une ligne par mesure. Les coordonnées sont en pixels de l'image tournée, centres de pixels sur les entiers (convention matplotlib / OpenCV).

| Colonne | Contenu |
|---|---|
| `frame`, `t_s`, `frame_index` | nom de l'image, temps dans la vidéo (s), numéro d'image |
| `status` | `ok`, `trashed` (poubelle) ou `reference` (points d'échelle seuls) |
| `pair` | numéro de la mesure sur l'image |
| `mode`, `refine`, `search_px`, `average_lines`, `rotation` | réglages utilisés |
| `xA_click` … `yB_click` | positions cliquées |
| `xA` … `yB` | positions affinées (égales aux clics sans affinage) |
| `dist_px`, `dist_mm` | distance (en mode épaisseur, `xB − xA`) |
| `ref1_x` … `ref2_y` | points de référence placés sur cette image |
| `ref_mm`, `ref_px`, `mm_per_px`, `scale_from` | échelle utilisée et image d'où elle vient |

## Lancer l'appli

**En ligne :** [nktrois.github.io/frame-caliper](https://nktrois.github.io/frame-caliper/)

**En local :** télécharge le dépôt (*Code → Download ZIP*), décompresse-le et double-clique sur `index.html`. Tes propres fichiers s'ouvrent sans problème. Seuls les deux boutons d'exemple demandent un petit serveur web, parce que le navigateur interdit à une page ouverte depuis le disque de lire les fichiers voisins :

```bash
python -m http.server 8000
```

puis va sur `http://localhost:8000`.

## Formats vidéo

C'est le navigateur qui décode la vidéo, donc tout dépend de lui. Le MP4 H.264 passe partout. Les vidéos de téléphone sont souvent en HEVC (H.265) : Chrome et Edge le lisent sous Windows quand la carte graphique le permet, Firefox souvent pas. Au besoin, convertis-les avec ffmpeg :

```bash
ffmpeg -i entree.mov -c:v libx264 -crf 16 -an sortie.mp4
```

Les téléphones récents filment en HDR. Le navigateur ramène la vidéo HDR en dynamique standard avant la mesure : les niveaux de gris ne sont pas ceux d'OpenCV ou de ffmpeg, et les bords affinés peuvent différer d'un ou deux dixièmes de pixel par rapport à un autre outil. Compare des mesures faites avec le même outil.

La rotation enregistrée par les téléphones est appliquée par le navigateur. Utilise les boutons de rotation si les bords à mesurer ne sont pas verticaux.

## Tests

Node.js 18+, sans dépendance :

```bash
node --test "tests/*.test.js"
```

Les fichiers d'exemple et les figures sont générés par `tools/make_example.py` et `tools/make_figure.py` (NumPy, Pillow, Matplotlib, ffmpeg).

## Licence

[MIT](LICENSE)
