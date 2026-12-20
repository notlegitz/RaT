require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require('discord.js');

const PREFIX = '!';
const PORT = process.env.PORT || 3000;

function sanitizeToken(raw = '') {
  return String(raw)
    .replace(/^["']|["']$/g, '')
    .replace(/[\r\n\t\s]+/g, '')
    .trim();
}

function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const token = sanitizeToken(process.env.DISCORD_TOKEN);
if (!token) {
  console.error('Falta DISCORD_TOKEN en las variables de entorno o en .env');
  process.exit(1);
}

// ==========================================
// Servidor HTTP (health check para Render)
// ==========================================
const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', bot: 'RaT', uptime: process.uptime() }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`Health check HTTP activo en el puerto ${PORT}`);
});

// ==========================================
// Utilidades de datos locales
// ==========================================
function loadJsonSafe(relativePath, fallback) {
  try {
    const fullPath = path.join(__dirname, relativePath);
    if (!fs.existsSync(fullPath)) return fallback;
    const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error cargando ${relativePath}:`, err.message);
    return fallback;
  }
}

function findLocalAsset(subfolder, query) {
  const dir = path.join(__dirname, 'assets', 'dbd', subfolder);
  if (!fs.existsSync(dir)) return null;

  const target = normalize(query);
  if (!target) return null;

  const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
  const exact = files.find((f) => normalize(path.parse(f).name) === target);
  if (exact) return path.join(dir, exact);

  const partial = files.find((f) => normalize(path.parse(f).name).includes(target));
  return partial ? path.join(dir, partial) : null;
}

// ==========================================
// Configuración de !dbdbuild (DBD Vault)
// ==========================================
const BUILD_ALIASES = {
  gen: 'gen rush',
  gens: 'gen rush',
  'gen rush': 'gen rush',
  motores: 'gen rush',
  motor: 'gen rush',
  chase: 'chase',
  loop: 'loop',
  loops: 'loop',
  stealth: 'stealth',
  sigilo: 'stealth',
  solo: 'solo queue',
  'solo q': 'solo queue',
  'solo queue': 'solo queue',
  heal: 'healing',
  healing: 'healing',
  curacion: 'healing',
  meta: 'meta',
  polivalente: 'polivalente',
};

function buildDbdVaultUrl(rawQuery = '', role = 'survivor') {
  const cleaned = normalize(rawQuery)
    .replace(/\bbuild(s)?\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const mapped = BUILD_ALIASES[cleaned] || cleaned;
  const params = new URLSearchParams();
  if (role) params.set('role', role);

  return {
    query: mapped,
    url: `https://dbdvault.com/builds?${params.toString()}`,
  };
}

// ==========================================
// Frases para !rata
// ==========================================
const RATA_PHRASES = [
  '🐀 ¡RaT está vivo y buscando quesito en los motores!',
  '🐀 Presente. Alguien falló una prueba de habilidad...',
  '🐀 Todo activo por aquí. ¿Listos para otra partida de DBD?',
  '🐀 RaT en línea y vigilando la trampilla.',
];

// ==========================================
// Deduplicación en memoria
// ==========================================
const processedMessages = new Set();
const DEDUP_TTL_MS = 30_000;

function markProcessed(id) {
  if (processedMessages.has(id)) return false;
  processedMessages.add(id);
  setTimeout(() => processedMessages.delete(id), DEDUP_TTL_MS).unref();
  return true;
}

// ==========================================
// Cliente de Discord
// ==========================================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once('clientReady', () => {
  console.log(`RaT conectado como ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
  try {
    if (message.author.bot || !message.content.startsWith(PREFIX)) return;
    if (!markProcessed(message.id)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
    const command = (args.shift() || '').toLowerCase();

    // -------------------------
    // !rata
    // -------------------------
    if (command === 'rata') {
      const phrase = RATA_PHRASES[Math.floor(Math.random() * RATA_PHRASES.length)];
      return message.reply(phrase);
    }

    // -------------------------
    // !dbdbuild [killer|survivor] <estilo/filtro>
    // -------------------------
    if (command === 'dbdbuild') {
      const rawArgs = args.join(' ').trim();

      let role = 'survivor';
      let searchText = rawArgs;
      if (/^killer\b/i.test(rawArgs)) {
        role = 'killer';
        searchText = rawArgs.replace(/^killer\b/i, '').trim();
      } else if (/^survivor\b/i.test(rawArgs)) {
        role = 'survivor';
        searchText = rawArgs.replace(/^survivor\b/i, '').trim();
      }

      const { query, url } = buildDbdVaultUrl(searchText, role);

      const embed = new EmbedBuilder()
        .setColor(3447003)
        .setTitle(query ? `🔎 Builds · "${query}" (${role})` : `📚 Builds de ${role}`)
        .setDescription(
          query
            ? `Abre **DBD Vault**, pulsa **BUSCAR** (o \`/\`), ve a la pestaña **BUILDS** y escribe \`${query}\` para ver todas las builds de ese estilo (sin importar creador ni personaje).`
            : `Explora las builds mejor valoradas para **${role}** en **DBD Vault**.`
        )
        .setFooter({ text: 'RaT · Dead by Daylight' });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Ver builds en DBD Vault')
          .setStyle(ButtonStyle.Link)
          .setURL(url)
      );

      return message.reply({ embeds: [embed], components: [row] });
    }

    // -------------------------
    // !dbdcodes [filtro]
    // -------------------------
    if (command === 'dbdcodes') {
      const codes = loadJsonSafe('data/codes.json', []);
      if (!Array.isArray(codes) || codes.length === 0) {
        return message.reply('No se encontraron códigos en `data/codes.json`.');
      }

      const filter = normalize(args.join(' '));
      const filtered = filter
        ? codes.filter((c) => {
            const haystack = normalize(
              [c.code, c.reward, c.description, c.type, c.status].filter(Boolean).join(' ')
            );
            return haystack.includes(filter);
          })
        : codes;

      if (filtered.length === 0) {
        return message.reply(`No hay códigos que coincidan con **${args.join(' ')}**.`);
      }

      const preview = filtered.slice(0, 15);
      const lines = preview.map((c) => {
        const codeText = c.code ? `\`${c.code}\`` : '`SIN_CODIGO`';
        const reward = c.reward || c.description || 'Recompensa disponible';
        const badge = c.type || c.status ? ` *(${c.type || c.status})*` : '';
        return `• ${codeText} — ${reward}${badge}`;
      });

      const embed = new EmbedBuilder()
        .setColor(3447003)
        .setTitle(filter ? `🎟️ Códigos DBD · "${args.join(' ')}"` : '🎟️ Códigos de Dead by Daylight')
        .setDescription(lines.join('\n').slice(0, 4096))
        .setFooter({
          text:
            filtered.length > preview.length
              ? `Mostrando ${preview.length} de ${filtered.length} resultados · Usa un filtro más específico`
              : `Total: ${filtered.length} código(s) · RaT`,
        });

      return message.reply({ embeds: [embed] });
    }

    // -------------------------
    // !survivor <nombre>
    // -------------------------
    if (command === 'survivor') {
      const query = args.join(' ').trim();
      if (!query) return message.reply('Uso: `!survivor <nombre>`');

      const assetPath = findLocalAsset('survivors', query);
      const embed = new EmbedBuilder()
        .setColor(3447003)
        .setTitle(`🏃 Survivor: ${query}`)
        .setFooter({ text: 'RaT · Dead by Daylight' });

      if (assetPath) {
        const fileName = path.basename(assetPath);
        const file = new AttachmentBuilder(assetPath, { name: fileName });
        embed.setImage(`attachment://${fileName}`);
        return message.reply({ embeds: [embed], files: [file] });
      }

      embed.setDescription('No se encontró un retrato local en `assets/dbd/survivors/`.');
      return message.reply({ embeds: [embed] });
    }

    // -------------------------
    // !killer <nombre>
    // -------------------------
    if (command === 'killer') {
      const query = args.join(' ').trim();
      if (!query) return message.reply('Uso: `!killer <nombre>`');

      const assetPath = findLocalAsset('killers', query);
      const embed = new EmbedBuilder()
        .setColor(15158332)
        .setTitle(`🔪 Killer: ${query}`)
        .setFooter({ text: 'RaT · Dead by Daylight' });

      if (assetPath) {
        const fileName = path.basename(assetPath);
        const file = new AttachmentBuilder(assetPath, { name: fileName });
        embed.setImage(`attachment://${fileName}`);
        return message.reply({ embeds: [embed], files: [file] });
      }

      embed.setDescription('No se encontró un retrato local en `assets/dbd/killers/`.');
      return message.reply({ embeds: [embed] });
    }

    // -------------------------
    // !perks [filtro]
    // -------------------------
    if (command === 'perks') {
      const dir = path.join(__dirname, 'assets', 'dbd', 'perks');
      if (!fs.existsSync(dir)) {
        return message.reply('No existe la carpeta `assets/dbd/perks/`.');
      }

      const filter = normalize(args.join(' '));
      const allPerks = fs
        .readdirSync(dir)
        .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))
        .map((f) => path.parse(f).name);

      const matches = filter
        ? allPerks.filter((name) => normalize(name).includes(filter))
        : allPerks;

      if (matches.length === 0) {
        return message.reply(`No se encontraron perks con **${args.join(' ')}**.`);
      }

      const preview = matches.slice(0, 20);
      const embed = new EmbedBuilder()
        .setColor(3447003)
        .setTitle(filter ? `🧩 Perks · "${args.join(' ')}"` : '🧩 Catálogo de Perks')
        .setDescription(preview.map((p) => `• ${p}`).join('\n').slice(0, 4096))
        .setFooter({
          text:
            matches.length > preview.length
              ? `Mostrando ${preview.length} de ${matches.length} perks`
              : `Total: ${matches.length} perk(s) · RaT`,
        });

      return message.reply({ embeds: [embed] });
    }
  } catch (err) {
    console.error('Error procesando mensaje:', err);
  }
});

client.login(token).catch((err) => {
  console.error('Error al iniciar sesión en Discord:', err);
  process.exit(1);
});