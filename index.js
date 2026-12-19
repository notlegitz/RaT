process.maxHeaderSize = 32768;

const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const http = require('http');

const PORT = process.env.PORT || 3000;

// Mini servidor HTTP para mantener vivo el servicio web en Render
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('¡RaT-Bot DBD activo 24/7!');
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.warn(`⚠️ El puerto ${PORT} ya está en uso; el bot continuará sin levantar un segundo servidor HTTP.`);
    } else {
        console.error('❌ Error del servidor HTTP:', err);
    }
});

server.listen(PORT, () => {
    console.log(`🌐 Servidor HTTP escuchando en el puerto ${PORT}`);
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

const TOKEN = process.env.DISCORD_TOKEN;
if (!TOKEN) {
    console.error('❌ Falta la variable de entorno DISCORD_TOKEN. Configúrala en Render o en tu terminal antes de iniciar.');
    process.exit(1);
}

// Base inicial de perks de Dead by Daylight (reemplaza `image` por URLs HTTPS directas y verificadas)
const DBD_PERKS = {
    'sprint burst': {
        name: 'Sprint Burst',
        role: 'Survivor',
        character: 'Meg Thomas',
        summary: 'Al empezar a correr, otorga un impulso de velocidad del 150% durante 3 segundos y deja Exhausted por 40 segundos.',
        image: null
    },
    'dead hard': {
        name: 'Dead Hard',
        role: 'Survivor',
        character: 'David King',
        summary: 'Estando herido, activa el efecto Endurance durante 0.5 segundos al pulsar el botón de habilidad.',
        image: null
    },
    'pop goes the weasel': {
        name: 'Pop Goes the Weasel',
        role: 'Killer',
        character: 'The Clown',
        summary: 'Tras colgar a un superviviente, dañar el siguiente generador le quita progreso de inmediato.',
        image: null
    }
};

// Base inicial de builds de ejemplo
const SAMPLE_BUILDS = {
    survivor: [
        {
            name: 'Loop & Exhaustion',
            perks: ['Sprint Burst', 'Dead Hard'],
            notes: 'Enfocada en aguantar persecuciones y estirar chases.'
        }
    ],
    killer: [
        {
            name: 'Gen Control',
            perks: ['Pop Goes the Weasel'],
            notes: 'Presión tras gancho para frenar reparación de generadores.'
        }
    ]
};

client.once('ready', () => {
    console.log(`✅ ¡Bot encendido y conectado como ${client.user.tag}!`);
});

client.on('error', (err) => {
    console.error('❌ Error del cliente de Discord:', err);
});

process.on('unhandledRejection', (reason) => {
    console.error('❌ Promesa rechazada sin manejar:', reason);
});

client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    const rawContent = message.content.trim();
    const content = rawContent.toLowerCase();

    try {
        // ==========================================
        // 1. COMANDO PING
        // ==========================================
        if (content === '!ping') {
            return await message.reply('¡Pong! 🏓 El bot está en línea y listo para DBD.');
        }

        // ==========================================
        // 2. COMANDO MEME
        // ==========================================
        if (content === '!meme' || content.startsWith('!meme ')) {
            const rawInput = rawContent.slice(5).trim();
            let topText = '';
            let bottomText = '';
            let templateId = 'drake';

            if (rawInput.includes('|')) {
                const parts = rawInput.split('|');
                topText = parts[0]?.trim() || 'CUANDO PROGRAMAS';
                bottomText = parts[1]?.trim() || 'TODO FALLA';
            } else if (rawInput) {
                const keyword = rawInput.charAt(0).toUpperCase() + rawInput.slice(1);
                const memeStyles = [
                    { top: `CUANDO ${keyword.toUpperCase()}`, bottom: 'NADIE HACE NADA', template: 'ds' },
                    { top: 'YO: VOY A DESCANSAR 5 MINUTOS', bottom: `TAMBIÉN YO HACIENDO ${keyword.toUpperCase()}:`, template: 'drake' },
                    { top: `EL AMIGO QUE ES EXPERTO EN ${keyword.toUpperCase()}:`, bottom: 'CONFÍA, YO SÉ LO QUE HAGO', template: 'disastergirl' },
                    { top: 'NADIE ABSOLUTAMENTE NADIE:', bottom: `MI CEREBRO A LAS 3 AM PENSANDO EN ${keyword.toUpperCase()}`, template: 'ants' },
                    { top: `CUANDO TE HABLAN DE ${keyword.toUpperCase()}`, bottom: 'PROCEDO A IGNORAR', template: 'crying-jordan' }
                ];

                const chosenMeme = memeStyles[Math.floor(Math.random() * memeStyles.length)];
                topText = chosenMeme.top;
                bottomText = chosenMeme.bottom;
                templateId = chosenMeme.template;
            } else {
                topText = 'CUANDO EL CÓDIGO COMPILA';
                bottomText = 'A LA PRIMERA Y SIN ERRORES';
                templateId = 'success';
            }

            const formatText = (txt) => encodeURIComponent(
                txt.replace(/_/g, '__')
                    .replace(/-/g, '--')
                    .replace(/\s+/g, '_')
            );

            const memeUrl = `https://api.memegen.link/images/${templateId}/${formatText(topText)}/${formatText(bottomText)}.png`;
            return await message.reply({ content: memeUrl });
        }

        // ==========================================
        // 3. DBD: CONSULTAR PERK (!perk <nombre>)
        // ==========================================
        if (content === '!perk' || content.startsWith('!perk ')) {
            const query = rawContent.slice(5).trim().toLowerCase();
            if (!query) {
                return await message.reply('❌ Escribe el nombre de una perk. Ejemplo: `!perk sprint burst`');
            }

            const matchedKey = Object.keys(DBD_PERKS).find((k) => k.includes(query));
            if (!matchedKey) {
                return await message.reply(`❌ No encontré la perk **"${query}"** en la base actual.`);
            }

            const perk = DBD_PERKS[matchedKey];
            const embed = new EmbedBuilder()
                .setTitle(`${perk.name} (${perk.role})`)
                .setDescription(perk.summary)
                .addFields({ name: 'Personaje', value: perk.character, inline: true })
                .setColor(perk.role === 'Killer' ? 0xb91c1c : 0x2563eb);

            if (typeof perk.image === 'string' && perk.image.startsWith('https://')) {
                embed.setThumbnail(perk.image);
            }

            return await message.reply({ embeds: [embed] });
        }

        // ==========================================
        // 4. DBD: BUILD RÁPIDA (!build survivor|killer)
        // ==========================================
        if (content === '!build' || content.startsWith('!build ')) {
            const arg = rawContent.slice(6).trim().toLowerCase();
            const role = arg.startsWith('k') ? 'killer' : 'survivor';
            const pool = SAMPLE_BUILDS[role];
            const chosen = pool[Math.floor(Math.random() * pool.length)];

            const embed = new EmbedBuilder()
                .setTitle(`Build ${role === 'killer' ? 'Killer' : 'Survivor'}: ${chosen.name}`)
                .setDescription(chosen.notes)
                .addFields({
                    name: 'Perks incluidas',
                    value: chosen.perks.map((p) => `• ${p}`).join('\n')
                })
                .setColor(role === 'killer' ? 0x991b1b : 0x1d4ed8);

            return await message.reply({ embeds: [embed] });
        }
    } catch (err) {
        console.error('❌ Error al procesar mensaje:', err);
        await message.reply('❌ Ocurrió un error al ejecutar el comando.').catch(() => {});
    }
});

client.login(TOKEN);