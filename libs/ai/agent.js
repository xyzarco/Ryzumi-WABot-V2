import axios from 'axios';
import moment from 'moment-timezone';
import config from '../../config.js';
import { messageLogs } from '../console.js';
import { getHistory, addToHistory, clearHistory } from './memory.js';
import {
    getActiveModel,
    setActiveModel,
    getAvailableModels,
    getActiveVisionModel,
    setActiveVisionModel,
    getTextApiKey,
    getTextApiBaseUrl,
    getVisionApiKey,
    getVisionApiBaseUrl
} from './models.js';
import { STATIC_TOOL_HANDLERS, ALL_TOOLS } from './tools.js';
import { createSendHandlers, MAX_AUDIO_BYTES, MAX_VIDEO_BYTES, MAX_FILE_BYTES } from './senders.js';
import { buildMessages, buildSenderContext, BASE_SYSTEM_PROMPT } from './prompts.js';
import { getGroupMessageHistory } from '../groupMessageCache.js';
/**
 * Main agentic processing for Kino AI.
 * Extracted from the monolithic execute().
 * Behavior and responses are preserved 1:1.
 */
export async function processAIChat(sock, m, msgData, user, group) {
    const prompt = msgData.args.join(' ');

    if (!getTextApiKey() && !getVisionApiKey()) {
        return msgData.reply('ainya error jir, coba perbaiki dulu\n\ntunggu ownernya benerin yaa..');
    }

    // Buat contextual send handlers dengan akses dinamis ke buffer gambar aktif
    let currentImageBuffer = null;
    const imageContext = {
        get imageBuffer() {
            return currentImageBuffer;
        }
    };
    const sendHandlers = createSendHandlers(sock, m, msgData, imageContext);

    const TOOL_HANDLERS = {
        ...STATIC_TOOL_HANDLERS,
        ...sendHandlers,
        updateUserProfile: async (args) => {
            const { newBio } = args;
            if (!newBio) return 'Gagal: biodata baru kosong.';
            try {
                await user.update({ profile_bio: newBio });
                console.log(`[Kino AI] [Tool] updateUserProfile → "${newBio}"`);
                return `Sukses: Profil pengguna berhasil diperbarui di database menjadi: "${newBio}". Informasikan kepada pengguna dengan gaya bicara kamu (Kino) bahwa memorimu tentang mereka telah diperbarui sesuai biodata baru tersebut.`;
            } catch (err) {
                return `Gagal: ${err.message}`;
            }
        }
    };

    if (!prompt && !msgData.isMedia && !msgData.isQuotedMedia) {
        return msgData.reply(
            'Kakak manis~ Mau nanya apa ke Kino AI? (˶˃ ᵕ ˂˶)\n\n' +
            `Contoh penggunaan:\n*.${msgData.commandName} jelaskan apa itu fotosintesis*\n\n` +
            `Kino juga bisa:\n` +
            `• Cari video YouTube, lirik lagu, gambar Pinterest/Pixiv\n` +
            `• Download TikTok, Instagram, YouTube, Spotify, dll.\n` +
            `• Cari data mahasiswa PDDIKTI\n` +
            `• Browsing internet untuk info terkini`
        );
    }

    await msgData.simulateTyping();

    // Keep-alive typing: 'composing' hanya tampil ~25s di WA, reasoning model bisa mikir lebih lama.
    // Refresh indicator tiap 20s sampai stopTyping() dipanggil.
    let typingTimer = null;
    const startTypingKeepAlive = () => {
        if (msgData.platform === 'whatsapp' && !typingTimer) {
            typingTimer = setInterval(() => { msgData.simulateTyping(); }, 20000);
        }
    };
    const stopTypingKeepAlive = () => { if (typingTimer) { clearInterval(typingTimer); typingTimer = null; } };
    startTypingKeepAlive();
    const _origStopTyping = msgData.stopTyping.bind(msgData);
    msgData.stopTyping = async () => { stopTypingKeepAlive(); return _origStopTyping(); };

    try {
        const history = getHistory(msgData.remoteJid);

        // Group / server context
        let groupContext = '';
        if (msgData.isGroup) {
            if (msgData.platform === 'whatsapp') {
                const { getGroupMetadata } = await import('../groupCache.js');
                const metadata = getGroupMetadata(msgData.remoteJid);
                const memberCount = metadata?.participants?.length || 0;
                groupContext = `\n- Nama Grup saat ini: "${metadata?.subject || group?.name || 'Grup'}"\n- Jumlah Anggota Grup: ${memberCount} orang`;
            } else if (msgData.platform === 'discord') {
                const guild = msgData.rawMessage?.guild;
                const voiceChannelInfo = msgData.voiceChannel 
                    ? `\n- Voice Channel Pengirim saat ini: "${msgData.voiceChannel.name}" (ID: ${msgData.voiceChannel.id})` 
                    : '\n- Voice Channel Pengirim: Pengguna tidak sedang berada di Voice Channel';
                groupContext = `\n- Nama Server saat ini: "${guild?.name || 'Server'}"\n- Jumlah Anggota Server: ${guild?.memberCount || 0} orang${voiceChannelInfo}`;
            }

            // Tambahkan buffer history chat terakhir agar Kino paham konteks obrolan
            const groupHistory = getGroupMessageHistory(msgData.remoteJid);
            if (groupHistory) {
                groupContext += groupHistory;
            }
        }

        let bioContext = '';
        if (user.profile_bio) {
            bioContext = `\n- Memori/Biodata Pengirim (pengetahuan latar belakang pasif, JANGAN diungkit kecuali relevan): "${user.profile_bio}"`;
        }

        const senderIdLabel = msgData.platform === 'discord' ? 'Discord User ID' : 'Nomor WhatsApp';
        const senderContext = buildSenderContext({
            msgData,
            user,
            groupContext,
            bioContext,
            senderIdLabel
        });

        const now = new Date();
        const dateOptions = { timeZone: 'Asia/Jakarta', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' };
        const nowString = now.toLocaleString('id-ID', dateOptions) + ' WIB';

        // ─── File / Image processing (Vision + text files) ───
        let fileContext = '';
        let imageUrl = null;

        if (msgData.isMedia || msgData.isQuotedMedia) {
            const fileName = msgData.fileName || '';
            const mime = msgData.mime || '';
            const quotedMime = msgData.quotedMime || '';

            // Also detect image by messageType directly (mime can be empty in some cases)
            const directMessageType = msgData.messageType || '';
            const quotedMessageType = msgData.quotedType || '';
            const isImageByType = /imageMessage|stickerMessage/.test(directMessageType) || /imageMessage|stickerMessage/.test(quotedMessageType);
            const isImage = mime.startsWith('image/') || quotedMime.startsWith('image/') || isImageByType;
            const textExtensions = ['.txt', '.json', '.js', '.ts', '.py', '.html', '.css', '.xml', '.md', '.csv', '.sh', '.yml', '.yaml', '.ini', '.conf'];
            const isTextFile = !isImage && (
                textExtensions.some(ext => fileName.toLowerCase().endsWith(ext)) ||
                mime.startsWith('text/') || quotedMime.startsWith('text/') ||
                mime === 'application/json' || quotedMime === 'application/json' ||
                mime === 'application/javascript' || quotedMime === 'application/javascript'
            );

            console.log(`[Kino AI] [Vision Debug] messageType=${directMessageType}, mime="${mime}", quotedMime="${quotedMime}", isMedia=${msgData.isMedia}, isQuotedMedia=${msgData.isQuotedMedia}, isImage=${isImage}`);

            if (isTextFile) {
                try {
                    console.log(`[Kino AI] Mengunduh dan membaca berkas file: "${fileName}"`);
                    const fileBuffer = await msgData.downloadMedia();
                    if (fileBuffer) {
                        const fileContent = fileBuffer.toString('utf-8');
                        const truncatedContent = fileContent.length > 25000
                            ? fileContent.substring(0, 25000) + '\n...[Konten berkas dipotong karena terlalu panjang]...'
                            : fileContent;
                        fileContext = `\n\n[BERKAS FILE DIUNGGAH / DIKUTIP]\n- Nama File: "${fileName}"\n- Tipe Mime: ${mime || quotedMime || 'text/plain'}\n--- ISI BERKAS ---\n${truncatedContent}\n--- AKHIR BERKAS ---`;
                        await sock.sendMessage(msgData.remoteJid, { react: { text: '📄', key: m.key } });
                    }
                } catch (err) {
                    console.error('Gagal membaca berkas file:', err.message);
                }
            } else if (isImage) {
                try {
                    console.log(`[Kino AI] Mengunduh dan memproses gambar untuk Vision...`);
                    await sock.sendMessage(msgData.remoteJid, { react: { text: '👁️', key: m.key } });
                    const fileBuffer = await msgData.downloadMedia();
                    console.log(`[Kino AI] [Vision Debug] downloadMedia result: ${fileBuffer ? `Buffer(${fileBuffer.length} bytes)` : 'null/undefined'}`);
                    if (fileBuffer && fileBuffer.length > 0) {
                        currentImageBuffer = fileBuffer;
                        const base64Image = fileBuffer.toString('base64');
                        const imageMime = mime || quotedMime || 'image/jpeg';
                        imageUrl = `data:${imageMime};base64,${base64Image}`;
                        console.log(`[Kino AI] [Vision Debug] imageUrl set, mime=${imageMime}, base64 length=${base64Image.length}`);
                    } else {
                        throw new Error('Buffer gambar kosong (gagal mengunduh dari server).');
                    }
                } catch (err) {
                    console.error('Gagal mengunduh gambar untuk Vision:', err);
                    await sock.sendMessage(msgData.remoteJid, { react: { text: '❌', key: m.key } });
                    return msgData.reply(`Aduh bos, gagal mengambil/mengunduh gambarnya.. ╥﹏╥\n\n*Detail Error:* ${err.message || err}`);
                }
            }
        }

        // Quoted text context
        let quotedContext = '';
        if (msgData.isQuoted && msgData.quotedContent && !msgData.isQuotedMedia) {
            const quotedSenderRaw = msgData.quotedSenderJid || msgData.contextInfo?.participant || '';
            const quotedSenderNum = quotedSenderRaw.split('@')[0];
            const isQuotedFromBot = msgData.isQuotedBot;
            const quotedName = isQuotedFromBot ? 'Kino (bot)' : (quotedSenderNum ? `${quotedSenderNum}` : 'seseorang');

            const truncatedQuoted = msgData.quotedContent.length > 1000
                ? msgData.quotedContent.substring(0, 1000) + '...[terpotong]'
                : msgData.quotedContent;

            quotedContext = `\n\n[PESAN YANG DIKUTIP / DI-REPLY oleh user — dikirim oleh: ${quotedName}]\n"${truncatedQuoted}"`;
        }

        const senderNumber = msgData.senderJid.split('@')[0];
        const senderIdLabelTag = msgData.platform === 'discord' ? 'ID' : 'Nomor';
        const taggedPrompt = `[Pengirim: "${msgData.pushName || 'Tidak diketahui'}" (${senderIdLabelTag}: ${senderNumber})]\n${prompt || (imageUrl ? 'Tolong baca/jelaskan gambar berikut' : 'Tolong baca/jelaskan berkas berikut')}${quotedContext}${fileContext}`;

        let userContent;
        if (imageUrl) {
            if (!getVisionApiKey()) {
                await msgData.stopTyping();
                return msgData.reply('API Key untuk Vision belum dikonfigurasi! Hubungi owner atau atur di Dashboard admin.');
            }
            userContent = [
                { type: 'text', text: taggedPrompt },
                { type: 'image_url', image_url: { url: imageUrl } }
            ];
        } else {
            if (!getTextApiKey()) {
                await msgData.stopTyping();
                return msgData.reply('API Key untuk AI chat belum dikonfigurasi! Hubungi owner atau atur di Dashboard admin.');
            }
            userContent = taggedPrompt;
        }

        const messages = buildMessages({
            userContent,
            history,
            senderContext,
            nowString
        });

        // ─── Agentic Loop ───
        let choice = null;
        let responseMessage = null;
        let loops = 0;
        const MAX_LOOPS = 5;
        let runLoop = true;

        while (runLoop && loops < MAX_LOOPS) {
            const isVisionRequest = Boolean(imageUrl);
            const currentModel = isVisionRequest ? getActiveVisionModel() : getActiveModel();
            const currentBaseUrl = isVisionRequest ? getVisionApiBaseUrl() : getTextApiBaseUrl();
            const currentApiKey = isVisionRequest ? getVisionApiKey() : getTextApiKey();

            const payload = {
                model: currentModel,
                messages,
                tools: ALL_TOOLS,
                tool_choice: 'auto'
            };

            console.log(`[Kino AI] Memanggil ${isVisionRequest ? 'Vision' : 'Text'} API (${currentModel} @ ${currentBaseUrl})...`);

            let response;
            try {
                response = await axios.post(`${currentBaseUrl}/chat/completions`, payload, {
                    headers: {
                        'Authorization': `Bearer ${currentApiKey}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 45000
                });
            } catch (apiErr) {
                const errData = apiErr.response?.data?.error?.message || apiErr.response?.data?.message || '';
                // Fallback otomatis jika endpoint vision tertentu tidak mendukung tools
                if (isVisionRequest && payload.tools && /tool|function|unsupported|not supported/i.test(errData)) {
                    console.warn('[Kino AI] Model Vision tidak mendukung tool calling, mencoba kembali tanpa tools...', errData);
                    delete payload.tools;
                    delete payload.tool_choice;
                    response = await axios.post(`${currentBaseUrl}/chat/completions`, payload, {
                        headers: {
                            'Authorization': `Bearer ${currentApiKey}`,
                            'Content-Type': 'application/json'
                        },
                        timeout: 45000
                    });
                } else {
                    throw apiErr;
                }
            }

            choice = response.data?.choices?.[0];
            responseMessage = choice?.message;

            // ─── DSML parsing hack for some DeepSeek-style responses ───
            if (responseMessage?.content && responseMessage.content.includes('DSML')) {
                const dsmlText = responseMessage.content;

                const invokeMatch = dsmlText.match(/<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*invoke\s+([^>]+)>/i);
                if (invokeMatch) {
                    const attrStr = invokeMatch[1];
                    const nameMatch = attrStr.match(/name=["']([^"']+)["']/i);
                    const rawFunctionName = nameMatch ? nameMatch[1] : '';

                    const nameAliases = {
                        searchGoogle: 'searchWeb',
                        search: 'searchWeb',
                        searchDuckDuckGo: 'searchWeb',
                        ytSearch: 'searchYoutube',
                        youtube: 'downloadYTMP4',
                    };
                    const functionName = nameAliases[rawFunctionName] || rawFunctionName;

                    const params = {};
                    const paramRegex = /<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*parameter\s+([^>]+)>([\s\S]*?)<\/\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*parameter\s*>/gi;
                    let match;
                    while ((match = paramRegex.exec(dsmlText)) !== null) {
                        const pAttr = match[1];
                        const pContent = match[2];
                        const pNameMatch = pAttr.match(/name=["']([^"']+)["']/i);
                        if (pNameMatch) {
                            params[pNameMatch[1]] = pContent.trim();
                        }
                    }

                    if (functionName) {
                        responseMessage.tool_calls = [{
                            id: `call_${Math.random().toString(36).substring(2, 11)}`,
                            type: 'function',
                            function: { name: functionName, arguments: JSON.stringify(params) }
                        }];
                        responseMessage.content = null;
                    }
                }

                if (!responseMessage.tool_calls) {
                    const cleanContent = responseMessage.content
                        .replace(/<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*tool_calls[^>]*>[\s\S]*?<\/\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*tool_calls\s*>/gi, '')
                        .replace(/<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*invoke[^>]*>[\s\S]*?<\/\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*invoke\s*>/gi, '')
                        .replace(/<\s*\/?[^>]*DSML[^>]*>/gi, '')
                        .trim();

                    console.warn('[Kino AI] DSML terdeteksi tapi gagal di-parse. Raw XML di-strip dari response.');
                    responseMessage.content = cleanContent || null;

                    if (!responseMessage.content) {
                        messages.push({
                            role: 'system',
                            content: '[INTERNAL] Jawaban sebelumnya mengandung XML mentah yang tidak valid. Berikan ulang jawabanmu dalam teks biasa.'
                        });
                        loops++;
                        continue;
                    }
                }
            }

            // ─── Handle tool calls ───
            if (responseMessage?.tool_calls?.length > 0) {
                // DeepSeek Thinking Mode fix: reasoning_content wajib disertakan pada assistant message
                if (responseMessage.reasoning_content === undefined) {
                    responseMessage.reasoning_content = choice?.message?.reasoning_content || '';
                }
                messages.push(responseMessage);

                for (const toolCall of responseMessage.tool_calls) {
                    const toolName = toolCall.function.name;
                    let toolArgs = {};
                    try {
                        toolArgs = JSON.parse(toolCall.function.arguments);
                    } catch {
                        toolArgs = {};
                    }

                    const toolArgDetail = Object.values(toolArgs).join(' | ').slice(0, 80);

                    // Log tool call
                    const tcTime = moment().tz('Asia/Jakarta').format('YYYY-MM-DD HH:mm:ss');
                    messageLogs.push({
                        time: tcTime,
                        logType: 'tool_call',
                        platform: msgData.platform || 'whatsapp',
                        status: 'calling',
                        senderNumber: msgData.senderJid?.split('@')[0] || '?',
                        pushName: msgData.pushName || '',
                        toolName,
                        toolArgs: toolArgDetail,
                    });
                    if (messageLogs.length > 200) messageLogs.shift();

                    console.log(`[Kino AI] Tool call: ${toolName}(${JSON.stringify(toolArgs)})`);
                    await msgData.simulateTyping();

                    let toolResult = `Tool "${toolName}" tidak dikenal.`;
                    const handler = TOOL_HANDLERS[toolName];
                    const tcStart = Date.now();

                    const isImageEditingTool = toolName === 'editPhoto' || toolName === 'makeNstCatalog';
                    if (isImageEditingTool && imageContext.hasSentImageResult) {
                        console.log(`[Kino AI] [Agent] Menolak pemanggilan tool kedua (${toolName}) untuk mencegah pengiriman gambar ganda.`);
                        toolResult = 'Hasil gambar sudah dikirim ke user. Aturan ketat: Cukup kirim 1 hasil editan saja, jangan mengirim lagi.';
                    } else if (handler) {
                        toolResult = await handler(toolArgs);
                    }

                    const tcDuration = Date.now() - tcStart;

                    const tcDoneTime = moment().tz('Asia/Jakarta').format('YYYY-MM-DD HH:mm:ss');
                    const isToolError = !handler || (typeof toolResult === 'string' && toolResult.startsWith('Gagal'));
                    messageLogs.push({
                        time: tcDoneTime,
                        logType: 'tool_call',
                        platform: msgData.platform || 'whatsapp',
                        status: isToolError ? 'failed' : 'done',
                        senderNumber: msgData.senderJid?.split('@')[0] || '?',
                        pushName: msgData.pushName || '',
                        toolName,
                        toolArgs: toolArgDetail,
                        durationMs: tcDuration,
                    });
                    if (messageLogs.length > 200) messageLogs.shift();

                    messages.push({
                        tool_call_id: toolCall.id,
                        role: 'tool',
                        name: toolName,
                        content: String(toolResult)
                    });
                }
                loops++;
            } else {
                runLoop = false;
            }
        }

        // Final answer pass if last was tool result
        if (messages[messages.length - 1].role === 'tool') {
            const finalModel = getActiveModel();
            const finalBaseUrl = getTextApiBaseUrl();
            const finalApiKey = getTextApiKey();

            const finalPayload = {
                model: finalModel,
                messages,
                tools: ALL_TOOLS,
                tool_choice: 'none'
            };
            
            const finalResponse = await axios.post(`${finalBaseUrl}/chat/completions`, finalPayload, {
                headers: {
                    'Authorization': `Bearer ${finalApiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            });
            choice = finalResponse.data?.choices?.[0];
            responseMessage = choice?.message;
        }

        const answer = responseMessage?.content;
        if (!answer) {
            let errorDetail = 'Alasan tidak diketahui (kemungkinan respons API provider kosong).';
            
            if (!choice) {
                errorDetail = 'Struktur respons API tidak valid (tidak ada object choice).';
            } else if (choice.finish_reason === 'tool_calls') {
                errorDetail = 'AI malah memanggil tool kembali alih-alih memberikan jawaban akhir (Tool Loop).';
            } else if (choice.finish_reason === 'length') {
                errorDetail = 'Teks terpotong karena mencapai batas maksimal token (max_tokens).';
            } else if (choice.finish_reason === 'content_filter') {
                errorDetail = 'Jawaban diblokir oleh sistem keamanan/filter konten AI provider.';
            } else if (responseMessage && responseMessage.tool_calls && responseMessage.tool_calls.length > 0) {
                errorDetail = 'AI masih mencoba mengeksekusi tool (Tool Calls) tanpa memberikan pesan teks.';
            } else if (responseMessage && responseMessage.content === null) {
                errorDetail = 'Nilai teks balasan (content) secara spesifik dikembalikan sebagai null oleh server AI.';
            }
            
            throw new Error(`Gagal mendapatkan respon jawaban akhir dari AI server. Detail: ${errorDetail}`);
        }

        // Safety net: strip remaining DSML XML
        const cleanAnswer = answer
            .replace(/<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*tool_calls[^>]*>[\s\S]*?<\/\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*tool_calls\s*>/gi, '')
            .replace(/<\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*invoke[^>]*>[\s\S]*?<\/\s*[\s|｜]*\s*DSML\s*[\s|｜]*\s*invoke\s*>/gi, '')
            .replace(/<\s*\/?[^>]*DSML[^>]*>/gi, '')
            .trim();

        // Save to memory (simpan juga reasoning_content jika ada)
        const taggedForHistory = taggedPrompt || prompt;
        const reasoningContent = responseMessage?.reasoning_content || choice?.message?.reasoning_content || '';
        addToHistory(msgData.remoteJid,
            { role: 'user', content: taggedForHistory },
            { role: 'assistant', content: cleanAnswer || answer, reasoning_content: reasoningContent }
        );

        // Pisahkan teks menjadi beberapa chat bubble jika AI menggunakan tag [bubble] atau delimiter serupa
        const rawFinalText = cleanAnswer || answer;
        const bubbles = rawFinalText
            .split(/\s*\[bubble\]\s*|\s*\[break\]\s*|\n\s*---\s*\n/i)
            .map(b => b.trim())
            .filter(Boolean);

        const MAX_BUBBLES = 5;
        let bubbleList = (bubbles.length > 0 ? bubbles : [rawFinalText]).slice(0, MAX_BUBBLES);
        const isKinoCalled = msgData.isQuotedBot || /\bkino\b/i.test(msgData.messageContent || '');
        const isDiscord = msgData.platform === 'discord';

        // Reasoning disembunyikan dari user ( hanya dipakai internal di history/tool loop )
        // if (reasoningContent && reasoningContent.trim()) { ... }

        // Ekstrak mention WhatsApp dari teks (format @62812345 → JID)
        const extractWAMentions = (text) => {
            const mentions = [];
            const mentionRegex = /@(\d{9,15})/g;
            let match;
            while ((match = mentionRegex.exec(text)) !== null) {
                const jid = match[1] + '@s.whatsapp.net';
                if (!mentions.includes(jid)) {
                    mentions.push(jid);
                }
            }
            return mentions.length > 0 ? mentions : undefined;
        };

        // Sanitasi mention cross-platform agar format yang salah tidak bocor
        const sanitizeMentions = (text) => {
            if (isDiscord) {
                // Strip format mention WhatsApp (@62812345) yang bocor ke Discord → ganti jadi @user
                return text.replace(/@(\d{9,15})(?!\d|>)/g, '@user');
            }
            // Strip format mention Discord (<@123456>) yang bocor ke WhatsApp → ganti jadi @user
            return text.replace(/<@!?(\d+)>/g, '@user');
        };

        // Cooldown typing untuk Discord agar tidak kena rate limit (sendTyping max ~1x per 10 detik)
        let lastTypingTime = 0;
        const TYPING_COOLDOWN_MS = 8000;

        for (let i = 0; i < bubbleList.length; i++) {
            const currentBubble = sanitizeMentions(bubbleList[i]);

            // Kirim typing indicator dengan cooldown untuk Discord
            const now = Date.now();
            if (isDiscord) {
                if (now - lastTypingTime > TYPING_COOLDOWN_MS) {
                    await msgData.simulateTyping();
                    lastTypingTime = now;
                }
            } else {
                await msgData.simulateTyping();
            }

            if (i > 0) {
                // Jeda realistis untuk bubble berikutnya: jeda mikir + kecepatan ngetik per karakter
                const delayMs = Math.min(Math.max(currentBubble.length * 55 + 1200, 2000), 4500);
                await new Promise(resolve => setTimeout(resolve, delayMs));
            } else if (bubbleList.length > 1) {
                // Jeda natural singkat sebelum bubble pertama keluar
                await new Promise(resolve => setTimeout(resolve, 800));
            }

            // Kirim jawaban (platform aware)
            if (isDiscord) {
                if (i === 0) {
                    await msgData.reply(currentBubble);
                } else {
                    await sock.sendMessage(msgData.remoteJid, { text: currentBubble });
                }
            } else {
                if (i === 0 && isKinoCalled) {
                    await msgData.reply(currentBubble);
                } else {
                    await sock.sendMessage(msgData.remoteJid, { text: currentBubble, mentions: extractWAMentions(currentBubble) });
                }
            }
        }

        await msgData.stopTyping();

    } catch (error) {
        console.error('Kino AI Error:', error);
        await msgData.stopTyping();
        let errorMessage = error.message;
        if (error.response?.data?.error?.message) errorMessage = error.response.data.error.message;
        const targetType = (typeof imageUrl !== 'undefined' && imageUrl) ? 'Vision' : 'Text';
        await msgData.reply(`hadeh.. kino gagal menghubungi AI server (${targetType})..\n\n*Error:* ${errorMessage}`);
    }
}
