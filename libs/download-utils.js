import { exec, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import config from '../config.js';

const execPromise = promisify(exec);

export async function convertToMp3(inputBuffer) {
    const tempDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    const rand = Math.random().toString(36).substring(7);
    const inputPath = path.join(tempDir, `conv_in_${Date.now()}_${rand}`);
    const outputPath = path.join(tempDir, `conv_out_${Date.now()}_${rand}.mp3`);

    try {
        await fs.promises.writeFile(inputPath, inputBuffer);

        await new Promise((resolve, reject) => {
            ffmpeg(inputPath)
                .audioCodec('libmp3lame')
                .format('mp3')
                .audioFrequency(44100)
                .audioChannels(2)
                .audioBitrate('128k')
                .on('end', resolve)
                .on('error', reject)
                .save(outputPath);
        });

        const outputBuffer = await fs.promises.readFile(outputPath);
        return outputBuffer;
    } finally {
        if (fs.existsSync(inputPath)) {
            try { await fs.promises.unlink(inputPath); } catch {}
        }
        if (fs.existsSync(outputPath)) {
            try { await fs.promises.unlink(outputPath); } catch {}
        }
    }
}

export async function checkFileSize(url) {
    try {
        const resp = await axios.head(url, {
            timeout: 8000,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        return parseInt(resp.headers['content-length'] || '0', 10);
    } catch {
        return 0;
    }
}

export function formatBytes(bytes) {
    if (bytes === 0) return 'ukuran tidak diketahui';
    const mb = bytes / (1024 * 1024);
    return `~${mb.toFixed(1)} MB`;
}

export async function downloadWithAria2(url, maxBytes) {
    // Validasi URL untuk mencegah injection
    try {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            throw new Error(`Protokol URL tidak valid: ${parsedUrl.protocol}`);
        }
    } catch (err) {
        throw new Error(`URL tidak valid: ${err.message}`);
    }

    const tempDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    const tempFileName = `aria2_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const tempFilePath = path.join(tempDir, tempFileName);

    try {
        console.log(`[aria2c] Downloading ${url} to ${tempFilePath}`);
        const args = [
            '-o', tempFileName,
            `--dir=${tempDir}`,
            '--max-connection-per-server=4',
            '--split=4',
            '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            '--summary-interval=0',
            '--quiet',
            '--',
            url
        ];
        
        const execOptions = { timeout: 120000 };
        await execFilePromise('aria2c', args, execOptions);

        if (!fs.existsSync(tempFilePath)) {
            throw new Error('File hasil download aria2c tidak ditemukan.');
        }

        const stats = fs.statSync(tempFilePath);
        if (stats.size > maxBytes) {
            throw new Error(`Ukuran file hasil download aria2c melebihi batas: ${formatBytes(stats.size)}`);
        }

        const buffer = await fs.promises.readFile(tempFilePath);
        return buffer;
    } finally {
        if (fs.existsSync(tempFilePath)) {
            try {
                await fs.promises.unlink(tempFilePath);
            } catch (err) {
                console.error('Gagal menghapus temporary file aria2c:', err.message);
            }
        }
    }
}

/**
 * Menambahkan flag cookies ke argumen yt-dlp jika diaktifkan dan berkas cookies tersedia
 */
function applyYtDlpCookies(args, cookiesPath) {
    const isCookiesEnabled = config.YTDLP_USE_COOKIES !== false;
    if (isCookiesEnabled && fs.existsSync(cookiesPath)) {
        args.push('--cookies', cookiesPath);
        return true;
    } else if (isCookiesEnabled) {
        console.warn(`[yt-dlp] Cookies file not found at ${cookiesPath}, proceeding without cookies.`);
        return false;
    } else {
        console.log(`[yt-dlp] Cookies dinonaktifkan via pengaturan dashboard, proceeding without cookies.`);
        return false;
    }
}

export async function downloadYouTubeAudioWithYtDlp(url) {
    const execFilePromise = promisify(execFile);
    const tempDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const tempBaseName = `ytdlp_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const outputTemplate = path.join(tempDir, `${tempBaseName}.%(ext)s`);
    
    const ytdlpPath = config.YTDLP_PATH || 'yt-dlp';
    const cookiesPath = config.YTDLP_COOKIES || '/media/devmon/archive/ytdlp/youtube.txt';
    const maxFilesize = '50M';
    
    const args = [
        '--no-playlist',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        '--max-filesize', maxFilesize,
        '--no-warnings',
        '--print-json',
        '-o', outputTemplate
    ];
    
    applyYtDlpCookies(args, cookiesPath);
    
    args.push('--', url);
    
    try {
        console.log(`[yt-dlp] Executing fallback download for: ${url}`);
        const { stdout } = await execFilePromise(ytdlpPath, args, { maxBuffer: 10 * 1024 * 1024, timeout: 180000 });
        
        let meta = {};
        try {
            // stdout might contain multiple lines if there are warnings, we look for the JSON line
            const lines = stdout.split('\n');
            for (const line of lines) {
                if (line.trim().startsWith('{') && line.trim().endsWith('}')) {
                    meta = JSON.parse(line);
                    break;
                }
            }
        } catch (e) {
            console.warn('[yt-dlp] Failed to parse JSON metadata from stdout', e);
        }
        
        const finalMp3Path = path.join(tempDir, `${tempBaseName}.mp3`);
        if (!fs.existsSync(finalMp3Path)) {
            throw new Error('File MP3 hasil yt-dlp tidak ditemukan.');
        }
        
        const buffer = await fs.promises.readFile(finalMp3Path);
        
        // Return mapped metadata + buffer
        return {
            buffer,
            title: meta.title || 'YouTube Audio',
            author: meta.uploader || meta.channel || meta.artist || 'Unknown',
            duration: meta.duration || 0,
            views: meta.view_count || 0,
            uploadDate: meta.upload_date || '-',
            source: 'yt-dlp'
        };
    } catch (err) {
        console.error('[yt-dlp] Error executing yt-dlp:', err.message);
        throw err;
    } finally {
        // Cleanup all temp files starting with tempBaseName
        try {
            const files = fs.readdirSync(tempDir);
            for (const file of files) {
                if (file.startsWith(tempBaseName)) {
                    await fs.promises.unlink(path.join(tempDir, file)).catch(() => {});
                }
            }
        } catch (e) {
            console.error('[yt-dlp] Failed to cleanup temp files:', e.message);
        }
    }
}

export async function getYouTubeInfoWithYtDlp(url) {
    const execFilePromise = promisify(execFile);
    const ytdlpPath = config.YTDLP_PATH || 'yt-dlp';
    const cookiesPath = config.YTDLP_COOKIES || '/media/devmon/archive/ytdlp/youtube.txt';
    
    const args = [
        '--dump-json',
        '--no-playlist',
        '--no-warnings'
    ];
    
    applyYtDlpCookies(args, cookiesPath);
    
    args.push('--', url);
    
    try {
        const { stdout } = await execFilePromise(ytdlpPath, args, { maxBuffer: 5 * 1024 * 1024, timeout: 30000 });
        const lines = stdout.split('\n');
        for (const line of lines) {
            if (line.trim().startsWith('{') && line.trim().endsWith('}')) {
                const meta = JSON.parse(line);
                return {
                    title: meta.title || 'YouTube Audio',
                    author: meta.uploader || meta.channel || meta.artist || 'Unknown',
                    duration: meta.duration || 0,
                    views: meta.view_count || 0,
                    uploadDate: meta.upload_date || '-'
                };
            }
        }
        throw new Error('No JSON output found from yt-dlp');
    } catch (err) {
        console.error('[yt-dlp] Error extracting info:', err.message);
        throw err;
    }
}

export async function downloadYouTubeVideoWithYtDlp(url, quality = '480') {
    const execFilePromise = promisify(execFile);
    const tempDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const tempBaseName = `ytdlp_vid_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const outputTemplate = path.join(tempDir, `${tempBaseName}.%(ext)s`);
    
    const ytdlpPath = config.YTDLP_PATH || 'yt-dlp';
    const cookiesPath = config.YTDLP_COOKIES || '/media/devmon/archive/ytdlp/youtube.txt';
    const maxFilesize = '50M';
    
    const args = [
        '--no-playlist',
        '-f', `bestvideo[height<=${quality}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${quality}][ext=mp4]/best`,
        '--max-filesize', maxFilesize,
        '--no-warnings',
        '--print-json',
        '--merge-output-format', 'mp4',
        '-o', outputTemplate
    ];
    
    applyYtDlpCookies(args, cookiesPath);
    
    args.push('--', url);
    
    try {
        console.log(`[yt-dlp] Executing fallback video download for: ${url} (${quality}p)`);
        const { stdout } = await execFilePromise(ytdlpPath, args, { maxBuffer: 10 * 1024 * 1024, timeout: 180000 });
        
        let meta = {};
        try {
            const lines = stdout.split('\n');
            for (const line of lines) {
                if (line.trim().startsWith('{') && line.trim().endsWith('}')) {
                    meta = JSON.parse(line);
                    break;
                }
            }
        } catch (e) {
            console.warn('[yt-dlp] Failed to parse JSON metadata from stdout', e);
        }
        
        const finalMp4Path = path.join(tempDir, `${tempBaseName}.mp4`);
        if (!fs.existsSync(finalMp4Path)) {
            throw new Error('File MP4 hasil yt-dlp tidak ditemukan.');
        }
        
        const buffer = await fs.promises.readFile(finalMp4Path);
        
        return {
            buffer,
            title: meta.title || 'YouTube Video',
            author: meta.uploader || meta.channel || meta.artist || 'Unknown',
            duration: meta.duration || 0,
            views: meta.view_count || 0,
            uploadDate: meta.upload_date || '-',
            source: 'yt-dlp'
        };
    } catch (err) {
        console.error('[yt-dlp] Error executing yt-dlp video download:', err.message);
        throw err;
    } finally {
        try {
            const files = fs.readdirSync(tempDir);
            for (const file of files) {
                if (file.startsWith(tempBaseName)) {
                    await fs.promises.unlink(path.join(tempDir, file)).catch(() => {});
                }
            }
        } catch (e) {
            console.error('[yt-dlp] Failed to cleanup temp files:', e.message);
        }
    }
}

export async function downloadDynamicWithYtDlp(url) {
    const execFilePromise = promisify(execFile);
    const tempDir = path.join(process.cwd(), 'tmp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const tempBaseName = `ytdlp_dyn_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const outputTemplate = path.join(tempDir, `${tempBaseName}.%(ext)s`);
    
    const ytdlpPath = config.YTDLP_PATH || 'yt-dlp';
    const cookiesPath = config.YTDLP_COOKIES || '/media/devmon/archive/ytdlp/youtube.txt';
    const maxFilesize = '80M';
    
    const args = [
        '--no-playlist',
        '--max-filesize', maxFilesize,
        '--no-warnings',
        '--print-json',
        '-o', outputTemplate
    ];
    
    applyYtDlpCookies(args, cookiesPath);
    
    args.push('--', url);
    
    try {
        console.log(`[yt-dlp] Executing dynamic download for: ${url}`);
        const { stdout } = await execFilePromise(ytdlpPath, args, { maxBuffer: 10 * 1024 * 1024, timeout: 180000 });
        
        let meta = {};
        try {
            const lines = stdout.split('\n');
            for (const line of lines) {
                if (line.trim().startsWith('{') && line.trim().endsWith('}')) {
                    meta = JSON.parse(line);
                    break;
                }
            }
        } catch (e) {
            console.warn('[yt-dlp] Failed to parse JSON metadata from stdout', e);
        }
        
        const files = fs.readdirSync(tempDir);
        const downloadedFile = files.find(file => file.startsWith(tempBaseName));
        
        if (!downloadedFile) {
            throw new Error('File hasil yt-dlp tidak ditemukan.');
        }
        
        const finalFilePath = path.join(tempDir, downloadedFile);
        const buffer = await fs.promises.readFile(finalFilePath);
        const ext = path.extname(downloadedFile).toLowerCase();
        
        // Remove temp file immediately after reading to buffer
        await fs.promises.unlink(finalFilePath).catch(() => {});
        
        return {
            buffer,
            ext,
            title: meta.title || 'Downloaded Media',
            author: meta.uploader || meta.channel || meta.artist || 'Unknown',
            duration: meta.duration || 0,
            views: meta.view_count || 0,
            uploadDate: meta.upload_date || '-',
            source: 'yt-dlp'
        };
    } catch (err) {
        console.error('[yt-dlp] Error executing yt-dlp dynamic download:', err.message);
        throw err;
    }
}
