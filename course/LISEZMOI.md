# Course – CPF Beyrouth : suivi des tours par QR code

Site web 100 % navigateur (pas de serveur, fonctionne hors connexion une fois chargé).

## Utilisation
1. **Élèves** : coller la liste (`Nom Prénom ; Groupe ; Classe ; VMA`, une ligne par élève).
2. **QR codes** : imprimer les cartes (2, 4, 6 ou 12 par page) et les attacher aux élèves.
3. **Réglages** : longueur du tour, durée de la course, nombre de courses par séance (3), délai anti-double scan.
4. **Course** : *Départ* → activer la caméra → scanner chaque élève à chaque tour.
   - Scan continu, son + vibration + nom en grand à chaque tour.
   - Un même élève ne peut pas être compté deux fois de suite (délai réglable).
   - *Saisie manuelle* si un QR est abîmé ; *Journal* pour annuler une erreur.
5. Fin de course : saisir les mètres en plus (facultatif) → **Fiche de la course (PDF)**.
   Après les 3 courses : **Fiche de séance** + **fiches individuelles** (onglet *Fiches*).

## Important
- La caméra ne fonctionne qu'en **https://** (ex. GitHub Pages) ou sur `localhost`.
- Les données restent sur l'appareil : utiliser *Réglages → Exporter la sauvegarde* pour les transférer.
