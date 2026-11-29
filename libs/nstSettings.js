import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import config from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SETTINGS_FILE = path.join(__dirname, '../databases/nst_settings.json');

// Pengaturan Default Awal
const DEFAULT_SETTINGS = {
    name: config.NST_STORE_NAME || 'nst_ore7',
    ig: config.NST_IG || 'nst_ore7',
    wa: config.NST_WA || '6281275417695',
    tiktok: config.NST_TIKTOK || '@nst_ore7',
    status: 'RESMI INDONESIA',
    watermark: '',
    device: 'auto'
};

/**
 * Membaca pengaturan aktif (tersimpan di file JSON atau fallback ke default)
 */
export function getNstSettings() {
    try {
        if (fs.existsSync(SETTINGS_FILE)) {
            const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
            const data = JSON.parse(raw);
            delete data.slogan;
            return { ...DEFAULT_SETTINGS, ...data };
        }
    } catch (e) {
        console.error('[NST Settings] Gagal membaca nst_settings.json:', e.message);
    }
    return { ...DEFAULT_SETTINGS };
}

/**
 * Menyimpan atau memperbarui pengaturan
 */
export function updateNstSetting(key, value) {
    const current = getNstSettings();
    const cleanKey = key.toLowerCase().trim();

    let cleanValue = String(value).trim();

    if (cleanKey === 'wa') {
        cleanValue = cleanValue.replace(/[^0-9]/g, '');
        if (cleanValue.startsWith('0')) {
            cleanValue = '62' + cleanValue.slice(1);
        }
    } else if (cleanKey === 'ig') {
        cleanValue = cleanValue.replace(/^@/, '');
    } else if (cleanKey === 'tiktok') {
        if (!cleanValue.startsWith('@')) {
            cleanValue = '@' + cleanValue;
        }
    }

    const fieldMap = {
        wa: 'wa',
        whatsapp: 'wa',
        ig: 'ig',
        instagram: 'ig',
        tiktok: 'tiktok',
        tt: 'tiktok',
        name: 'name',
        nama: 'name',
        toko: 'name',
        status: 'status',
        garansi: 'status',
        watermark: 'watermark',
        wm: 'watermark',
        device: 'device',
        brand: 'device',
        logo: 'device'
    };

    const targetField = fieldMap[cleanKey];
    if (!targetField) {
        throw new Error(`Field '${key}' tidak dikenali! Pilihan field: wa, ig, tiktok, name, status, watermark, device.`);
    }

    current[targetField] = cleanValue;

    try {
        const dir = path.dirname(SETTINGS_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2), 'utf8');
        return { success: true, field: targetField, value: cleanValue, settings: current };
    } catch (e) {
        throw new Error(`Gagal menyimpan file pengaturan: ${e.message}`);
    }
}

/**
 * Reset pengaturan kembali ke bawaan sistem
 */
export function resetNstSettings() {
    try {
        if (fs.existsSync(SETTINGS_FILE)) {
            fs.unlinkSync(SETTINGS_FILE);
        }
        return { success: true, settings: { ...DEFAULT_SETTINGS } };
    } catch (e) {
        throw new Error(`Gagal mereset pengaturan: ${e.message}`);
    }
}
