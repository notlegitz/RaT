process.maxHeaderSize = 32768;

const { Client, GatewayIntentBits } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus, getVoiceConnection } = require('@discordjs/voice');
const { execSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const fs = require('fs');
const path = require('path');
const http = require('http');

// Mini servidor HTTP para mantener vivo el bot en Render (evita que se duerma tras 15 min)
http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.write("¡RaT-Bot está vivito y coleando 24/7!");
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

// Carpeta temporal de audio
const audioDir = path.join(__dirname, 'temp_audio');
if (!fs.existsSync(audioDir)) {
    fs.mkdirSync(audioDir);
}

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
    // 3. COMANDOS DE MÚSICA CON YOUTUBE-DL NATIVO Y LIMPIEZA DE URLS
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
            return message.reply('❌ ¡Debes escribir el enlace o nombre de la canción!');
        }

        try {
            let serverQueue = musicQueues.get(message.guild.id);
            
            let targetQuery = query;
            let isUrl = false;

            try {
                const parsedUrl = new URL(query);
                if (parsedUrl.hostname.includes('youtube.com') || parsedUrl.hostname.includes('youtu.be')) {
                    isUrl = true;
                    const videoId = parsedUrl.searchParams.get('v') || query.split('youtu.be/')[1]?.split('?')[0];
                    if (videoId) {
                        // Limpiamos la URL eliminando listas de reproducción (list=...) y parámetros de radio
                        targetQuery = `https://www.youtube.com/watch?v=${videoId}`;
                    }
                }
            } catch (e) {
                isUrl = false;
            }

            const searchArg = isUrl ? targetQuery : `ytsearch1:${query}`;

            // Obtener metadatos mediante comando del sistema yt-dlp con user-agent simulado
            const jsonCommand = `yt-dlp "${searchArg}" --dump-json --no-check-certificates --no-warnings --prefer-free-formats --user-agent "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" --ffmpeg-location "${ffmpegPath}"`;
            
            let infoOutput;
            try {
                const stdout = execSync(jsonCommand, { maxBuffer: 1024 * 1024 * 10 });
                const firstLine = stdout.toString().trim().split('\n')[0];
                infoOutput = JSON.parse(firstLine);
            } catch (err) {
                console.error('Error en yt-dlp metadata:', err);
                return message.reply('❌ ¡No se pudo obtener información del video con yt-dlp!');
            }

            const videoData = infoOutput.entries ? infoOutput.entries[0] : infoOutput;
            if (!videoData) {
                return message.reply('❌ ¡No se encontró ningún resultado para esa búsqueda!');
            }

            const song = {
                title: videoData.title,
                url: videoData.webpage_url || targetQuery,
                filePath: path.join(audioDir, `${Date.now()}_audio.mp3`)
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
                    serverQueue.textChannel.send(`📥 Descargando **${currentSong.title}**...`).catch(() => {});

                    // Descarga de audio mediante comando del sistema yt-dlp con user-agent simulado
                    const downloadCommand = `yt-dlp "${currentSong.url}" --extract-audio --audio-format mp3 -o "${currentSong.filePath}" --no-check-certificates --no-warnings --user-agent "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" --ffmpeg-location "${ffmpegPath}"`;
                    execSync(downloadCommand);

                    if (!fs.existsSync(currentSong.filePath)) {
                        throw new Error("El archivo de audio no se generó correctamente.");
                    }

                    const resource = createAudioResource(currentSong.filePath, {
                        inlineVolume: true
                    });

                    resource.volume.setVolume(1.0);

                    serverQueue.player.play(resource);
                    serverQueue.connection.subscribe(serverQueue.player);

                    serverQueue.textChannel.send(`🎶 Reproduciendo ahora: **${currentSong.title}**`).catch(() => {});

                    serverQueue.player.once(AudioPlayerStatus.Idle, () => {
                        if (fs.existsSync(currentSong.filePath)) {
                            fs.unlinkSync(currentSong.filePath);
                        }
                        serverQueue.songs.shift();
                        playSong(serverQueue.songs[0]);
                    });
                } catch (err) {
                    console.error('ERROR AL PROCESAR AUDIO:', err);
                    serverQueue.textChannel.send(`⚠️ Error al procesar **${currentSong.title}**: ${err.message}`).catch(() => {});
                    if (fs.existsSync(currentSong.filePath)) {
                        fs.unlinkSync(currentSong.filePath);
                    }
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
            return message.reply(`❌ Ocurrió un error al procesar el audio: ${e.message}`);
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