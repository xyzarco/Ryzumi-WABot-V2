import axios from 'axios';
import * as cheerio from 'cheerio';
import yts from 'yt-search';
import config from '../../config.js';
import { getYouTubeInfoWithYtDlp } from '../../libs/download-utils.js';

// ─────────────────────────────────────────────
// INFO / DATA TOOLS (return strings for the LLM to consume)
// These are "read only" from the AI's perspective.
// ─────────────────────────────────────────────

async function searchBrave(query) {
    const { data } = await axios.get(
        `https://search.brave.com/search?q=${encodeURIComponent(query)}&lang=id&country=id&ui_lang=id-ID`,
        {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
            },
            timeout: 12000
        }
    );

    const $ = cheerio.load(data);
    const results = [];

    $('[data-type="web"]').each((i, el) => {
        if (i >= 6) return;
        const $el = $(el);
        const title = $el.find('.title').first().text().trim();
        const snippet = $el.find('.snippet-description').first().text().trim()
            || $el.find('p').first().text().trim();
        const link = $el.find('a[href]').first().attr('href') || '';

        if (title && (snippet || link)) {
            results.push(`- ${title}: ${snippet} (Link: ${link})`);
        }
    });

    if (results.length === 0) {
        throw new Error('Tidak ada hasil ditemukan di Brave Search.');
    }

    return results.join('\n');
}

async function searchWikipedia(query) {
    const { data } = await axios.get('https://id.wikipedia.org/w/api.php', {
        params: { action: 'query', list: 'search', srsearch: query, format: 'json', srlimit: 5, utf8: 1, srprop: 'snippet|titlesnippet' },
        headers: { 'User-Agent': 'RyzumiBot/1.0 (WhatsApp AI bot; contact: xyzarco@users.noreply.github.com)' },
        timeout: 10000
    });

    const searchResults = data.query?.search || [];
    const results = searchResults.map(item => {
        const title = item.title;
        const snippet = (item.snippet || '').replace(/<[^>]*>/g, '').trim();
        const link = `https://id.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        return title && snippet ? `- ${title}: ${snippet} (Link: ${link})` : null;
    }).filter(Boolean);

    if (results.length === 0) {
        // Fallback ke Wikipedia EN
        const { data: enData } = await axios.get('https://en.wikipedia.org/w/api.php', {
            params: { action: 'query', list: 'search', srsearch: query, format: 'json', srlimit: 5, utf8: 1, srprop: 'snippet|titlesnippet' },
            headers: { 'User-Agent': 'Mozilla/5.0' },
            timeout: 10000
        });
        const enResults = (enData.query?.search || []).map(item => {
            const title = item.title;
            const snippet = (item.snippet || '').replace(/<[^>]*>/g, '').trim();
            const link = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
            return title && snippet ? `- ${title}: ${snippet} (Link: ${link})` : null;
        }).filter(Boolean);
        if (enResults.length > 0) return enResults.join('\n');
    } else {
        return results.join('\n');
    }

    throw new Error('Tidak ada hasil pencarian ditemukan di Wikipedia.');
}

export async function toolSearchWeb(query) {
    try {
        console.log(`[Kino AI] [Tool] searchWeb → Brave: "${query}"`);
        return await searchBrave(query);
    } catch (err) {
        console.warn(`[Kino AI] [Tool] Brave error: ${err.message}. Fallback ke Wikipedia...`);
        try {
            return await searchWikipedia(query);
        } catch (wikiErr) {
            return `Gagal melakukan pencarian: ${err.message} | ${wikiErr.message}`;
        }
    }
}

export async function toolOpenPage(url) {
    try {
        console.log(`[Kino AI] [Tool] openPage → "${url}"`);
        const { data } = await axios.get(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
            timeout: 15000
        });
        const $ = cheerio.load(data);
        $('script, style, noscript, iframe, head, header, footer, nav, aside, svg, form').remove();
        const paragraphs = [];
        $('p, article, section, div.mw-parser-output > p').each((i, el) => {
            const text = $(el).text().replace(/\s+/g, ' ').trim();
            if (text.length > 20) paragraphs.push(text);
        });
        const content = paragraphs.slice(0, 10).join('\n\n');
        return (content || $('body').text().replace(/\s+/g, ' ').trim().substring(0, 2000)).substring(0, 3000);
    } catch (err) {
        return `Gagal membuka halaman: ${err.message}`;
    }
}

export async function toolSearchYoutube(query) {
    try {
        console.log(`[Kino AI] [Tool] searchYoutube → "${query}"`);
        const results = await yts(query);
        const videos = results.all.filter(v => v.type === 'video').slice(0, 5);
        if (videos.length === 0) return 'Tidak ada video YouTube yang ditemukan.';
        return videos.map((v, i) =>
            `${i + 1}. ${v.title}\n   Durasi: ${v.timestamp} | Views: ${v.views?.toLocaleString()} | Upload: ${v.ago}\n   Link: ${v.url}\n   Thumbnail: ${v.thumbnail}`
        ).join('\n\n');
    } catch (err) {
        return `Gagal mencari YouTube: ${err.message}`;
    }
}

export async function toolSearchLyrics(query) {
    try {
        console.log(`[Kino AI] [Tool] searchLyrics → "${query}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/search/lyrics?query=${encodeURIComponent(query)}`, { timeout: 15000 });
        if (!data || data.length === 0) return 'Lirik lagu tidak ditemukan.';
        const song = data[0];
        const duration = song.duration ? `${Math.floor(song.duration / 60)}:${(song.duration % 60).toString().padStart(2, '0')}` : '-';
        return `Judul: ${song.name}\nArtis: ${song.artistName}\nAlbum: ${song.albumName || '-'}\nDurasi: ${duration}\n\nLirik:\n${song.plainLyrics || 'Lirik tidak tersedia'}`;
    } catch (err) {
        return `Gagal mencari lirik: ${err.message}`;
    }
}

export async function toolSearchMahasiswa(query) {
    try {
        console.log(`[Kino AI] [Tool] searchMahasiswa → "${query}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/search/mahasiswa?query=${encodeURIComponent(query)}`, { timeout: 15000 });
        if (!Array.isArray(data) || data.length === 0) return 'Data mahasiswa tidak ditemukan di PDDIKTI.';
        return data.slice(0, 10).map((m, i) =>
            `${i + 1}. Nama: ${m.nama || '-'} | NIM: ${m.nim || '-'} | PT: ${m.nama_pt || '-'} | Prodi: ${m.nama_prodi || '-'}`
        ).join('\n');
    } catch (err) {
        return `Gagal mencari data mahasiswa: ${err.message}`;
    }
}

export async function toolSearchPinterest(query) {
    try {
        console.log(`[Kino AI] [Tool] searchPinterest → "${query}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/search/pinterest?query=${encodeURIComponent(query)}`, { timeout: 15000 });
        if (!Array.isArray(data) || data.length === 0) return 'Gambar Pinterest tidak ditemukan.';
        const results = data.slice(0, 5);
        return `Ditemukan ${results.length} gambar Pinterest untuk "${query}":\n` +
            results.map((r, i) => `${i + 1}. Link: ${r.link}\n   Direct: ${r.directLink}`).join('\n');
    } catch (err) {
        return `Gagal mencari Pinterest: ${err.message}`;
    }
}

export async function toolSearchPixiv(query) {
    try {
        console.log(`[Kino AI] [Tool] searchPixiv → "${query}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/search/pixiv?query=${encodeURIComponent(query)}`, { timeout: 15000 });
        if (!data?.Media || data.Media.length === 0) return 'Gambar Pixiv tidak ditemukan.';
        return `Ditemukan ${data.Media.length} gambar Pixiv untuk "${query}":\n` +
            `Caption: ${data.caption || '-'}\nArtist: ${data.artist || '-'}\nTags: ${(data.tags || []).join(', ')}\n\n` +
            `URL Gambar:\n${data.Media.slice(0, 5).map((url, i) => `${i + 1}. ${url}`).join('\n')}`;
    } catch (err) {
        return `Gagal mencari Pixiv: ${err.message}`;
    }
}

export async function toolDownloadYTMP3(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadYTMP3 → "${url}"`);
        try {
            const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/ytmp3?url=${encodeURIComponent(url)}`, { timeout: 30000 });
            if (!data?.url) throw new Error('Link audio tidak ditemukan di server Ryzumi');
            
            return JSON.stringify({
                success: true,
                title: data.title,
                author: data.author,
                duration: data.lengthSeconds,
                views: data.views,
                uploadDate: data.uploadDate,
                downloadUrl: data.url
            });
        } catch (ryzumiErr) {
            console.warn(`[Kino AI] [Tool] Ryzumi API gagal (${ryzumiErr.message}), mencoba fallback yt-dlp...`);
            const ytInfo = await getYouTubeInfoWithYtDlp(url);
            return JSON.stringify({
                success: true,
                title: ytInfo.title,
                author: ytInfo.author,
                duration: ytInfo.duration,
                views: ytInfo.views,
                uploadDate: ytInfo.uploadDate,
                note: "Diunduh langsung via yt-dlp server lokal. Audio tersedia dan dapat langsung dikirimkan jika user meminta (sendYTMP3)."
            });
        }
    } catch (err) {
        return `Gagal download YouTube MP3 via API dan fallback: ${err.message}`;
    }
}

export async function toolDownloadYTMP4(url, quality = '480') {
    try {
        console.log(`[Kino AI] [Tool] downloadYTMP4 → "${url}" (${quality}p)`);
        try {
            const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/ytmp4?url=${encodeURIComponent(url)}&quality=${quality}`, { timeout: 30000 });
            if (!data?.url || !data.url.startsWith('http')) throw new Error('Link video tidak ditemukan di server Ryzumi');
            
            return JSON.stringify({
                success: true,
                title: data.title,
                author: data.author,
                duration: data.lengthSeconds,
                quality: data.quality || quality,
                downloadUrl: data.url
            });
        } catch (ryzumiErr) {
            console.warn(`[Kino AI] [Tool] Ryzumi API gagal (${ryzumiErr.message}), mencoba fallback yt-dlp...`);
            const ytInfo = await getYouTubeInfoWithYtDlp(url);
            return JSON.stringify({
                success: true,
                title: ytInfo.title,
                author: ytInfo.author,
                duration: ytInfo.duration,
                views: ytInfo.views,
                uploadDate: ytInfo.uploadDate,
                quality: quality,
                note: `Diunduh langsung via yt-dlp server lokal dengan resolusi ${quality}p. Video tersedia dan dapat langsung dikirimkan jika user meminta (sendYTMP4).`
            });
        }
    } catch (err) {
        return `Gagal download YouTube MP4 via API dan fallback: ${err.message}`;
    }
}

export async function toolDownloadSpotify(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadSpotify → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/spotify?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.success || !data?.link) return `Gagal download Spotify: ${data?.message || 'Link tidak tersedia'}`;
        return JSON.stringify({
            success: true,
            title: data.metadata?.title,
            artists: data.metadata?.artists,
            album: data.metadata?.album,
            downloadUrl: data.link
        });
    } catch (err) {
        return `Gagal download Spotify: ${err.message}`;
    }
}

export async function toolDownloadTikTok(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadTikTok → "${url}"`);
        const endpoint = url.includes('douyin') ? 'douyin' : 'tiktok';
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/${endpoint}?url=${encodeURIComponent(url)}`, { timeout: 30000 });

        if (endpoint === 'tiktok') {
            const videoData = data?.data?.data;
            if (!videoData) return 'Gagal mendapatkan data TikTok.';
            return JSON.stringify({
                success: true,
                title: videoData.title || videoData.desc,
                uploader: videoData.author?.nickname,
                downloadUrl: videoData.nwm_video_url || videoData.wm_video_url,
                stats: { likes: videoData.digg_count, comments: videoData.comment_count, shares: videoData.share_count }
            });
        } else {
            if (!data?.success) return 'Gagal mendapatkan data Douyin.';
            const vd = data.data?.video_data;
            return JSON.stringify({
                success: true,
                title: data.data?.desc,
                uploader: data.data?.author?.nickname,
                downloadUrl: vd?.nwm_video_url,
                hdUrl: vd?.nwm_video_url_HQ || null
            });
        }
    } catch (err) {
        return `Gagal download TikTok: ${err.message}`;
    }
}

export async function toolDownloadInstagram(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadInstagram → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/instagram?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.success || !data?.result) return 'Gagal mendapatkan media Instagram.';
        const media = data.result.media;
        const allMedia = [...(media.videos || []), ...(media.images || [])];
        return JSON.stringify({
            success: true,
            title: data.result.title,
            mediaCount: allMedia.length,
            media: allMedia.slice(0, 5).map(m => ({ type: m.type, url: m.url }))
        });
    } catch (err) {
        return `Gagal download Instagram: ${err.message}`;
    }
}

export async function toolDownloadFacebook(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadFacebook → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/facebook?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.success || !data?.result) return 'Gagal mendapatkan media Facebook.';
        const media = data.result.media;
        const videos = (media.videos || []).filter(v => v.quality === 'hd').concat((media.videos || []).filter(v => v.quality === 'sd'));
        const allMedia = [...videos, ...(media.images || [])];
        return JSON.stringify({
            success: true,
            title: data.result.caption || data.result.title,
            media: allMedia.slice(0, 3).map(m => ({ type: m.type, quality: m.quality, url: m.url }))
        });
    } catch (err) {
        return `Gagal download Facebook: ${err.message}`;
    }
}

export async function toolDownloadTwitter(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadTwitter → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/twitter?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.status || !data?.media?.length) return 'Gagal mendapatkan media Twitter/X.';
        return JSON.stringify({
            success: true,
            text: data.text,
            type: data.type,
            author: data.user?.name,
            username: data.user?.username,
            stats: { likes: data.likes, retweets: data.retweets, replies: data.replies },
            media: data.media.slice(0, 3).map(m => ({ url: typeof m === 'object' ? m.url : m }))
        });
    } catch (err) {
        return `Gagal download Twitter/X: ${err.message}`;
    }
}

export async function toolDownloadMediafire(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadMediafire → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/mediafire?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.status || !data?.data?.downloadUrl) return `Gagal download Mediafire: ${data?.message || 'Link tidak tersedia'}`;
        return JSON.stringify({
            success: true,
            filename: data.data.filename,
            filesize: data.data.filesize,
            downloadUrl: data.data.downloadUrl
        });
    } catch (err) {
        return `Gagal download Mediafire: ${err.message}`;
    }
}

export async function toolDownloadAllInOne(url) {
    try {
        console.log(`[Kino AI] [Tool] downloadAllInOne → "${url}"`);
        const { data } = await axios.get(`${config.API_RYZUMI}/api/downloader/all-in-one?url=${encodeURIComponent(url)}`, { timeout: 30000 });
        if (!data?.medias?.length) return 'Gagal mendapatkan media dari URL tersebut.';
        return JSON.stringify({
            success: true,
            title: data.title,
            source: data.source,
            author: data.author?.name || data.author?.username,
            mediaCount: data.medias.length,
            media: data.medias.slice(0, 5).map(m => ({ type: m.type, url: m.url, extension: m.extension }))
        });
    } catch (err) {
        return `Gagal download: ${err.message}`;
    }
}

// ─────────────────────────────────────────────
// STATIC TOOL HANDLERS (info-only tools)
// These return data for the LLM. No side effects on chat.
// ─────────────────────────────────────────────
export const STATIC_TOOL_HANDLERS = {
    searchWeb: args => toolSearchWeb(args.query),
    openPage: args => toolOpenPage(args.url),
    searchYoutube: args => toolSearchYoutube(args.query),
    searchLyrics: args => toolSearchLyrics(args.query),
    searchMahasiswa: args => toolSearchMahasiswa(args.query),
    searchPinterest: args => toolSearchPinterest(args.query),
    searchPixiv: args => toolSearchPixiv(args.query),
    downloadYTMP3: args => toolDownloadYTMP3(args.url),
    downloadYTMP4: args => toolDownloadYTMP4(args.url, args.quality || '480'),
    downloadSpotify: args => toolDownloadSpotify(args.url),
    downloadTikTok: args => toolDownloadTikTok(args.url),
    downloadInstagram: args => toolDownloadInstagram(args.url),
    downloadFacebook: args => toolDownloadFacebook(args.url),
    downloadTwitter: args => toolDownloadTwitter(args.url),
    downloadMediafire: args => toolDownloadMediafire(args.url),
    downloadMedia: args => toolDownloadAllInOne(args.url),
};

// Full schema for OpenAI tool calling (info + send tools are declared here)
export const ALL_TOOLS = [
    { type: 'function', function: { name: 'searchWeb', description: 'Mencari informasi, fakta, berita, atau artikel dari internet menggunakan DuckDuckGo (fallback ke Wikipedia). Gunakan ini untuk menjawab pertanyaan umum yang butuh info terkini.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Kata kunci pencarian' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'openPage', description: 'Membuka dan membaca konten dari URL/link halaman web tertentu untuk mendapatkan informasi lebih detail.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL lengkap halaman yang ingin dibaca' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'searchYoutube', description: 'Mencari video di YouTube berdasarkan kata kunci. Gunakan ini jika user minta cari video YouTube, atau ingin tahu info video tertentu.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Judul atau kata kunci video yang dicari' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'searchLyrics', description: 'Mencari lirik lagu berdasarkan judul atau nama artis.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Judul lagu atau nama artis' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'searchMahasiswa', description: 'Mencari data mahasiswa di database PDDIKTI berdasarkan nama atau NIM.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Nama mahasiswa atau NIM' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'searchPinterest', description: 'Mencari gambar di Pinterest berdasarkan kata kunci.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Kata kunci gambar yang dicari di Pinterest' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'searchPixiv', description: 'Mencari gambar/ilustrasi di Pixiv berdasarkan kata kunci atau tag.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Kata kunci atau tag gambar yang dicari di Pixiv' } }, required: ['query'] } } },
    { type: 'function', function: { name: 'downloadYTMP3', description: 'Download audio dari YouTube (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL video YouTube' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadYTMP4', description: 'Download video dari YouTube (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL video YouTube' }, quality: { type: 'string', description: 'Resolusi opsional' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadSpotify', description: 'Download lagu dari Spotify (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL lagu Spotify' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadTikTok', description: 'Download video/gambar dari TikTok atau Douyin (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL TikTok atau Douyin' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadInstagram', description: 'Download video/gambar dari Instagram (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL post/reel Instagram' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadFacebook', description: 'Download video/gambar dari Facebook (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL Facebook' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadTwitter', description: 'Download video/gambar dari Twitter/X (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL tweet Twitter/X' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadMediafire', description: 'Download file dari Mediafire (mengembalikan info + link).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL Mediafire' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'downloadMedia', description: 'Mengunduh media dari berbagai platform menggunakan link generik.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL media' } }, required: ['url'] } } },
    // Send tools are added dynamically in the plugin because they require runtime send context
    { type: 'function', function: { name: 'sendYTMP3', description: 'Download audio dari YouTube DAN langsung kirim file MP3-nya ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL video YouTube' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendYTMP4', description: 'Download video dari YouTube DAN langsung kirim file MP4-nya ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL video YouTube' }, quality: { type: 'string', description: 'Resolusi: 144, 240, 360, 480, 720 (default: 360)' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendSpotify', description: 'Download lagu dari Spotify DAN langsung kirim file audio-nya ke chat user beserta cover album.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL lagu Spotify' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendTikTok', description: 'Download video/gambar dari TikTok atau Douyin DAN langsung kirim ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL TikTok atau Douyin' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendInstagram', description: 'Download video/gambar dari Instagram DAN langsung kirim ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL post/reel Instagram' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendTwitter', description: 'Download video/gambar dari Twitter/X DAN langsung kirim ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL tweet Twitter/X' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendFacebook', description: 'Download video/gambar dari Facebook DAN langsung kirim ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL Facebook' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendMediafire', description: 'Download file dari Mediafire DAN langsung kirim ke chat user.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL Mediafire' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'sendMedia', description: 'Download + kirim media dari link generik (all-in-one).', parameters: { type: 'object', properties: { url: { type: 'string', description: 'URL media' } }, required: ['url'] } } },
    { type: 'function', function: { name: 'updateUserProfile', description: 'Update biodata/profil pengguna yang sedang chat untuk diingat di percakapan selanjutnya.', parameters: { type: 'object', properties: { newBio: { type: 'string', description: 'Teks biodata atau fakta tentang user' } }, required: ['newBio'] } } },
    {
        type: 'function',
        function: {
            name: 'editPhoto',
            description: 'Mengedit foto yang dikirim atau dikutip oleh user secara lokal menggunakan library grafis (Sharp & Canvas). Gunakan ini jika user meminta memotong (crop), mengubah ukuran (resize), memutar (rotate), membalik (flip/flop), memberi filter warna (grayscale, blur, brightness, contrast, invert, tint), membuat gambar menjadi burik/deepfried meme, atau menambahkan teks/caption/meme di atas foto.',
            parameters: {
                type: 'object',
                properties: {
                    operations: {
                        type: 'array',
                        description: 'Daftar operasi pengeditan yang akan diterapkan secara berurutan',
                        items: {
                            type: 'object',
                            properties: {
                                action: {
                                    type: 'string',
                                    enum: ['crop', 'resize', 'rotate', 'flip', 'flop', 'filter', 'burik', 'addText'],
                                    description: 'Jenis aksi pengeditan'
                                },
                                crop: {
                                    type: 'object',
                                    description: 'Parameter untuk crop (bisa koordinat piksel atau rasio 0.0 - 1.0)',
                                    properties: {
                                        left: { type: 'number', description: 'Koordinat X kiri atau rasio (0.0 - 1.0)' },
                                        top: { type: 'number', description: 'Koordinat Y atas atau rasio (0.0 - 1.0)' },
                                        width: { type: 'number', description: 'Lebar area crop' },
                                        height: { type: 'number', description: 'Tinggi area crop' }
                                    }
                                },
                                resize: {
                                    type: 'object',
                                    properties: {
                                        width: { type: 'number', description: 'Lebar baru' },
                                        height: { type: 'number', description: 'Tinggi baru' },
                                        fit: { type: 'string', enum: ['cover', 'contain', 'inside', 'outside', 'fill'], description: 'Mode scaling' }
                                    }
                                },
                                rotate: {
                                    type: 'number',
                                    description: 'Derajat rotasi searah jarum jam (contoh: 90, 180, 270)'
                                },
                                filter: {
                                    type: 'object',
                                    properties: {
                                        type: { type: 'string', enum: ['grayscale', 'blur', 'brightness', 'contrast', 'invert', 'tint'], description: 'Jenis filter' },
                                        value: { type: 'number', description: 'Nilai intensitas filter (misal: blur 1-20, brightness 0.5-2.0, contrast 1.0-3.0)' },
                                        color: { type: 'string', description: 'Warna tint (hex code, misal: #ff5500)' }
                                    },
                                    required: ['type']
                                },
                                burikLevel: {
                                    type: 'string',
                                    enum: ['dikit', 'sedang', 'banget'],
                                    description: 'Level efek burik/deepfried meme (default: sedang)'
                                },
                                addText: {
                                    type: 'object',
                                    properties: {
                                        text: { type: 'string', description: 'Teks murni yang ingin ditambahkan di atas gambar. JANGAN tambahkan label/awalan seperti "whisper:" atau "quote:", langsung tuliskan teks/kalimatnya.' },
                                        position: { type: 'string', enum: ['top', 'bottom', 'center'], description: 'Posisi teks vertikal' },
                                        color: { type: 'string', description: 'Warna teks (default #FFFFFF)' },
                                        fontSize: { type: 'number', description: 'Ukuran font (default 42, atau 52+ untuk whisper)' },
                                        withOutline: { type: 'boolean', description: 'Apakah menggunakan outline hitam tebal ala meme (default true)' },
                                        fontFamily: {
                                            type: 'string',
                                            enum: ['Impact', 'Upright', 'SF Pro Display', 'Playfair Display'],
                                            description: 'Jenis font. Gunakan "Upright" untuk meme whisperer (teks besar di tengah layar) atau quotes niche. Gunakan "Impact" untuk meme klasik atas/bawah.'
                                        }
                                    },
                                    required: ['text']
                                }
                            },
                            required: ['action']
                        }
                    },
                    caption: {
                        type: 'string',
                        description: 'Pesan caption santai/lucu dari Kino saat mengirimkan gambar hasil editan ke WhatsApp'
                    }
                },
                required: ['operations']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'makeNstCatalog',
            description: 'Membuat kartu katalog produk gadget / mockup HP ala NST Store dari foto HP yang dikirim/dikutip user. Gunakan ini jika user meminta dibuatkan katalog, kartu spek, mockup jual HP, atau promo gadget dari foto tersebut.',
            parameters: {
                type: 'object',
                properties: {
                    model: { type: 'string', description: 'Model / tipe HP yang tertera atau dikenali dari gambar (contoh: iPhone 13 mini, Samsung S24 Ultra, Xiaomi 14)' },
                    storage: { type: 'string', description: 'Kapasitas memori/ROM (contoh: 128 GB, 256 GB, 512 GB)' },
                    battery: { type: 'string', description: 'Info kesehatan baterai jika ada (contoh: 100%, 85%, 5000 mAh). Kosongkan jika device non-Apple dan tidak ada info baterai.' },
                    warranty: { type: 'string', description: 'Garansi toko (contoh: GA Toko 1 Tahun, GA Toko 1 Bulan, Resmi SEIN 1 Tahun)' },
                    badgeStatus: { type: 'string', description: 'Status garansi (contoh: RESMI INDONESIA, RESMI IBOX, SEIN INDONESIA, EX INTER ALL OPR)' },
                    caption: { type: 'string', description: 'Pesan caption santai dari Kino saat mengirimkan hasil katalog ke WhatsApp' }
                },
                required: ['model', 'storage']
            }
        }
    }
];
