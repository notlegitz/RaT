require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');
const { Client, GatewayIntentBits, EmbedBuilder, AttachmentBuilder } = require('discord.js');

// --- Servidor HTTP para Render ---
const PORT = Number(process.env.PORT) || 3000;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('RaT DBD bot OK');
  })
  .listen(PORT, () => {
    console.log(`Servidor HTTP escuchando en el puerto ${PORT}`);
  });

// --- Sanitización de token ---
function sanitizeToken(raw = '') {
  return String(raw)
    .replace(/^["']|["']$/g, '')
    .replace(/[\r\n\t\s]+/g, '')
    .trim();
}

const token = sanitizeToken(process.env.DISCORD_TOKEN);
if (!token) {
  console.error('Falta DISCORD_TOKEN en las variables de entorno.');
  process.exit(1);
}

// --- Assets locales ---
const DBD_DIR = path.join(__dirname, 'assets', 'dbd');
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif'];

function normalizeText(str = '') {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s:.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(str = '') {
  return normalizeText(str).replace(/[^a-z0-9]+/g, '');
}

function listLocalAssets(subfolder) {
  const dir = path.join(DBD_DIR, subfolder);
  if (!fs.existsSync(dir)) return [];

  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => {
      const ext = path.extname(d.name).toLowerCase();
      if (!IMAGE_EXTS.includes(ext)) return null;
      const baseName = path.basename(d.name, ext);
      return {
        filePath: path.join(dir, d.name),
        fileName: d.name,
        label: baseName.replace(/[_-]+/g, ' ').trim(),
        slug: slugify(baseName),
      };
    })
    .filter(Boolean);
}

function findLocalAsset(subfolder, query) {
  const entries = listLocalAssets(subfolder);
  const target = slugify(query);
  if (!target || !entries.length) return null;

  return (
    entries.find((e) => e.slug === target) ||
    entries.find((e) => e.slug.includes(target) || target.includes(e.slug)) ||
    null
  );
}

function buildAttachment(entry) {
  if (!entry || !fs.existsSync(entry.filePath)) return null;
  return {
    attachment: new AttachmentBuilder(entry.filePath, { name: entry.fileName }),
    url: `attachment://${entry.fileName}`,
  };
}

// --- Deduplicación de mensajes en memoria ---
const seenMessages = new Map();
const SEEN_TTL_MS = 60_000;

function markMessageSeen(id) {
  const now = Date.now();
  if (seenMessages.size > 500) {
    for (const [k, ts] of seenMessages.entries()) {
      if (now - ts > SEEN_TTL_MS) seenMessages.delete(k);
    }
  }
  if (seenMessages.has(id)) return false;
  seenMessages.set(id, now);
  return true;
}

// --- Cliente Discord ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once('clientReady', (c) => {
  const killers = listLocalAssets('killers').length;
  const survivors = listLocalAssets('survivors').length;
  const perks = listLocalAssets('perks').length;
  console.log(
    `Bot encendido como ${c.user.tag} | assets: ${killers} killers, ${survivors} survivors, ${perks} perks`
  );
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!message.content.startsWith('!')) return;
  if (!markMessageSeen(message.id)) return;

  const withoutPrefix = message.content.slice(1).trim();
  const spaceIdx = withoutPrefix.indexOf(' ');
  const cmd = (spaceIdx === -1 ? withoutPrefix : withoutPrefix.slice(0, spaceIdx)).toLowerCase();
  const arg = (spaceIdx === -1 ? '' : withoutPrefix.slice(spaceIdx + 1))
    .replace(/^["']|["']$/g, '')
    .trim();

  if (cmd === 'dbdbuild') {
    if (!arg) {
      return message.reply('Uso: `!dbdbuild <nombre>` (ej. `!dbdbuild Sable` o `!dbdbuild Hag`).');
    }

    const survivorMatch = findLocalAsset('survivors', arg);
    const killerMatch = findLocalAsset('killers', arg);
    const chosen = killerMatch || survivorMatch;
    const role = killerMatch ? 'killer' : survivorMatch ? 'survivor' : null;
    const url =
      role === 'killer'
        ? 'https://www.dbdbuilds.com/killer'
        : role === 'survivor'
          ? 'https://www.dbdbuilds.com/survivor'
          : 'https://www.dbdbuilds.com/';

    const att = buildAttachment(chosen);
    const embed = new EmbedBuilder()
      .setTitle(`Builds — ${chosen ? chosen.label : arg}`)
      .setURL(url)
      .setDescription(`Consulta las builds actualizadas en [dbdbuilds.com](${url}).`)
      .setFooter({ text: role ? `Catálogo local (${role})` : 'dbdbuilds.com' });

    if (att) embed.setThumbnail(att.url);

    return message.reply({
      embeds: [embed],
      files: att ? [att.attachment] : [],
    });
  }

  if (cmd === 'perks') {
    const allPerks = listLocalAssets('perks');
    if (!allPerks.length) {
      return message.reply('Consulta las perks en https://www.dbdbuilds.com/');
    }

    const target = slugify(arg);
    const matches = target
      ? allPerks.filter((p) => p.slug.includes(target) || target.includes(p.slug))
      : allPerks;

    if (!matches.length) {
      return message.reply(
        `Sin coincidencias locales para **${arg}**. Revisa en https://www.dbdbuilds.com/`
      );
    }

    const top = matches[0];
    const att = buildAttachment(top);
    const preview = matches
      .slice(0, 15)
      .map((p) => `• ${p.label}`)
      .join('\n');

    const embed = new EmbedBuilder()
      .setTitle(arg ? `Perks — ${arg}` : 'Perks')
      .setURL('https://www.dbdbuilds.com/')
      .setDescription(`${preview}\n\nMás detalles en [dbdbuilds.com](https://www.dbdbuilds.com/).`)
      .setFooter({ text: `${matches.length} coincidencia(s)` });

    if (att) embed.setThumbnail(att.url);

    return message.reply({
      embeds: [embed],
      files: att ? [att.attachment] : [],
    });
  }

  if (cmd === 'survivor') {
    if (!arg) {
      return message.reply('Uso: `!survivor <nombre>` (ej. `!survivor Sable`).');
    }

    const entry = findLocalAsset('survivors', arg);
    const url = 'https://www.dbdbuilds.com/survivor';
    if (!entry) {
      return message.reply(`Sin retrato local para **${arg}**. Revisa en ${url}`);
    }

    const att = buildAttachment(entry);
    const embed = new EmbedBuilder()
      .setTitle(`Survivor — ${entry.label}`)
      .setURL(url)
      .setDescription(`Builds en [dbdbuilds.com/survivor](${url}).`)
      .setFooter({ text: 'assets/dbd/survivors' });

    if (att) embed.setImage(att.url);

    return message.reply({
      embeds: [embed],
      files: att ? [att.attachment] : [],
    });
  }

  if (cmd === 'killer') {
    if (!arg) {
      return message.reply('Uso: `!killer <nombre>` (ej. `!killer Hag`).');
    }

    const entry = findLocalAsset('killers', arg);
    const url = 'https://www.dbdbuilds.com/killer';
    if (!entry) {
      return message.reply(`Sin retrato local para **${arg}**. Revisa en ${url}`);
    }

    const att = buildAttachment(entry);
    const embed = new EmbedBuilder()
      .setTitle(`Killer — ${entry.label}`)
      .setURL(url)
      .setDescription(`Builds en [dbdbuilds.com/killer](${url}).`)
      .setFooter({ text: 'assets/dbd/killers' });

    if (att) embed.setImage(att.url);

    return message.reply({
      embeds: [embed],
      files: att ? [att.attachment] : [],
    });
  }
});

client.login(token).catch((err) => {
  console.error('Error al iniciar sesión en Discord:', err);
  process.exit(1);
});