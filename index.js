process.maxHeaderSize = 32768;

const { Client, GatewayIntentBits } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus, getVoiceConnection } = require('@discordjs/voice');
const fs = require('fs');
const path = require('path');
const http = require('http');

// Mini servidor HTTP para mantener vivo el bot en Render (evita que se duerma tras 15 min)
http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.write("¡RaT-Bot está vivito y coleando 24/7 con Cobalt API!");
    res.end();
}).listen(process.env.PORT || 3000);

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates
    ]
});

const TOKEN = 'MTU2OTQzMTQ2Nzk4Mzg5NjY0Nw.GKDZis.ofpx3bI0AQb_b-Gn0LaxBjWr_9RPdocFOYg0Ho'; 

const musicQueues = new Map();

// Instancia oficial de Cobalt API
const COBALT_API_URL = 'https://api.cobalt.tools/api/json';

client.once('ready', async () => {
    console.log(`✅ ¡Bot encendido y conectado como ${client.user.tag}!`);
});

client.on('messageCreate', async message => {
    if (message.author.bot) return;

    const rawContent = message.content.trim();
    const content = rawContent.toLowerCase();

    // ==========================================
    // 1. COMANDO PING
    // ==========================================
    if (content === '!ping') {
        return message.reply('¡Pong! 🏓 El bot está en línea y conectado correctamente.');
    }

    // ==========================================
    // 2. COMANDO MEME
    // ==========================================
    if (content.startsWith('!meme')) {
        const rawInput = rawContent.slice(5).trim();
        let topText = "";
        let bottomText = "";
        let templateId = "drake";

        if (rawInput.includes('|')) {
            const parts = rawInput.split('|');
            topText = parts[0]?.trim() || "CUANDO PROGRAMAS";
            bottomText = parts[1]?.trim() || "TODO FALLA";
        } else if (rawInput) {
            const keyword = rawInput.charAt(0).toUpperCase() + rawInput.slice(1);
            
            const memeStyles = [
                { top: `CUANDO ${keyword.toUpperCase()}`, bottom: "NADIE HACE NADA", template: "ds" },
                { top: `YO: VOY A DESCANSAR 5 MINUTOS`, bottom: `TAMBIÉN YO HACIENDO ${keyword.toUpperCase()}:`, template: "drake" },
                { top: `EL AMIGO QUE ES EXPERTO EN ${keyword.toUpperCase()}:`, bottom: "CONFÍA, YO SÉ LO QUE HAGO", template: "disastergirl" },
                { top: `NADIE ABSOLUTAMENTE NADIE:`, bottom: `MI CEREBRO A LAS 3 AM PENSANDO EN ${keyword.toUpperCase()}`, template: "ants" },
                { top: `CUANDO TE HABLAN DE ${keyword.toUpperCase()}`, bottom: "PROCEDO A IGNORAR", template: "crying-jordan" }
            ];

            const chosenMeme = memeStyles[Math.floor(Math.random() * memeStyles.length)];
            topText = chosenMeme.top;
            bottomText = chosenMeme.bottom;
            templateId = chosenMeme.template;
        } else {
            topText = "CUANDO EL CÓDIGO COMPILA";
            bottomText = "A LA PRIMERA Y SIN ERRORES";
            templateId = "success";
        }

        const formatText = (txt) => {
            return encodeURIComponent(
                txt.replace(/_/g, '__')
                   .replace(/-/g, '--')
                   .replace(/\s+/g, '_')
            );
        };

        const memeUrl = `https://api.memegen.link/images/${templateId}/${formatText(topText)}/${formatText(bottomText)}.png`;
        return message.reply({ content: memeUrl });
    }

    // ==========================================
    // 3. COMANDOS DE MÚSICA CON COBALT API OFICIAL
    // ==========================================
    
    if (content.startsWith('!play') || content.startsWith('!p ') || content.startsWith('!add') || content.startsWith('!q ')) {
        const isAdd = content.startsWith('!add') || content.startsWith('!q ');
        const sliceCount = isAdd ? 4 : (content.startsWith('!play') ? 5 : 3);
        const query = rawContent.slice(sliceCount).trim();
        const voiceChannel = message.member?.voice?.channel;

        if (!voiceChannel) {
            return message.reply('❌ ¡Debes estar en un canal de voz!');
        }
        if (!query) {
            return message.reply('❌ ¡Debes escribir el enlace o término de búsqueda de la canción!');
        }

        try {
            let serverQueue = musicQueues.get(message.guild.id);
            
            let targetUrl = query;
            if (query.startsWith('http://') || query.startsWith('https://')) {
                try {
                    const parsed = new URL(query);
                    if (parsed.hostname.includes('youtube.com') && parsed.searchParams.has('v')) {
                        targetUrl = `https://www.youtube.com/watch?v=${parsed.searchParams.get('v')}`;
                    } else if (parsed.hostname.includes('youtu.be')) {
                        const videoId = parsed.pathname.slice(1).split('?')[0];
                        if (videoId) {
                            targetUrl = `https://www.youtube.com/watch?v=${videoId}`;
                        }
                    }
                } catch (e) {}
            } else {
                targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
            }

            message.channel.send(`🔍 Procesando enlace con Cobalt...`).catch(() => {});

            const response = await fetch(COBALT_API_URL, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'User-Agent:': 'Mozilla/5.0'
                },
                body: JSON.stringify({
                    url: targetUrl,
                    downloadMode: 'audio',
                    audioFormat: 'mp3',
                    isAudioOnly: true
                })
            });

            if (!response.ok) {
                throw new Error(`HTTP Error status: ${response.status}`);
            }

            const textResponse = await response.text();
            let data;
            try {
                data = JSON.parse(textResponse);
            } catch (err) {
                console.error('Respuesta no válida de Cobalt:', textResponse);
                return message.reply('❌ Error: La API de Cobalt devolvió una respuesta no válida.');
            }

            if (!data || (data.status !== 'stream' && data.status !== 'redirect' && data.status !== 'picker')) {
                console.error('Error de Cobalt API:', data);
                return message.reply('❌ ¡No se pudo procesar el contenido con Cobalt API!');
            }

            let audioStreamUrl = data.url;
            let songTitle = data.filename || query;

            if (data.status === 'picker' && data.picker && data.picker.length > 0) {
                audioStreamUrl = data.picker[0].url;
            }

            if (!audioStreamUrl) {
                return message.reply('❌ No se pudo extraer el enlace de audio directo.');
            }

            const song = {
                title: songTitle,
                url: audioStreamUrl
            };

            if (isAdd) {
                if (!serverQueue || !serverQueue.playing) {
                    return message.reply('❌ No hay nada reproduciéndose. Usa `!play` primero.');
                }
                serverQueue.songs.push(song);
                return message.reply(`➕ Añadido a la cola: **${song.title}**`);
            }

            if (serverQueue && serverQueue.playing) {
                serverQueue.songs.push(song);
                return message.reply(`➕ Añadido a la cola: **${song.title}**`);
            }

            serverQueue = {
                textChannel: message.channel,
                voiceChannel: voiceChannel,
                connection: null,
                player: createAudioPlayer(),
                songs: [song],
                playing: true
            };

            musicQueues.set(message.guild.id, serverQueue);

            const playSong = async (currentSong) => {
                if (!currentSong) {
                    serverQueue.playing = false;
                    return;
                }

                try {
                    serverQueue.textChannel.send(`🎶 Reproduciendo ahora: **${currentSong.title}**`).catch(() => {});

                    const resource = createAudioResource(currentSong.url, {
                        inlineVolume: true
                    });

                    resource.volume.setVolume(1.0);

                    serverQueue.player.play(resource);
                    serverQueue.connection.subscribe(serverQueue.player);

                    serverQueue.player.once(AudioPlayerStatus.Idle, () => {
                        serverQueue.songs.shift();
                        playSong(serverQueue.songs[0]);
                    });
                } catch (err) {
                    console.error('ERROR AL REPRODUCIR STREAM:', err);
                    serverQueue.textChannel.send(`⚠️ Error al reproducir la pista: ${err.message}`).catch(() => {});
                    serverQueue.songs.shift();
                    playSong(serverQueue.songs[0]);
                }
            };

            const connection = joinVoiceChannel({
                channelId: voiceChannel.id,
                guildId: message.guild.id,
                adapterCreator: message.guild.voiceAdapterCreator,
            });

            serverQueue.connection = connection;
            playSong(serverQueue.songs[0]);

        } catch (e) {
            console.error('ERROR EN MÚSICA:', e);
            return message.reply(`❌ Ocurrió un error al procesar la música: ${e.message}`);
        }
    }

    if (content === '!stop' || content === '!leave') {
        try {
            const serverQueue = musicQueues.get(message.guild.id);
            if (serverQueue) {
                serverQueue.songs = [];
                serverQueue.player.stop();
                musicQueues.delete(message.guild.id);
            }

            const connection = getVoiceConnection(message.guild.id);
            if (connection) {
                connection.destroy();
            }

            return message.reply('⏹️ Reproducción detenida y canal abandonado con éxito.');
        } catch (e) {
            console.error('ERROR EN STOP/LEAVE:', e);
            return message.reply('❌ Ocurrió un error al intentar salir del canal.');
        }
    }

    if (content === '!skip' || content === '!s') {
        const serverQueue = musicQueues.get(message.guild.id);
        if (!serverQueue || !serverQueue.playing) {
            return message.reply('❌ No hay nada reproduciéndose para saltar.');
        }
        serverQueue.player.stop();
        return message.reply('⏭️ Canción saltada.');
    }
});

client.login(TOKEN);