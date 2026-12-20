[readme.md](https://github.com/user-attachments/files/36606367/readme.md)
<p align="center">
  <img src="./ratskull%20(1).png" alt="RaT" width="220" />
</p>

<h1 align="center">RaT</h1>
<p align="center">Bot de Discord especializado en Dead by Daylight (<code>discord.js</code>)</p>

---

## Resumen

RaT es un bot modular orientado a partidas y comunidades de *Dead by Daylight*. Combina consulta local de builds, códigos y recursos multimedia con dinámicas interactivas para salas y un script independiente para publicar anuncios de versión.

## Arquitectura

- `index.js`: inicialización del cliente, servidor HTTP (`/health`), deduplicación de mensajes, paginación de builds y comandos base.
- `dbd-fun.js`: lógica de lobbies, ruleta de perks, *skill checks*, quiz visual, encuestas rápidas, registro de *tilts* y ranking.
- `post-changelog.js`: publicación de notas de versión mediante Components V2 (`0xE74C3C`) adjuntando `ratskull (1).png`.
- `data/`: conjuntos JSON locales (`buildsesp.json`, `codes.json`, `rata-phrases.json`, `challenges.json`, `stats.json`).
- `assets/dbd/`: sprites y retratos locales organizados en `killers/`, `survivors/` y `perks/`.

## Comandos

### Consulta y utilidades

| Comando | Parámetros | Función |
| :--- | :--- | :--- |
| `!dbdbuild` | `[survi\|killer] [estilo]` | Busca builds con paginación (5 por página), nombres en español con referencia en inglés y enlace de respaldo a DBD Vault. |
| `!dbdcodes` | `[filtro]` | Consulta y filtra códigos desde `data/codes.json`. |
| `!survivor` | `<nombre>` | Devuelve el retrato local del personaje. |
| `!killer` | `<nombre>` | Devuelve el retrato local del personaje. |
| `!perks` | `[filtro]` | Lista el catálogo disponible en `assets/dbd/perks/`. |
| `!rata` | — | Respuesta aleatoria desde `data/rata-phrases.json`. |
| `!changelog` | `[nota]` | Emite el resumen de cambios con borde rojo. |

### Sala y dinámicas

| Comando | Parámetros | Función |
| :--- | :--- | :--- |
| `!ruleta` | `[survi\|killer]` | Genera 4 perks aleatorias con reto y opción de *reroll*. |
| `!lobby` | — | Abre una sala con controles para entrar, salir, cambiar rol y asignar equipos. |
| `!skillcheck` | — | Prueba de habilidad con botones y actualización de marcador. |
| `!quizperk` | — | Dinámica de adivinanza a partir de imágenes en `assets/dbd/perks/`. |
| `!encuesta` | `[killer\|mapa]` | Sorteo rápido para partidas personalizadas. |
| `!tilt` | — | Incrementa el contador personal y responde con una línea del archivo de frases. |
| `!top` | — | Muestra el acumulado local de puntos, aciertos y *tilts*. |

## Instalación y uso

```bash
npm install
