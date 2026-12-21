require('dotenv').config();
const fs = require('fs');
const path = require('path');

const TOKEN = (process.env.DISCORD_TOKEN || '').replace(/^["']|["']$/g, '').trim();
const CHANNEL_ID = '1498232750673760347';
const LOGO_PATH = path.join(__dirname, 'ratskull (1).png');
const ATTACHMENT_NAME = 'ratskull.png';

async function main() {
  if (!TOKEN) {
    console.error('Falta DISCORD_TOKEN en .env o entorno');
    process.exit(1);
  }
  if (!fs.existsSync(LOGO_PATH)) {
    console.error('No se encontró el logo en:', LOGO_PATH);
    process.exit(1);
  }

  const payload = {
    flags: 32768,
    allowed_mentions: { parse: ['everyone'] },
    components: [
      { type: 10, content: '@everyone' },
      {
        type: 17,
        accent_color: 15158332,
        components: [
          {
            type: 9,
            components: [{ type: 10, content: '**Publicado por RaT**' }],
            accessory: {
              type: 11,
              media: { url: `attachment://${ATTACHMENT_NAME}` },
            },
          },
          {
            type: 10,
            content: '### RAT CHANGELOG\n## Changelog · v2.1.0 (20/12)',
          },
          { type: 14, divider: true, spacing: 1 },
          {
            type: 10,
            content: [
              '### 🧰 Builds y utilidad',
              '• **!dbdbuild [survi|survivor|killer] [estilo]:** paginación de 5 por página desde `data/buildsesp.json`, perks en español con subtexto en inglés y fallback a **DBD Vault**.',
              '• **!dbdcodes [filtro]:** códigos activos y permanentes desde `data/codes.json`.',
              '• **!survivor / !killer / !perks:** consulta rápida de retratos y catálogo local.',
              '• **!rata:** check rápido con +115 frases aleatorias.',
              '',
              '### 🎮 Entretenimiento y sala (`dbd-fun.js`)',
              '• **!ruleta [survi|killer]:** build aleatoria de 4 perks (ES + EN) con reto y reroll.',
              '• **!lobby:** sala con botones para entrar, salir, cambiar rol y randomizar.',
              '• **!skillcheck:** prueba de habilidad con botones y puntos.',
              '• **!quizperk:** adivina la perk desde `assets/dbd/perks/`.',
              '• **!encuesta [killer|mapa]:** sorteo rápido para customs con reroll.',
              '• **!tilt / !top:** registro de excusas y ranking local.',
            ].join('\n'),
          },
        ],
      },
    ],
  };

  const form = new FormData();
  form.append('payload_json', JSON.stringify(payload));
  const buffer = fs.readFileSync(LOGO_PATH);
  form.append('files[0]', new Blob([buffer], { type: 'image/png' }), ATTACHMENT_NAME);

  const res = await fetch(`https://discord.com/api/v10/channels/${CHANNEL_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${TOKEN}`,
    },
    body: form,
  });

  const text = await res.text();
  console.log('Status:', res.status);
  console.log(text);
}

main().catch(console.error);