# Course – CPF : suivi des tours par QR code

Site 100 % navigateur (fonctionne hors connexion une fois chargé). Format : **3 courses × 4 tours**, temps et place.
Aucune donnée d'élève n'est dans ce dépôt : la classe se charge depuis un fichier `.json` importé sur l'appareil.

## Mot de passe
Mot de passe : `CPF4C` (majuscules/minuscules indifférentes). Demandé une fois par appareil ; ⚙️ → 🔒 Verrouiller pour le redemander. Pour le changer : constante `PASSWORD` dans `app.js`.

## Première fois
Ouvrir le site → **Importer le fichier de la classe** → imprimer les cartes dans **🔳 QR codes**.

## En cours d'EPS
1. **Course** → *Course 1* → toucher les groupes qui partent (rien = tous) → **Départ**.
2. **Activer la caméra**, puis passer la carte de chaque élève à chaque tour, sans rien toucher.
   Bip + nom + « Tour 2/4 » ; au 4e tour → « ARRIVÉ 1:58 · 2e du groupe ».
   Plusieurs élèves qui arrivent ensemble sont lus dans la même image.
3. Quand tout le groupe est arrivé → **Passer à la course 2**, puis 3.

## Après la séance
- **Résultats** : statut (ABS, Excusé, Excusé ★, Dispensé, Disqualifié + note), correction d'un temps.
- **Fiche de la séance** : fiche des groupes remplie (✓ des tours, temps, place).
- **Suivi des temps totaux** : somme des 3 temps par séance.
- **Fiches** : fiche vierge, export Excel, modification du suivi.
- Place = classement dans le groupe sur le temps total des 3 courses.

## Important
- Caméra : uniquement en **https://** (GitHub Pages) ou `localhost`.
- Données sur l'appareil : *⚙️ → Exporter* pour les transférer sur un autre téléphone.
