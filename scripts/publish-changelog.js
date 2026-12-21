require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');

function sanitizeToken(raw = '') {
  return String(raw).replace(/^["']|["']$/g, '').replace(/[\r\n\t\s]+/g, '').trim();
}

const token = sanitizeToken(process.env.DISCORD_TOKEN);
if (!token) {
  console.error('Falta DISCORD_TOKEN.');
  process.exit(1);
}

const dataPath = path.join(__dirname, '..', 'data', 'changelog.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('clientReady', async () => {
  try {
    const channel = await client.channels.fetch(data.channelId);
    if (!channel || !channel.isTextBased()) {
      throw new Error('Canal no encontrado o no es de texto.');
    }

    const body = [
      data.heading || '',
      '',
      ...(data.sections || []).flatMap((sec) => [
        sec.title,
        ...(sec.items || []).map((item) => `• ${item}`),
        '',
      ]),
    ]
      .join('\n')
      .trim();

    const authorIcon =
      data.authorIconUrl && data.authorIconUrl.trim()
        ? data.authorIconUrl.trim()
        : client.user.displayAvatarURL();

    const embed = new EmbedBuilder()
      .setColor(data.color ?? 3447003)
      .setAuthor({
        name: data.authorName || 'Changelog',
        iconURL: authorIcon,
      })
      .setTitle(data.title || 'CHANGELOG')
      .setDescription(body.slice(0, 4096))
      .setTimestamp();

    if (data.thumbnailUrl && data.thumbnailUrl.trim()) {
      embed.setThumbnail(data.thumbnailUrl.trim());
    }
    if (data.footer) embed.setFooter({ text: data.footer });

    await channel.send({
      content: data.mentionEveryone ? '@everyone' : undefined,
      embeds: [embed],
      allowedMentions: data.mentionEveryone ? { parse: ['everyone'] } : { parse: [] },
    });

    console.log('Changelog publicado correctamente.');
  } catch (err) {
    console.error('Error al publicar changelog:', err);
    process.exitCode = 1;
  } finally {
    client.destroy();
  }
});

client.login(token);
