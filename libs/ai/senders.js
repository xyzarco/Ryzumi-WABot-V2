import axios from 'axios';
import config from '../../config.js';
import { downloadWithAria2, checkFileSize, formatBytes, convertToMp3, downloadYouTubeAudioWithYtDlp, downloadYouTubeVideoWithYtDlp } from '../../libs/download-utils.js';
import { processImageEditing } from './imageEditor.js';
import { generateNstMockup } from '../nstGenerator.js';
import { getNstSettings } from '../nstSettings.js';

// Batas ukuran file yang aman untuk dikirim lewat bot
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/**
 * Factory — membuat send handlers yang punya akses ke WA socket.
 * Masih WA-centric untuk sekarang. msgData.react/reply digunakan di banyak tempat.
 */
export function createSendHandlers(sock, m, msgData, context = {}) {
    const imageBuffer = context?.imageBuffer || null;
    let hasSentImageResult = Boolean(context?.hasSentImageResult);
    function withTimeout(promise, ms, label = 'Operasi') {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(
                () => reject(new Error(`${label} timeout setelah ${ms / 1000} detik. Server sumber mungkin lambat.`)),
                ms
            );
        });
        return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
    }

    async function sendViaUrl(msgPayload, fallbackUrl, fallbackPayloadFn, maxBytes) {
        try {
            await withTimeout(
                sock.sendMessage(msgData.remoteJid, msgPayload, { quoted: m }),
                90000,
                'Upload file (URL passthrough)'
            );
            return true;
        } catch (urlErr) {
            console.warn('[Kino AI] URL passthrough gagal/timeout, mencoba buffer...', urlErr.message);
            try {
                const size = await checkFileSize(fallbackUrl);
                if (size > maxBytes) {
                    throw new Error(`File terlalu besar (${formatBytes(size)}) untuk didownload lewat server ini.`);
                }
                const resp = await axios.get(fallbackUrl, {
                    responseType: 'arraybuffer',
                    timeout: 120000,
                    maxContentLength: maxBytes,
                    maxBodyLength: maxBytes,
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                });
                const payload = fallbackPayloadFn(Buffer.from(resp.data));
                await withTimeout(
                    sock.sendMessage(msgData.remoteJid, payload, { quoted: m }),
                    60000,
                    'Upload file ke WhatsApp'
                );
                return true;
            } catch (bufErr) {
                throw bufErr;
            }
        }
    }

    return {
        async sendYTMP3(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendYTMP3 → "${url}"`);
            let mp3Buffer = null;
            let finalTitle = 'audio';
            let finalAuthor = 'Unknown';
            let finalDuration = 0;
            let downloadUrl = null;

            await msgData.react('📥');

            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/ytmp3?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                
                if (!data || !data.url) {
                    throw new Error('Gagal mendapatkan link download dari Ryzumi API.');
                }
                
                downloadUrl = data.url;
                finalTitle = data.title || 'audio';
                finalAuthor = data.author || 'Unknown';
                finalDuration = data.lengthSeconds || 0;
                
                const isBlockedDomain = downloadUrl.includes('googlevideo.com') || downloadUrl.includes('youtube.com');
                let buffer = null;

                if (!isBlockedDomain) {
                    try {
                        const size = await checkFileSize(downloadUrl);
                        if (size > MAX_AUDIO_BYTES) {
                            return `File terlalu besar (${formatBytes(size)}) untuk dikirim lewat bot. Link download: ${downloadUrl}`;
                        }
                        const resp = await axios.get(downloadUrl, {
                            responseType: 'arraybuffer',
                            timeout: 120000,
                            maxContentLength: MAX_AUDIO_BYTES,
                            maxBodyLength: MAX_AUDIO_BYTES,
                            headers: { 'User-Agent': 'Mozilla/5.0' }
                        });
                        buffer = Buffer.from(resp.data);
                    } catch (axiosErr) {
                        console.warn('[Kino AI] Axios gagal mendownload YTMP3, mencoba aria2c...', axiosErr.message);
                    }
                }

                if (!buffer) {
                    buffer = await downloadWithAria2(downloadUrl, MAX_AUDIO_BYTES);
                }

                console.log(`[Kino AI] [ffmpeg] Mengonversi audio ke MP3 murni...`);
                mp3Buffer = await convertToMp3(buffer);
                
            } catch (err) {
                console.warn(`[Kino AI] [Send] Ryzumi API gagal (${err.message}), mencoba fallback yt-dlp...`);
                try {
                    const ytData = await downloadYouTubeAudioWithYtDlp(url);
                    mp3Buffer = ytData.buffer;
                    finalTitle = ytData.title;
                    finalAuthor = ytData.author;
                    finalDuration = ytData.duration;
                } catch (fallbackErr) {
                    await msgData.react('❌');
                    if (downloadUrl) {
                        return `Gagal mengirim file audio YouTube secara langsung karena koneksi/timeout/konversi di server: ${err.message}. Link download manual: ${downloadUrl}`;
                    }
                    return `Gagal download YouTube MP3 via API dan Fallback yt-dlp: ${fallbackErr.message}`;
                }
            }

            try {
                const safeTitle = finalTitle.replace(/[\\/:\*?"<>|]/g, '').slice(0, 50);
                const payload = { audio: mp3Buffer, mimetype: 'audio/mpeg', fileName: `${safeTitle}.mp3` };

                await withTimeout(
                    sock.sendMessage(msgData.remoteJid, payload, { quoted: m }),
                    60000,
                    'Upload file ke WhatsApp (MP3 conversion)'
                );

                await msgData.react('✅');
                return JSON.stringify({ sent: true, title: finalTitle, author: finalAuthor, duration: finalDuration });
            } catch (sendErr) {
                await msgData.react('❌');
                return `Gagal mengirim audio ke WhatsApp: ${sendErr.message}`;
            }
        },

        async sendYTMP4(args) {
            const { url, quality = '480' } = args;
            console.log(`[Kino AI] [Send] sendYTMP4 → "${url}" (${quality}p)`);
            let finalTitle = 'video';
            let finalAuthor = 'Unknown';
            let finalQuality = quality;
            let mp4Buffer = null;
            let streamUrl = null;
            let downloadUrl = null;

            await msgData.react('📥');

            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/ytmp4?url=${encodeURIComponent(url)}&quality=${quality}`,
                    { timeout: 30000 }
                );
                
                if (!data || !data.url || !data.url.startsWith('http')) {
                    throw new Error('Gagal mendapatkan link download video YouTube dari API Ryzumi.');
                }
                
                downloadUrl = data.url;
                finalTitle = data.title || 'video';
                finalAuthor = data.author || 'Unknown';
                finalQuality = data.quality || quality;

                const isBlockedDomain = downloadUrl.includes('googlevideo.com') || downloadUrl.includes('youtube.com');
                
                if (isBlockedDomain) {
                    try {
                        const size = await checkFileSize(downloadUrl);
                        if (size > MAX_VIDEO_BYTES) {
                            return `File terlalu besar (${formatBytes(size)}) untuk dikirim lewat bot. Link: ${downloadUrl}`;
                        }
                        const resp = await axios.get(downloadUrl, {
                            responseType: 'arraybuffer',
                            timeout: 120000,
                            maxContentLength: MAX_VIDEO_BYTES,
                            maxBodyLength: MAX_VIDEO_BYTES,
                            headers: { 'User-Agent': 'Mozilla/5.0' }
                        });
                        mp4Buffer = Buffer.from(resp.data);
                    } catch (axiosErr) {
                        console.warn('[Kino AI] Axios gagal untuk YTMP4, mencoba aria2c...', axiosErr.message);
                    }

                    if (!mp4Buffer) {
                        mp4Buffer = await downloadWithAria2(downloadUrl, MAX_VIDEO_BYTES);
                    }
                } else {
                    streamUrl = downloadUrl;
                }
            } catch (err) {
                console.warn(`[Kino AI] [Send] Ryzumi API gagal (${err.message}), mencoba fallback yt-dlp...`);
                try {
                    const ytData = await downloadYouTubeVideoWithYtDlp(url, quality);
                    mp4Buffer = ytData.buffer;
                    finalTitle = ytData.title;
                    finalAuthor = ytData.author;
                    finalQuality = quality;
                } catch (fallbackErr) {
                    await msgData.react('❌');
                    if (downloadUrl) {
                        return `Gagal mengirim file video YouTube secara langsung karena koneksi/timeout di server: ${err.message}. Link download manual: ${downloadUrl}`;
                    }
                    return `Gagal download YouTube MP4 via API dan Fallback yt-dlp: ${fallbackErr.message}`;
                }
            }

            try {
                const safeTitle = finalTitle.replace(/[\\/:\*?"<>|]/g, '').slice(0, 50);
                const caption = finalTitle;
                
                let sendSuccess = false;
                
                // If we have a direct stream URL (not blocked), try sending passthrough first
                if (streamUrl && !mp4Buffer) {
                    try {
                        await sock.sendMessage(msgData.remoteJid, {
                            video: { url: streamUrl },
                            mimetype: 'video/mp4',
                            caption
                        }, { quoted: m });
                        sendSuccess = true;
                    } catch (urlErr) {
                        console.warn('[Kino AI] Passthrough gagal untuk YTMP4...', urlErr.message);
                    }
                    
                    // If passthrough failed, download to buffer
                    if (!sendSuccess) {
                        mp4Buffer = await downloadWithAria2(streamUrl, MAX_VIDEO_BYTES);
                    }
                }
                
                if (!sendSuccess && mp4Buffer) {
                    const payload = { video: mp4Buffer, mimetype: 'video/mp4', fileName: `${safeTitle}.mp4`, caption };
                    await sock.sendMessage(msgData.remoteJid, payload, { quoted: m });
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true, title: finalTitle, author: finalAuthor, quality: finalQuality });
            } catch (sendErr) {
                await msgData.react('❌');
                return `Gagal mengirim video ke WhatsApp: ${sendErr.message}`;
            }
        },

        async sendSpotify(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendSpotify → "${url}"`);
            let downloadUrl = null;
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/spotify?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.success || !data?.link) return `Gagal download Spotify: ${data?.message || 'Link tidak tersedia'}`;
                downloadUrl = data.link;

                const size = await checkFileSize(downloadUrl);
                if (size > MAX_AUDIO_BYTES) {
                    return `File terlalu besar (${formatBytes(size)}) untuk dikirim lewat bot. Link: ${downloadUrl}`;
                }

                const title = data.metadata?.title || 'Spotify Audio';
                const artists = data.metadata?.artists || 'Unknown Artist';
                const safeTitle = `${artists} - ${title}`.replace(/[\\/:\*?"<>|]/g, '').slice(0, 60);
                await msgData.react('📥');

                const cover = data.metadata?.cover || data.coverUrl;
                if (cover) {
                    await sock.sendMessage(msgData.remoteJid, {
                        image: { url: cover },
                        caption: `🎵 *${title}*\n👤 ${artists}\n💿 ${data.metadata?.album || '-'}`
                    }, { quoted: m });
                }

                await sendViaUrl(
                    { document: { url: downloadUrl }, mimetype: 'audio/mpeg', fileName: `${safeTitle}.mp3` },
                    downloadUrl,
                    buf => ({ document: buf, mimetype: 'audio/mpeg', fileName: `${safeTitle}.mp3` }),
                    MAX_AUDIO_BYTES
                );

                await msgData.react('✅');
                return JSON.stringify({ sent: true, title, artists });
            } catch (err) {
                await msgData.react('❌');
                const errMsg = err.message || String(err);
                if (downloadUrl) {
                    return `Gagal mengirim lagu Spotify secara langsung karena koneksi/timeout di server: ${errMsg}. Link download manual: ${downloadUrl}`;
                }
                return `Gagal memproses Spotify: ${errMsg}.`;
            }
        },

        async sendTikTok(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendTikTok → "${url}"`);
            const endpoint = url.includes('douyin') ? 'douyin' : 'tiktok';
            let downloadUrl = null;
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/${endpoint}?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                await msgData.react('📥');

                if (endpoint === 'tiktok') {
                    const videoData = data?.data?.data;
                    if (!videoData) return 'Gagal mendapatkan data TikTok.';

                    if (videoData.images?.length > 0) {
                        for (let i = 0; i < Math.min(videoData.images.length, 10); i++) {
                            const imgUrl = videoData.images[i];
                            try {
                                await sock.sendMessage(msgData.remoteJid, {
                                    image: { url: imgUrl },
                                    caption: i === 0 ? (videoData.title || videoData.desc || '') : ''
                                }, { quoted: i === 0 ? m : undefined });
                            } catch (e) { /* continue */ }
                        }
                        await msgData.react('✅');
                        return JSON.stringify({ sent: true, type: 'slideshow', count: videoData.images.length });
                    }

                    downloadUrl = videoData.nwm_video_url || videoData.wm_video_url;
                    if (!downloadUrl) return 'Gagal mendapatkan URL video TikTok.';

                    await sendViaUrl(
                        { video: { url: downloadUrl }, mimetype: 'video/mp4', caption: `📱 ${videoData.title || videoData.desc || ''}` },
                        downloadUrl,
                        buf => ({ video: buf, mimetype: 'video/mp4' }),
                        MAX_VIDEO_BYTES
                    );
                } else {
                    const vd = data.data?.video_data;
                    downloadUrl = vd?.nwm_video_url;
                    if (!downloadUrl) return 'Gagal mendapatkan URL video Douyin.';

                    await sendViaUrl(
                        { video: { url: downloadUrl }, mimetype: 'video/mp4', caption: `📱 ${data.data?.desc || 'Douyin Video'}` },
                        downloadUrl,
                        buf => ({ video: buf, mimetype: 'video/mp4' }),
                        MAX_VIDEO_BYTES
                    );
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true });
            } catch (err) {
                await msgData.react('❌');
                const errMsg = err.message || String(err);
                if (downloadUrl) {
                    return `Gagal mengirim video TikTok/Douyin secara langsung karena koneksi/timeout di server: ${errMsg}. Link download manual: ${downloadUrl}`;
                }
                return `Gagal memproses TikTok/Douyin: ${errMsg}.`;
            }
        },

        async sendInstagram(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendInstagram → "${url}"`);
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/instagram?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.success || !data?.result) return 'Gagal mendapatkan media Instagram.';
                await msgData.react('📥');

                const media = data.result.media;
                const allMedia = [...(media.videos || []), ...(media.images || [])].slice(0, 10);
                const title = data.result.title || 'Instagram Media';
                const sentMediaUrls = [];
                let failedCount = 0;
                let lastError = '';

                for (let i = 0; i < allMedia.length; i++) {
                    const item = allMedia[i];
                    const caption = i === 0 ? `📸 ${title}` : '';
                    try {
                        if (item.type === 'video') {
                            const size = await checkFileSize(item.url);
                            if (size > MAX_VIDEO_BYTES) {
                                await msgData.reply(`Video terlalu besar (${formatBytes(size)}). Link: ${item.url}`);
                                continue;
                            }
                            await sendViaUrl(
                                { video: { url: item.url }, mimetype: 'video/mp4', caption },
                                item.url, buf => ({ video: buf, mimetype: 'video/mp4', caption }),
                                MAX_VIDEO_BYTES
                            );
                        } else {
                            await sock.sendMessage(msgData.remoteJid, { image: { url: item.url }, caption }, { quoted: i === 0 ? m : undefined });
                        }
                        sentMediaUrls.push(item.url);
                    } catch (e) {
                        console.error('Instagram send error:', e.message);
                        failedCount++;
                        lastError = e.message;
                    }
                }

                if (sentMediaUrls.length === 0 && allMedia.length > 0) {
                    throw new Error(`Semua item media gagal dikirim secara langsung. Error terakhir: ${lastError}`);
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true, count: sentMediaUrls.length, failedCount, title });
            } catch (err) {
                await msgData.react('❌');
                return `Gagal memproses/mengirim Instagram: ${err.message}.`;
            }
        },

        async sendTwitter(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendTwitter → "${url}"`);
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/twitter?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.status || !data?.media?.length) return 'Gagal mendapatkan media Twitter/X.';
                await msgData.react('📥');

                const captionInfo = `🐦 *${data.user?.name || 'Twitter/X'}* (@${data.user?.username || ''})`;
                let sentCount = 0;
                let lastError = '';

                for (let i = 0; i < Math.min(data.media.length, 5); i++) {
                    const mediaItem = data.media[i];
                    const mediaUrl = typeof mediaItem === 'object' ? mediaItem.url : mediaItem;
                    const caption = i === 0 ? captionInfo : '';
                    try {
                        if (data.type === 'image') {
                            await sock.sendMessage(msgData.remoteJid, { image: { url: mediaUrl }, caption }, { quoted: i === 0 ? m : undefined });
                        } else {
                            await sendViaUrl(
                                { video: { url: mediaUrl }, mimetype: 'video/mp4', caption },
                                mediaUrl, buf => ({ video: buf, mimetype: 'video/mp4', caption }),
                                MAX_VIDEO_BYTES
                            );
                        }
                        sentCount++;
                    } catch (e) {
                        console.error('Twitter send error:', e.message);
                        lastError = e.message;
                    }
                }

                if (sentCount === 0) {
                    throw new Error(`Gagal mengirim media Twitter secara langsung: ${lastError}`);
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true, count: sentCount });
            } catch (err) {
                await msgData.react('❌');
                return `Gagal memproses/mengirim Twitter/X: ${err.message}.`;
            }
        },

        async sendFacebook(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendFacebook → "${url}"`);
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/facebook?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.success || !data?.result) return 'Gagal mendapatkan media Facebook.';
                await msgData.react('📥');

                const media = data.result.media;
                const videos = (media.videos || []).filter(v => v.quality === 'hd')
                    .concat((media.videos || []).filter(v => v.quality === 'sd'));
                const allMedia = [...videos, ...(media.images || [])].slice(0, 5);
                let sentCount = 0;
                let lastError = '';

                for (let i = 0; i < allMedia.length; i++) {
                    const item = allMedia[i];
                    const caption = i === 0 ? (data.result.caption || data.result.title || 'Facebook Media') : '';
                    try {
                        if (item.type === 'video') {
                            const size = await checkFileSize(item.url);
                            if (size > MAX_VIDEO_BYTES) { await msgData.reply(`Video terlalu besar (${formatBytes(size)}). Link: ${item.url}`); continue; }
                            await sendViaUrl(
                                { video: { url: item.url }, mimetype: 'video/mp4', caption },
                                item.url, buf => ({ video: buf, mimetype: 'video/mp4', caption }),
                                MAX_VIDEO_BYTES
                            );
                        } else {
                            await sock.sendMessage(msgData.remoteJid, { image: { url: item.url }, caption }, { quoted: i === 0 ? m : undefined });
                        }
                        sentCount++;
                    } catch (e) {
                        console.error('Facebook send error:', e.message);
                        lastError = e.message;
                    }
                }

                if (sentCount === 0) {
                    throw new Error(`Gagal mengirim media Facebook secara langsung: ${lastError}`);
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true, count: sentCount });
            } catch (err) {
                await msgData.react('❌');
                return `Gagal memproses/mengirim Facebook: ${err.message}.`;
            }
        },

        async sendMediafire(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendMediafire → "${url}"`);
            let downloadUrl = null;
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/mediafire?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.status || !data?.data?.downloadUrl) return `Gagal download Mediafire: ${data?.message || 'Link tidak tersedia'}`;

                const file = data.data;
                downloadUrl = file.downloadUrl;
                const size = await checkFileSize(downloadUrl);
                if (size > MAX_FILE_BYTES) {
                    return `File terlalu besar (${formatBytes(size)}) untuk dikirim lewat bot. Link langsung: ${downloadUrl}`;
                }

                await msgData.react('📥');
                const { lookup } = await import('mime-types');
                const mimetype = lookup(file.filename) || 'application/octet-stream';

                await sendViaUrl(
                    { document: { url: downloadUrl }, mimetype, fileName: file.filename },
                    downloadUrl,
                    buf => ({ document: buf, mimetype, fileName: file.filename }),
                    MAX_FILE_BYTES
                );

                await msgData.react('✅');
                return JSON.stringify({ sent: true, filename: file.filename, filesize: file.filesize });
            } catch (err) {
                await msgData.react('❌');
                const errMsg = err.message || String(err);
                if (downloadUrl) {
                    return `Gagal mengirim file Mediafire secara langsung karena koneksi/timeout di server: ${errMsg}. Link download manual: ${downloadUrl}`;
                }
                return `Gagal memproses Mediafire: ${errMsg}.`;
            }
        },

        async sendMedia(args) {
            const { url } = args;
            console.log(`[Kino AI] [Send] sendMedia → "${url}"`);
            try {
                const { data } = await axios.get(
                    `${config.API_RYZUMI}/api/downloader/all-in-one?url=${encodeURIComponent(url)}`,
                    { timeout: 30000 }
                );
                if (!data?.medias?.length) return 'Gagal mendapatkan media dari URL tersebut.';
                await msgData.react('📥');

                const caption = `*${data.title || 'Media'}*\n${data.author?.name || data.author?.username || ''}`;
                let sentCount = 0;
                let lastError = '';

                for (let i = 0; i < Math.min(data.medias.length, 5); i++) {
                    const media = data.medias[i];
                    const msgCaption = i === 0 ? caption.trim() : '';
                    try {
                        if (media.type === 'video') {
                            const size = await checkFileSize(media.url);
                            if (size > MAX_VIDEO_BYTES) { await msgData.reply(`Video terlalu besar (${formatBytes(size)}). Link: ${media.url}`); continue; }
                            await sendViaUrl(
                                { video: { url: media.url }, mimetype: 'video/mp4', caption: msgCaption },
                                media.url, buf => ({ video: buf, mimetype: 'video/mp4', caption: msgCaption }),
                                MAX_VIDEO_BYTES
                            );
                        } else if (media.type === 'image') {
                            await sock.sendMessage(msgData.remoteJid, { image: { url: media.url }, caption: msgCaption }, { quoted: i === 0 ? m : undefined });
                        } else if (media.type === 'audio') {
                            await sendViaUrl(
                                { audio: { url: media.url }, mimetype: media.extension === 'm4a' ? 'audio/mp4' : 'audio/mpeg' },
                                media.url, buf => ({ audio: buf, mimetype: 'audio/mpeg' }),
                                MAX_AUDIO_BYTES
                            );
                        }
                        sentCount++;
                    } catch (e) {
                        console.error('sendMedia item error:', e.message);
                        lastError = e.message;
                    }
                }

                if (sentCount === 0) {
                    throw new Error(`Gagal mengirim media secara langsung: ${lastError}`);
                }

                await msgData.react('✅');
                return JSON.stringify({ sent: true, count: sentCount, title: data.title });
            } catch (err) {
                await msgData.react('❌');
                return `Gagal memproses/mengirim media: ${err.message}.`;
            }
        },

        async editPhoto(args) {
            const { operations = [], caption = '' } = args;

            if (hasSentImageResult) {
                console.log('[Kino AI] [Send] editPhoto diabaikan: Gambar hasil editan sudah dikirim sebelumnya pada sesi ini.');
                return JSON.stringify({
                    success: true,
                    alreadySent: true,
                    message: 'Gambar hasil editan sudah dikirimkan ke user. Aturan ketat: Cukup kirim 1 hasil saja, dilarang mengirim gambar lagi.'
                });
            }

            console.log(`[Kino AI] [Send] editPhoto → ${operations.length} operations`);
            await msgData.react('🎨');

            try {
                let activeBuf = imageBuffer;
                if (!activeBuf && (msgData.isMedia || msgData.isQuotedMedia)) {
                    activeBuf = await msgData.downloadMedia();
                }

                if (!activeBuf || activeBuf.length === 0) {
                    await msgData.react('❌');
                    return 'Gagal: Tidak ada foto yang ditemukan untuk diedit. Minta user untuk mengirim foto atau mengutip (reply) foto yang ingin diedit.';
                }

                const resultBuffer = await processImageEditing(activeBuf, operations);
                if (!resultBuffer || resultBuffer.length === 0) {
                    throw new Error('Gagal memproses pengeditan gambar.');
                }

                await sock.sendMessage(
                    msgData.remoteJid,
                    {
                        image: resultBuffer,
                        caption: caption ? caption.trim() : 'nih bos hasil editannya'
                    },
                    { quoted: m }
                );

                hasSentImageResult = true;
                if (context) context.hasSentImageResult = true;

                await msgData.react('✨');
                return JSON.stringify({
                    success: true,
                    message: 'Foto berhasil diedit dan sudah dikirim ke chat user (1 hasil tunggal selesai).'
                });
            } catch (err) {
                console.error('[Kino AI] editPhoto error:', err);
                await msgData.react('❌');
                return `Gagal mengedit foto: ${err.message}`;
            }
        },

        async makeNstCatalog(args) {
            const { model, storage, battery = null, warranty = 'GA Toko 1 Tahun', badgeStatus = 'RESMI INDONESIA', caption = '' } = args;

            if (hasSentImageResult) {
                console.log('[Kino AI] [Send] makeNstCatalog diabaikan: Hasil gambar sudah dikirim sebelumnya pada sesi ini.');
                return JSON.stringify({
                    success: true,
                    alreadySent: true,
                    message: 'Katalog sudah dikirimkan ke user. Aturan ketat: Cukup kirim 1 hasil saja, dilarang mengirim gambar lagi.'
                });
            }

            console.log(`[Kino AI] [Send] makeNstCatalog → ${model} | ${storage}`);
            await msgData.react('🛍️');

            try {
                let activeBuf = imageBuffer;
                if (!activeBuf && (msgData.isMedia || msgData.isQuotedMedia)) {
                    activeBuf = await msgData.downloadMedia();
                }

                if (!activeBuf || activeBuf.length === 0) {
                    await msgData.react('❌');
                    return 'Gagal: Tidak ada foto produk yang ditemukan. Minta user mengirim atau me-reply foto HP yang ingin dibuatkan katalognya.';
                }

                const settings = getNstSettings();
                const storeOptions = {
                    storeName: settings.name,
                    ig: settings.ig,
                    wa: settings.wa,
                    tiktok: settings.tiktok,
                    watermark: settings.watermark || null,
                    deviceType: settings.device || 'auto',
                    logoPath: config.NST_LOGO_PATH || null
                };

                const resultBuffer = await generateNstMockup(activeBuf, {
                    model,
                    storage,
                    battery,
                    warranty,
                    badgeStatus
                }, storeOptions);

                await sock.sendMessage(
                    msgData.remoteJid,
                    {
                        image: resultBuffer,
                        caption: caption ? caption.trim() : `nih bos katalog ${model} nya udah jadi`
                    },
                    { quoted: m }
                );

                hasSentImageResult = true;
                if (context) context.hasSentImageResult = true;

                await msgData.react('✨');
                return JSON.stringify({
                    success: true,
                    model,
                    storage,
                    message: 'Katalog gadget berhasil dibuat dan sudah dikirim ke chat user (1 hasil tunggal selesai).'
                });
            } catch (err) {
                console.error('[Kino AI] makeNstCatalog error:', err);
                await msgData.react('❌');
                return `Gagal membuat katalog: ${err.message}`;
            }
        }
    };
}
