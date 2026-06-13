# ConnectLove

Application de rencontre mobile-first avec profils, swipe, matching, messagerie verrouillée par abonnement mensuel de **500 FCFA**, paiement simulé Mobile Money (MTN, Moov, Celtiis) et tableau de bord admin.

## Fonctionnalités

- Inscription / connexion JWT avec mots de passe hashés (bcrypt).
- Profils avec photo, bio, localisation, intérêts et statut.
- Découverte, like/pass et création de match seulement si les deux utilisateurs se likent et ont un abonnement actif.
- Messagerie protégée : chaque lecture/envoi vérifie l'abonnement actif des deux membres.
- Paiement simulé à 500 FCFA/mois avec activation automatique et date d'expiration.
- Dashboard admin : utilisateurs, abonnements actifs, revenus et matches.

## Installation

```bash
npm install
npm run dev
```

Frontend : http://localhost:5173  
API : http://localhost:4000

Comptes de démonstration :

- `amina@example.com` / `password123`
- `serge@example.com` / `password123`
- Admin : `admin@connectlove.app` / `password123`

## Déploiement

1. Définir `JWT_SECRET` avec une valeur forte.
2. Définir `DATABASE_URL` vers un fichier SQLite persistant, ou adapter `server/db.js` vers PostgreSQL.
3. Lancer `npm run build` puis `npm start` derrière un reverse proxy HTTPS.
4. Remplacer `/api/payments/simulate` par les webhooks réels des agrégateurs Mobile Money.

## Scripts

- `npm run dev` : API + Vite.
- `npm run build` : build frontend.
- `npm start` : API production.
- `npm test` : tests Node.
