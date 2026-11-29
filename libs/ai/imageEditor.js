import sharp from 'sharp';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Cari direktori fonts dengan multiple path fallback (relative to file & cwd)
function getFontsDir() {
    const candidates = [
        path.resolve(__dirname, '../../assets/fonts'),
        path.resolve(process.cwd(), 'assets/fonts')
    ];
    for (const dir of candidates) {
        if (fs.existsSync(dir)) return dir;
    }
    return candidates[0];
}

let fontsRegistered = false;
export function ensureFontsRegistered() {
    if (fontsRegistered) return;
    const fontsDir = getFontsDir();
    try {
        if (fs.existsSync(fontsDir)) {
            const fontFiles = fs.readdirSync(fontsDir);
            fontFiles.forEach(file => {
                if (file.endsWith('.ttf') || file.endsWith('.otf')) {
                    const fullPath = path.join(fontsDir, file);
                    const baseName = path.parse(file).name;
                    const spacedName = baseName.replace(/[-_]/g, ' ');

                    // Register default name
                    GlobalFonts.registerFromPath(fullPath, spacedName);

                    // Berikan alias ekstra agar Skia selalu mengenali nama font populer
                    const lower = baseName.toLowerCase();
                    if (lower.includes('impact')) {
                        GlobalFonts.registerFromPath(fullPath, 'Impact');
                        GlobalFonts.registerFromPath(fullPath, 'ImpactMeme');
                    } else if (lower.includes('upright')) {
                        GlobalFonts.registerFromPath(fullPath, 'Upright');
                        GlobalFonts.registerFromPath(fullPath, 'Whisper');
                        GlobalFonts.registerFromPath(fullPath, 'Upright Regular');
                    } else if (lower.includes('sf-pro') || lower.includes('sfpro')) {
                        GlobalFonts.registerFromPath(fullPath, 'SF Pro');
                        GlobalFonts.registerFromPath(fullPath, 'SF Pro Display');
                    } else if (lower.includes('playfair')) {
                        GlobalFonts.registerFromPath(fullPath, 'Playfair Display');
                        GlobalFonts.registerFromPath(fullPath, 'PlayfairDisplay');
                    }
                }
            });
            fontsRegistered = true;
        }
    } catch (e) {
        console.warn('[ImageEditor] Peringatan registrasi font:', e.message);
    }
}

// Inisialisasi awal saat module pertama kali dimuat
ensureFontsRegistered();

/**
 * Efek Deepfry / Burik (Meme style)
 * Terinspirasi dari logika maker-burik.js
 */
async function applyDeepfry(buffer, level = 'sedang') {
    const config = {
        dikit: { passes: 2, quality: 15, scale: 0.5, contrast: 1.3, saturation: 1.5 },
        sedang: { passes: 3, quality: 8, scale: 0.35, contrast: 1.7, saturation: 2.2 },
        banget: { passes: 5, quality: 3, scale: 0.2, contrast: 2.2, saturation: 3.0 }
    }[level] || { passes: 3, quality: 8, scale: 0.35, contrast: 1.7, saturation: 2.2 };

    const metadata = await sharp(buffer).metadata();
    const originalWidth = metadata.width || 800;
    const originalHeight = metadata.height || 800;
    const downWidth = Math.max(80, Math.round(originalWidth * config.scale));

    let current = await sharp(buffer)
        .resize(downWidth, null, { kernel: 'nearest' })
        .modulate({ saturation: config.saturation })
        .linear(config.contrast, -(128 * config.contrast) + 128)
        .jpeg({ quality: config.quality })
        .toBuffer();

    for (let i = 1; i < config.passes; i++) {
        current = await sharp(current)
            .sharpen({ sigma: 2, m1: 3, m2: 2 })
            .jpeg({ quality: Math.max(1, config.quality - i) })
            .toBuffer();
    }

    // Upscale kembali ke resolusi asli agar terlihat pixelated & hancur
    return await sharp(current)
        .resize(originalWidth, originalHeight, { kernel: 'nearest' })
        .sharpen({ sigma: 3, m1: 5, m2: 3 })
        .jpeg({ quality: Math.max(5, config.quality * 2) })
        .toBuffer();
}

/**
 * Menambahkan teks ke atas gambar menggunakan @napi-rs/canvas
 */
async function overlayTextOnImage(imageBuffer, textOptions = {}) {
    ensureFontsRegistered();

    const {
        text = '',
        position = 'bottom', // 'top', 'bottom', 'center', 'custom'
        color = '#FFFFFF',
        fontSize = 42,
        fontFamily = '"Impact", "SF Pro Display", "SF Pro", "DejaVu Sans", sans-serif',
        withOutline = true,
        outlineColor = '#000000',
        outlineWidth = 5,
        customX = null,
        customY = null,
        backgroundColor = null // e.g. 'rgba(0, 0, 0, 0.5)'
    } = textOptions;

    if (!text || !text.trim()) return imageBuffer;

    // Bersihkan prefix/label yang tidak sengaja ditambahkan oleh LLM atau user (misal: "whisper: ", "quote: ", "caption: ")
    let cleanedText = text.trim().replace(/^(?:whisper|quote|caption|meme)\s*:\s*/i, '');
    if (!cleanedText) cleanedText = text.trim();

    const img = await loadImage(imageBuffer);
    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');

    // Gambar gambar asli
    ctx.drawImage(img, 0, 0);

    const rawFont = (fontFamily || '').toLowerCase().trim();
    const isWhisperStyle = rawFont.includes('upright') || rawFont.includes('whisper');

    // Jika whisper style / Upright, default ke center jika position tidak ditentukan secara eksplisit
    const effectivePosition = (!textOptions.position && isWhisperStyle) ? 'center' : (position || 'bottom');

    let cleanFontFamily = '"Impact", "SF Pro Display", "SF Pro", "DejaVu Sans", sans-serif';
    if (isWhisperStyle) {
        cleanFontFamily = '"Upright", "Whisper", sans-serif';
    } else if (rawFont.includes('impact') || rawFont.includes('meme')) {
        cleanFontFamily = '"Impact", "SF Pro Display", "SF Pro", sans-serif';
    } else if (rawFont.includes('playfair') || rawFont.includes('serif')) {
        cleanFontFamily = '"Playfair Display", "PlayfairDisplay", serif';
    } else if (rawFont.includes('sf-pro') || rawFont.includes('sfpro') || rawFont.includes('apple')) {
        cleanFontFamily = '"SF Pro Display", "SF Pro", sans-serif';
    } else if (fontFamily) {
        cleanFontFamily = `${fontFamily}, "Impact", "SF Pro Display", sans-serif`;
    }

    // Setup font dengan fallback ke font terdaftar
    // Untuk meme whisper / quotes niche, berikan teks berukuran besar
    const defaultRatio = isWhisperStyle ? 0.095 : 0.08;
    const actualFontSize = Math.max(16, Math.min(Math.round(img.width * defaultRatio), fontSize || (isWhisperStyle ? 52 : 42)));
    ctx.font = `bold ${actualFontSize}px ${cleanFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Word wrap teks agar tidak melebihi lebar gambar dan menghormati baris baru (\n)
    const maxWidth = img.width - 60;
    const paragraphs = cleanedText.split(/\r?\n/);
    const lines = [];

    for (const paragraph of paragraphs) {
        const words = paragraph.trim().split(/\s+/);
        let currentLine = '';

        for (const word of words) {
            if (!word) continue;
            const testLine = currentLine ? `${currentLine} ${word}` : word;
            const testWidth = ctx.measureText(testLine).width;
            if (testWidth > maxWidth && currentLine) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) lines.push(currentLine);
    }

    const lineHeight = actualFontSize * 1.25;
    const totalTextHeight = lines.length * lineHeight;

    let startY;
    if (effectivePosition === 'top') {
        startY = 40 + (lineHeight / 2);
    } else if (effectivePosition === 'center') {
        startY = (img.height / 2) - (totalTextHeight / 2) + (lineHeight / 2);
    } else if (effectivePosition === 'custom' && customY !== null) {
        startY = customY;
    } else {
        // default 'bottom'
        startY = img.height - totalTextHeight - 40 + (lineHeight / 2);
    }

    const startX = (position === 'custom' && customX !== null) ? customX : img.width / 2;

    // Optional background box jika diminta
    if (backgroundColor) {
        ctx.save();
        ctx.fillStyle = backgroundColor;
        const boxPadding = 16;
        ctx.fillRect(
            20,
            startY - (lineHeight / 2) - boxPadding,
            img.width - 40,
            totalTextHeight + (boxPadding * 2)
        );
        ctx.restore();
    }

    // Render setiap baris
    lines.forEach((line, index) => {
        const y = startY + (index * lineHeight);

        if (withOutline) {
            ctx.save();
            ctx.strokeStyle = outlineColor;
            ctx.lineWidth = outlineWidth;
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            ctx.strokeText(line, startX, y);
            ctx.restore();
        }

        ctx.fillStyle = color;
        ctx.fillText(line, startX, y);
    });

    return canvas.toBuffer('image/jpeg');
}

/**
 * Pipeline utama pengolahan gambar (Chaining multiple operations)
 * @param {Buffer} inputBuffer - Buffer gambar asli
 * @param {Array<Object>} operations - Daftar operasi yang ingin diterapkan
 * @returns {Promise<Buffer>} - Buffer gambar hasil olahan
 */
export async function processImageEditing(inputBuffer, operations = []) {
    if (!inputBuffer || !Buffer.isBuffer(inputBuffer)) {
        throw new Error('Input gambar tidak valid atau kosong.');
    }

    let currentBuffer = inputBuffer;

    for (const op of operations) {
        const action = (op.action || '').toLowerCase().trim();

        if (action === 'crop' && op.crop) {
            const meta = await sharp(currentBuffer).metadata();
            let { left = 0, top = 0, width, height } = op.crop;

            // Dukungan persentase (jika nilai <= 1, anggap sebagai rasio)
            if (left > 0 && left <= 1) left = Math.round(left * meta.width);
            if (top > 0 && top <= 1) top = Math.round(top * meta.height);
            if (width > 0 && width <= 1) width = Math.round(width * meta.width);
            if (height > 0 && height <= 1) height = Math.round(height * meta.height);

            // Pastikan nilai integer positif
            left = Math.max(0, Math.min(Math.round(left), meta.width - 10));
            top = Math.max(0, Math.min(Math.round(top), meta.height - 10));
            width = Math.max(10, Math.min(Math.round(width || (meta.width - left)), meta.width - left));
            height = Math.max(10, Math.min(Math.round(height || (meta.height - top)), meta.height - top));

            currentBuffer = await sharp(currentBuffer)
                .extract({ left, top, width, height })
                .toBuffer();
        } else if (action === 'resize' && op.resize) {
            const { width, height, fit = 'cover' } = op.resize;
            const resizeOpts = { fit };
            if (width) resizeOpts.width = Math.round(width);
            if (height) resizeOpts.height = Math.round(height);

            currentBuffer = await sharp(currentBuffer)
                .resize(resizeOpts)
                .toBuffer();
        } else if (action === 'rotate') {
            const angle = Number(op.rotate || op.angle || 90);
            currentBuffer = await sharp(currentBuffer)
                .rotate(angle)
                .toBuffer();
        } else if (action === 'flip') {
            // Flip vertikal (atas-bawah)
            currentBuffer = await sharp(currentBuffer)
                .flip()
                .toBuffer();
        } else if (action === 'flop') {
            // Flop horizontal (cermin kiri-kanan)
            currentBuffer = await sharp(currentBuffer)
                .flop()
                .toBuffer();
        } else if (action === 'filter' && op.filter) {
            const filterType = (op.filter.type || '').toLowerCase();
            const val = Number(op.filter.value);

            let s = sharp(currentBuffer);
            if (filterType === 'grayscale' || filterType === 'greyscale' || filterType === 'bw') {
                s = s.grayscale();
            } else if (filterType === 'blur') {
                const sigma = !isNaN(val) && val > 0 ? Math.min(50, val) : 5;
                s = s.blur(sigma);
            } else if (filterType === 'brightness') {
                const brightness = !isNaN(val) && val > 0 ? val : 1.2;
                s = s.modulate({ brightness });
            } else if (filterType === 'contrast') {
                const contrast = !isNaN(val) && val > 0 ? val : 1.5;
                s = s.linear(contrast, -(128 * contrast) + 128);
            } else if (filterType === 'invert' || filterType === 'negate') {
                s = s.negate();
            } else if (filterType === 'tint') {
                const tintColor = op.filter.color || '#ff8800';
                s = s.tint(tintColor);
            }

            currentBuffer = await s.toBuffer();
        } else if (action === 'burik' || action === 'deepfry') {
            const level = op.burikLevel || op.level || 'sedang';
            currentBuffer = await applyDeepfry(currentBuffer, level);
        } else if (action === 'addtext' || action === 'text') {
            const textOpts = op.addText || op.textOptions || op;
            currentBuffer = await overlayTextOnImage(currentBuffer, textOpts);
        }
    }

    return currentBuffer;
}
