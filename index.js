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
const dbdFun = require('./dbd-fun');
const {
  handleMessageXp,
  getLeaderboard,
  loadLevels,
  xpForNextLevel,
} = require('./levels');

const PREFIX = '!';
const PORT = process.env.PORT || 3000;
const BUILDS_PAGE_SIZE = 5;

const COLOR_RED = 0xe74c3c; // 15158332
const COLOR_BLUE = 3447003;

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

function flattenBuildsPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.builds)) return payload.builds;
    const out = [];
    for (const [key, val] of Object.entries(payload)) {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === 'object') {
            out.push({
              ...item,
              archetypes: Array.isArray(item.archetypes) ? item.archetypes : [key],
            });
          }
        }
      }
    }
    return out;
  }
  return [];
}

function loadBuildsData() {
  const esp = flattenBuildsPayload(loadJsonSafe('data/buildsesp.json', null));
  if (esp.length > 0) return esp;
  return flattenBuildsPayload(loadJsonSafe('data/builds.json', []));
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
// Diccionario ES -> EN de perks (para subtexto)
// ==========================================
const PERK_ES_TO_EN = {
  'deja vu': 'Deja Vu',
  'demuestra tu valia': 'Prove Thyself',
  'hiperconcentracion': 'Hyperfocus',
  'apostar': 'Stake Out',
  'resiliencia': 'Resilience',
  'construccion duradera': 'Built to Last',
  'clarividencia': 'Visionary',
  'manitas': 'Streetwise',
  'sabiduria de la niebla': 'Fogwise',
  'fuera de registro': 'Off the Record',
  'exceso de celo': 'Overzealous',
  'via rapida': 'Fast Track',
  'mejor juntos': 'Better Together',
  'ventanas de oportunidad': 'Windows of Opportunity',
  'agilidad': 'Lithe',
  'aterrizaje equilibrado': 'Balanced Landing',
  'adrenalina': 'Adrenaline',
  'golpe decisivo': 'Decisive Strike',
  'destreza': 'Finesse',
  'carrera explosiva': 'Sprint Burst',
  'vigilancia': 'Vigil',
  'inquebrantable': 'Unbreakable',
  'dead hard': 'Dead Hard',
  'peso ligero': 'Lightweight',
  'evasion urbana': 'Urban Evasion',
  'espiritu calmado': 'Calm Spirit',
  'voluntad de hierro': 'Iron Will',
  'rapido y silencioso': 'Quick & Quiet',
  'de frente': 'Head On',
  'engano': 'Deception',
  'estrella de la suerte': 'Lucky Star',
  'nos hara salir adelante': "We'll Make It",
  'conocimiento botanico': 'Botany Knowledge',
  'medidas desesperadas': 'Desperate Measures',
  'empatia': 'Empathy',
  'intervencion corrupta': 'Corrupt Intervention',
  'azote: resonancia del dolor': 'Scourge Hook: Pain Resonance',
  'estalla la comadreja': 'Pop Goes the Weasel',
  'callejon sin salida': 'Deadlock',
  'desarmar': 'Bamboozle',
  'guardar lo mejor para el final': 'Save the Best for Last',
  'agitacion': 'Agitation',
};

function getPerkEnglish(perkEs, build, idx) {
  if (Array.isArray(build?.perksEn) && build.perksEn[idx]) {
    return build.perksEn[idx];
  }
  return PERK_ES_TO_EN[normalize(perkEs)] || null;
}

// ==========================================
// Configuración de !dbdbuild (arquetipos + fallback)
// ==========================================
const ARCHETYPE_ALIASES = {
  gen: 'gen rush',
  gens: 'gen rush',
  motores: 'gen rush',
  motor: 'gen rush',
  'gen build': 'gen rush',
  'gen rush build': 'gen rush',
  chase: 'chase',
  'chase build': 'chase',
  loop: 'loop',
  loops: 'loop',
  'loop build': 'loop',
  sigilo: 'stealth',
  stealth: 'stealth',
  curacion: 'heal',
  healing: 'heal',
  soporte: 'support',
  'solo q': 'solo',
  'solo queue': 'solo',
  'anti gen': 'anti-gen',
  'anti-gen': 'anti-gen',
};

function parseRoleAndQuery(rawArgs = '') {
  const trimmed = rawArgs.trim();
  let roleFilter = null;
  let queryText = trimmed;

  if (/^(killer|kill)\b/i.test(trimmed)) {
    roleFilter = 'killer';
    queryText = trimmed.replace(/^(killer|kill)\b/i, '').trim();
  } else if (/^(survivor|survi|surv|veri)\b/i.test(trimmed)) {
    roleFilter = 'survivor';
    queryText = trimmed.replace(/^(survivor|survi|surv|veri)\b/i, '').trim();
  }

  return { roleFilter, queryText };
}

function resolveArchetypeQuery(raw = '') {
  const cleaned = normalize(raw)
    .replace(/\bbuild(s)?\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return ARCHETYPE_ALIASES[cleaned] || cleaned;
}

function getMatchingBuilds(queryText, roleFilter) {
  const builds = loadBuildsData();
  const q = resolveArchetypeQuery(queryText);

  return builds.filter((b) => {
    const role = normalize(b.role || '');
    if (roleFilter && role && role !== roleFilter) return false;
    if (!q) return true;

    const perksEs = Array.isArray(b.perks) ? b.perks : [];
    const perksEn = perksEs.map((p, i) => getPerkEnglish(p, b, i)).filter(Boolean);
    const archs = [
      ...(Array.isArray(b.archetypes) ? b.archetypes : []),
      ...(Array.isArray(b.tags) ? b.tags : []),
      b.category,
      b.style,
    ]
      .filter(Boolean)
      .map((a) => normalize(a));

    const haystack = normalize([b.name, b.note, b.description, ...perksEs, ...perksEn, ...archs].join(' '));
    return archs.some((a) => a.includes(q) || q.includes(a)) || haystack.includes(q);
  });
}

function buildDbdVaultFallbackUrl(roleFilter) {
  const role = roleFilter === 'killer' ? 'killer' : 'survivor';
  const params = new URLSearchParams({ role });
  return `https://dbdvault.com/builds?${params.toString()}`;
}

function buildBuildsEmbed({ queryLabel, roleFilter, items, page }) {
  const totalPages = Math.max(1, Math.ceil(items.length / BUILDS_PAGE_SIZE));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const slice = items.slice(
    safePage * BUILDS_PAGE_SIZE,
    safePage * BUILDS_PAGE_SIZE + BUILDS_PAGE_SIZE
  );

  const lines = slice.map((b, idx) => {
    const n = safePage * BUILDS_PAGE_SIZE + idx + 1;
    const perksEs = Array.isArray(b.perks) ? b.perks : [];
    const perksEn = perksEs.map((p, i) => getPerkEnglish(p, b, i) || p);
    const roleTag = normalize(b.role) === 'killer' ? 'Killer' : 'Survivor';

    const esLine = perksEs.length ? `**${perksEs.join(' · ')}**` : '*Sin perks*';
    const enLine = perksEn.length ? `-# EN: ${perksEn.join(' · ')}` : '';
    const noteText = b.note || b.description || '';
    const noteLine = noteText ? `-# ${noteText}` : '';

    return [`**${n}. ${b.name || 'Build'}** · *${roleTag}*`, esLine, enLine, noteLine]
      .filter(Boolean)
      .join('\n');
  });

  const embed = new EmbedBuilder()
    .setColor(roleFilter === 'killer' ? COLOR_RED : COLOR_BLUE)
    .setTitle(
      queryLabel
        ? `🧰 Builds · ${queryLabel}${roleFilter ? ` (${roleFilter})` : ''}`
        : `🧰 Builds${roleFilter ? ` (${roleFilter})` : ''}`
    )
    .setDescription(lines.join('\n\n').slice(0, 4096))
    .setFooter({
      text: `Página ${safePage + 1}/${totalPages} · ${items.length} build(s) · RaT`,
    });

  const components = [];
  if (totalPages > 1) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`builds_prev:${safePage}:${roleFilter || 'all'}:${encodeURIComponent(queryLabel)}`)
          .setLabel('◀ 5 anteriores')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage === 0),
        new ButtonBuilder()
          .setCustomId(`builds_next:${safePage}:${roleFilter || 'all'}:${encodeURIComponent(queryLabel)}`)
          .setLabel('Siguientes 5 ▶')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage >= totalPages - 1)
      )
    );
  }

  return { embed, components };
}

// ==========================================
// Changelog (raya roja)
// ==========================================
function buildChangelogEmbed(customNote = '') {
  const sections = [
    '• **`!dbdbuild` con arquetipos y paginación:** 5 builds por página desde `data/buildsesp.json`, perks en ES con subtexto EN y fallback a DBD Vault.',
    '• **`!rata` recargado:** más de 100 frases aleatorias desde `data/rata-phrases.json`.',
    '• **Minijuegos y sala (`dbd-fun.js`):** `!ruleta`, `!lobby`, `!skillcheck`, `!quizperk`, `!encuesta`, `!tilt` y `!top`.',
    '• **Niveles por actividad (`levels.js`):** XP por mensaje, recompensas cada 5 niveles con roles de killers y comandos `!nivel` / `!leaderboard`.',
  ];

  if (customNote) {
    sections.push(`• **Nota:** ${customNote}`);
  }

  return new EmbedBuilder()
    .setColor(COLOR_RED)
    .setTitle('📋 Changelog · RaT (Dead by Daylight)')
    .setDescription(sections.join('\n'))
    .setTimestamp()
    .setFooter({ text: 'RaT · Actualización' });
}

// ==========================================
// Frases para !rata (desde data/rata-phrases.json)
// ==========================================
const DEFAULT_RATA_PHRASES = [
  '🐀 Estoy aquí, no me jodas.',
  '🐀 Sí, vivo. ¿Ahora me vas a dejar en paz o qué?',
];

function getRataPhrases() {
  const loaded = loadJsonSafe('data/rata-phrases.json', null);
  return Array.isArray(loaded) && loaded.length > 0 ? loaded : DEFAULT_RATA_PHRASES;
}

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
    GatewayIntentBits.GuildMembers,
  ],
});

client.once('clientReady', () => {
  console.log(`RaT conectado como ${client.user.tag}`);
});

client.on('debug', (msg) => {
  if (
    msg.includes('Token') ||
    msg.includes('WS') ||
    msg.includes('Shard') ||
    msg.includes('Connect') ||
    msg.includes('Identify') ||
    msg.includes('Heartbeat') ||
    msg.includes('Close') ||
    msg.includes('Invalid')
  ) {
    console.log('DBG:', msg);
  }
});

client.on('error', (err) => {
  console.error('Error del cliente de Discord:', err);
});

client.on('shardError', (err) => {
  console.error('shardError:', err);
});

client.on('shardDisconnect', (event, id) => {
  console.warn(`shardDisconnect (id=${id}, code=${event?.code}):`, event?.reason || '');
});

client.on('invalidated', () => {
  console.error('Sesión de Discord invalidada.');
});

process.on('unhandledRejection', (err) => {
  console.error('UnhandledRejection:', err);
});

const funCtx = {
  loadBuildsData,
  perkEsToEn: PERK_ES_TO_EN,
  getRataPhrases,
};

client.on('interactionCreate', async (interaction) => {
  try {
    if (!interaction.isButton()) return;

    const handledFun = await dbdFun.handleFunInteraction(interaction, funCtx);
    if (handledFun !== false) return;

    const [action, pageStr, roleRaw, encodedQuery] = interaction.customId.split(':');
    if (action !== 'builds_prev' && action !== 'builds_next') return;

    const currentPage = Number(pageStr) || 0;
    const nextPage = action === 'builds_next' ? currentPage + 1 : currentPage - 1;
    const roleFilter = roleRaw === 'all' ? null : roleRaw;
    const queryLabel = decodeURIComponent(encodedQuery || '');
    const queryText = queryLabel === 'todas' ? '' : queryLabel;

    const matches = getMatchingBuilds(queryText, roleFilter);
    if (matches.length === 0) {
      return interaction.update({
        content: 'Ya no hay builds en este filtro para paginar.',
        components: [],
      });
    }

    const { embed, components } = buildBuildsEmbed({
      queryLabel,
      roleFilter,
      items: matches,
      page: nextPage,
    });

    await interaction.update({ embeds: [embed], components });
  } catch (err) {
    console.error('Error en interacción de botones:', err);
  }
});

client.on('messageCreate', async (message) => {
  try {
    if (message.author.bot) return;
    if (!markProcessed(message.id)) return;

    // XP por actividad en servidor (no bloquea comandos ni quiz)
    if (message.guild) {
      const levelUp = await handleMessageXp(message);
      if (levelUp) {
        const displayName = message.member?.displayName || message.author.username;
        const text = levelUp.unlockedTitle
          ? `🩸 **${displayName}** ha subido al **nivel ${levelUp.level}**, ¡has obtenido el título de **${levelUp.unlockedTitle}**!`
          : `⬆️ **${displayName}** ha subido al **nivel ${levelUp.level}**.`;
        await message.channel.send(text).catch(() => null);
      }
    }

    if (!message.content.startsWith(PREFIX)) {
      await dbdFun.tryResolveQuizAnswer(message);
      return;
    }

    const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
    const command = (args.shift() || '').toLowerCase();

    if (command === 'nivel') {
      if (!message.guild) return message.reply('Este comando solo funciona en servidores.');
      const guildData = loadLevels()[message.guild.id] || {};
      const targetUser = message.mentions.users.first() || message.author;
      const stats = guildData[targetUser.id] || { level: 1, xp: 0, messages: 0 };
      const needed = xpForNextLevel(stats.level);

      const embed = new EmbedBuilder()
        .setColor(COLOR_RED)
        .setTitle(`🩸 Nivel de ${targetUser.username}`)
        .setDescription(
          `• **Nivel:** ${stats.level}\n• **XP:** ${stats.xp} / ${needed}\n• **Mensajes:** ${stats.messages}`
        )
        .setFooter({ text: 'RaT · Recompensas cada 5 niveles' });

      return message.reply({ embeds: [embed] });
    }

    if (command === 'leaderboard' || command === 'topnivel') {
      if (!message.guild) return message.reply('Este comando solo funciona en servidores.');
      const top = getLeaderboard(message.guild.id, 10);
      if (!top.length) {
        return message.reply('Aún no hay actividad registrada en el leaderboard.');
      }

      const lines = top.map(
        (entry, i) =>
          `${i + 1}. <@${entry.userId}> — Nivel **${entry.level}** (${entry.xp} XP · ${entry.messages} msgs)`
      );

      const embed = new EmbedBuilder()
        .setColor(COLOR_RED)
        .setTitle('🏆 Leaderboard · RaT')
        .setDescription(lines.join('\n').slice(0, 4096))
        .setFooter({ text: 'RaT · Escalera de Killers' });

      return message.reply({ embeds: [embed] });
    }

    if (command === 'changelog') {
      const note = args.join(' ').trim();
      return message.reply({ embeds: [buildChangelogEmbed(note)] });
    }

    if (command === 'rata') {
      const phrases = getRataPhrases();
      const phrase = phrases[Math.floor(Math.random() * phrases.length)];
      return message.reply(phrase);
    }

    if (command === 'ruleta') return dbdFun.handleRuleta(message, args, funCtx);
    if (command === 'lobby') return dbdFun.handleLobby(message);
    if (command === 'skillcheck') return dbdFun.handleSkillcheck(message);
    if (command === 'quizperk') return dbdFun.handleQuizPerk(message);
    if (command === 'encuesta') return dbdFun.handleEncuesta(message, args);
    if (command === 'tilt') return dbdFun.handleTilt(message, getRataPhrases);
    if (command === 'top') return dbdFun.handleTop(message);

    if (command === 'dbdbuild') {
      const rawArgs = args.join(' ').trim();
      const { roleFilter, queryText } = parseRoleAndQuery(rawArgs);
      const matches = getMatchingBuilds(queryText, roleFilter);

      if (matches.length === 0) {
        const fallbackUrl = buildDbdVaultFallbackUrl(roleFilter);
        const embed = new EmbedBuilder()
          .setColor(roleFilter === 'killer' ? COLOR_RED : COLOR_BLUE)
          .setTitle(`🔎 Sin builds locales para "${rawArgs || 'filtro'}"`)
          .setDescription(
            'No encontré coincidencias en `data/buildsesp.json`. Revisa que el JSON tenga builds de ese estilo o abre **DBD Vault**.'
          )
          .setFooter({ text: 'RaT · Dead by Daylight' });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setLabel('Abrir DBD Vault')
            .setStyle(ButtonStyle.Link)
            .setURL(fallbackUrl)
        );

        return message.reply({ embeds: [embed], components: [row] });
      }

      const { embed, components } = buildBuildsEmbed({
        queryLabel: queryText || 'todas',
        roleFilter,
        items: matches,
        page: 0,
      });

      return message.reply({ embeds: [embed], components });
    }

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
        .setColor(COLOR_BLUE)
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

    if (command === 'survivor') {
      const query = args.join(' ').trim();
      if (!query) return message.reply('Uso: `!survivor <nombre>`');

      const assetPath = findLocalAsset('survivors', query);
      const embed = new EmbedBuilder()
        .setColor(COLOR_BLUE)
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

    if (command === 'killer') {
      const query = args.join(' ').trim();
      if (!query) return message.reply('Uso: `!killer <nombre>`');

      const assetPath = findLocalAsset('killers', query);
      const embed = new EmbedBuilder()
        .setColor(COLOR_RED)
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
        .setColor(COLOR_BLUE)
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

console.log('BOOT check:', {
  cwd: process.cwd(),
  hasToken: Boolean(token),
  tokenLen: token.length,
  hasDbdFun: typeof dbdFun?.handleRuleta,
  hasLevels: typeof handleMessageXp,
});

setTimeout(() => {
  console.log('WATCHDOG 10s:', {
    user: client.user?.tag || null,
    readyAt: client.readyAt || null,
    wsStatus: client.ws?.status ?? null,
  });
}, 10_000).unref();

setTimeout(() => {
  console.log('WATCHDOG 25s:', {
    user: client.user?.tag || null,
    readyAt: client.readyAt || null,
    wsStatus: client.ws?.status ?? null,
  });
}, 25_000).unref();

(async () => {
  try {
    const res = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    console.log('REST check:', res.status, data?.username || data?.message || '');
  } catch (err) {
    console.error('REST check ERROR:', err?.message || err);
  }
})();

client.login(token).catch((err) => {
  console.error('Error al iniciar sesión en Discord:', err);
});