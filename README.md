[readme.md](https://github.com/user-attachments/files/36606032/readme.md)
# 🐀 RaT — Dead by Daylight Discord Bot

Bot especializado en **Dead by Daylight** para Discord, construido con `discord.js` bajo una arquitectura modular local-first (`index.js` + `dbd-fun.js`) y listo para desplegar en **Render**.

## ✨ Características

- **Builds y consulta DBD:** búsqueda por rol y arquetipo desde `data/buildsesp.json`, paginación de 5 builds por página, perks en español con subtexto en inglés y fallback a **DBD Vault**.
- **Códigos y catálogo local:** consulta de códigos activos/permanentes (`data/codes.json`) y retratos/perks locales en `assets/dbd/`.
- **Minijuegos y sala (`dbd-fun.js`):** ruleta maldita con *reroll*, lobby interactivo con botones, *skill checks*, quiz de perks por imagen, encuestas rápidas para customs, registro de *tilts* y ranking local.
- **Changelogs con Components V2:** publicación de anuncios vía `post-changelog.js` usando contenedores con acento rojo (`0xE74C3C`) y el logo `ratskull (1).png`.

## 📁 Estructura del proyecto

```text
RaT/
├── index.js                 # Handler principal, HTTP health check y comandos core
├── dbd-fun.js               # Minijuegos, lobbies, quiz, tilts y ranking
├── post-changelog.js        # Script para publicar changelogs en Discord (Components V2)
├── package.json
├── ratskull (1).png          # Logo del proyecto
├── assets/
│   └── dbd/
│       ├── killers/
│       ├── survivors/
│       └── perks/
└── data/
    ├── buildsesp.json
    ├── codes.json
    ├── rata-phrases.json
    ├── challenges.json
    └── stats.json
