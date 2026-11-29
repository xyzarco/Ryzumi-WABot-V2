import { createCanvas, loadImage, GlobalFonts, Path2D } from '@napi-rs/canvas';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Registrasi Font Resmi Project (SF Pro Display / Apple San Francisco)
const fontBoldPath = path.join(__dirname, '../assets/fonts/SF-Pro-Display-Bold.ttf');
const fontRegPath = path.join(__dirname, '../assets/fonts/SF-Pro-Regular.ttf');

if (fs.existsSync(fontBoldPath)) {
    try { GlobalFonts.registerFromPath(fontBoldPath); } catch (e) {}
    try { GlobalFonts.registerFromPath(fontBoldPath, 'SF Pro Display'); } catch (e) {}
    try { GlobalFonts.registerFromPath(fontBoldPath, 'SF Pro'); } catch (e) {}
    try { GlobalFonts.registerFromPath(fontBoldPath, 'NSTFontBold'); } catch (e) {}
}
if (fs.existsSync(fontRegPath)) {
    try { GlobalFonts.registerFromPath(fontRegPath); } catch (e) {}
    try { GlobalFonts.registerFromPath(fontRegPath, 'SF Pro'); } catch (e) {}
    try { GlobalFonts.registerFromPath(fontRegPath, 'NSTFont'); } catch (e) {}
}

const FONT_FAMILY_BOLD = '"SF Pro Display", "SF Pro", "SFProDisplay-Bold", "NSTFontBold", sans-serif';
const FONT_FAMILY_REG = '"SF Pro", "SF Pro Display", "NSTFont", sans-serif';

// Folder Aset Ikon Kustom Gambar (opsional jika user menaruh PNG/JPG)
const ICONS_DIR = path.join(__dirname, '../assets/images/icons');
const iconCache = new Map();

/**
 * Cek dan muat file gambar ikon kustom jika ada di folder assets/images/icons/
 */
async function getCustomIcon(name) {
    if (iconCache.has(name)) return iconCache.get(name);
    if (!fs.existsSync(ICONS_DIR)) return null;

    try {
        const files = fs.readdirSync(ICONS_DIR);
        const altNames = {
            ig: ['ig', 'instagram'],
            wa: ['wa', 'whatsapp'],
            tiktok: ['tiktok', 'tt'],
            apple: ['apple', 'ios', 'iphone'],
            android: ['android', 'droid', 'google', 'samsung'],
            chip: ['chip', 'storage', 'rom', 'cpu'],
            battery: ['battery', 'baterai', 'bh'],
            shield: ['shield', 'garansi', 'warranty']
        };

        const targetList = altNames[name] || [name];
        const extensions = ['png', 'webp', 'svg', 'jpeg', 'jpg'];

        const matched = files.find(f => {
            const lower = f.toLowerCase();
            return targetList.some(target => {
                return extensions.some(ext => 
                    lower === `${target}.${ext}` || 
                    lower === `icon_${target}.${ext}` || 
                    lower === `icon-${target}.${ext}`
                );
            });
        });

        if (matched) {
            const img = await loadImage(path.join(ICONS_DIR, matched));
            iconCache.set(name, img);
            return img;
        }
    } catch (e) {
        console.error(`[NST Generator] Gagal membaca ikon kustom '${name}':`, e.message);
    }
    return null;
}

// -------------------------------------------------------------
// SVG PATHS (VIEWBOX 0 0 32 32 UNTUK FOOTER, VIEWBOX 0 0 24 24 UNTUK APPLE)
// -------------------------------------------------------------
const PATH_INSTAGRAM = new Path2D("M10.202,2.098c-1.49,.07-2.507,.308-3.396,.657-.92,.359-1.7,.84-2.477,1.619-.776,.779-1.254,1.56-1.61,2.481-.345,.891-.578,1.909-.644,3.4-.066,1.49-.08,1.97-.073,5.771s.024,4.278,.096,5.772c.071,1.489,.308,2.506,.657,3.396,.359,.92,.84,1.7,1.619,2.477,.779,.776,1.559,1.253,2.483,1.61,.89,.344,1.909,.579,3.399,.644,1.49,.065,1.97,.08,5.771,.073,3.801-.007,4.279-.024,5.773-.095s2.505-.309,3.395-.657c.92-.36,1.701-.84,2.477-1.62s1.254-1.561,1.609-2.483c.345-.89,.579-1.909,.644-3.398,.065-1.494,.081-1.971,.073-5.773s-.024-4.278-.095-5.771-.308-2.507-.657-3.397c-.36-.92-.84-1.7-1.619-2.477s-1.561-1.254-2.483-1.609c-.891-.345-1.909-.58-3.399-.644s-1.97-.081-5.772-.074-4.278,.024-5.771,.096m.164,25.309c-1.365-.059-2.106-.286-2.6-.476-.654-.252-1.12-.557-1.612-1.044s-.795-.955-1.05-1.608c-.192-.494-.423-1.234-.487-2.599-.069-1.475-.084-1.918-.092-5.656s.006-4.18,.071-5.656c.058-1.364,.286-2.106,.476-2.6,.252-.655,.556-1.12,1.044-1.612s.955-.795,1.608-1.05c.493-.193,1.234-.422,2.598-.487,1.476-.07,1.919-.084,5.656-.092,3.737-.008,4.181,.006,5.658,.071,1.364,.059,2.106,.285,2.599,.476,.654,.252,1.12,.555,1.612,1.044s.795,.954,1.051,1.609c.193,.492,.422,1.232,.486,2.597,.07,1.476,.086,1.919,.093,5.656,.007,3.737-.006,4.181-.071,5.656-.06,1.365-.286,2.106-.476,2.601-.252,.654-.556,1.12-1.045,1.612s-.955,.795-1.608,1.05c-.493,.192-1.234,.422-2.597,.487-1.476,.069-1.919,.084-5.657,.092s-4.18-.007-5.656-.071M21.779,8.517c.002,.928,.755,1.679,1.683,1.677s1.679-.755,1.677-1.683c-.002-.928-.755-1.679-1.683-1.677,0,0,0,0,0,0-.928,.002-1.678,.755-1.677,1.683m-12.967,7.496c.008,3.97,3.232,7.182,7.202,7.174s7.183-3.232,7.176-7.202c-.008-3.97-3.233-7.183-7.203-7.175s-7.182,3.233-7.174,7.203m2.522-.005c-.005-2.577,2.08-4.671,4.658-4.676,2.577-.005,4.671,2.08,4.676,4.658,.005,2.577-2.08,4.671-4.658,4.676-2.577,.005-4.671-2.079-4.676-4.656h0");

const PATH_WHATSAPP = new Path2D("M25.873,6.069c-2.619-2.623-6.103-4.067-9.814-4.069C8.411,2,2.186,8.224,2.184,15.874c-.001,2.446,.638,4.833,1.852,6.936l-1.969,7.19,7.355-1.929c2.026,1.106,4.308,1.688,6.63,1.689h.006c7.647,0,13.872-6.224,13.874-13.874,.001-3.708-1.44-7.193-4.06-9.815h0Zm-9.814,21.347h-.005c-2.069,0-4.099-.557-5.87-1.607l-.421-.25-4.365,1.145,1.165-4.256-.274-.436c-1.154-1.836-1.764-3.958-1.763-6.137,.003-6.358,5.176-11.531,11.537-11.531,3.08,.001,5.975,1.202,8.153,3.382,2.177,2.179,3.376,5.077,3.374,8.158-.003,6.359-5.176,11.532-11.532,11.532h0Zm6.325-8.636c-.347-.174-2.051-1.012-2.369-1.128-.318-.116-.549-.174-.78,.174-.231,.347-.895,1.128-1.098,1.359-.202,.232-.405,.26-.751,.086-.347-.174-1.464-.54-2.788-1.72-1.03-.919-1.726-2.054-1.929-2.402-.202-.347-.021-.535,.152-.707,.156-.156,.347-.405,.52-.607,.174-.202,.231-.347,.347-.578,.116-.232,.058-.434-.029-.607-.087-.174-.78-1.88-1.069-2.574-.281-.676-.567-.584-.78-.595-.202-.01-.433-.012-.665-.012s-.607,.086-.925,.434c-.318,.347-1.213,1.186-1.213,2.892s1.242,3.355,1.416,3.587c.174,.232,2.445,3.733,5.922,5.235,.827,.357,1.473,.571,1.977,.73,.83,.264,1.586,.227,2.183,.138,.666-.1,2.051-.839,2.34-1.649,.289-.81,.289-1.504,.202-1.649s-.318-.232-.665-.405h0Z");

const PATH_TIKTOK = new Path2D("M24.562,7.613c-1.508-.983-2.597-2.557-2.936-4.391-.073-.396-.114-.804-.114-1.221h-4.814l-.008,19.292c-.081,2.16-1.859,3.894-4.039,3.894-.677,0-1.315-.169-1.877-.465-1.288-.678-2.169-2.028-2.169-3.582,0-2.231,1.815-4.047,4.046-4.047,.417,0,.816,.069,1.194,.187v-4.914c-.391-.053-.788-.087-1.194-.087-4.886,0-8.86,3.975-8.86,8.86,0,2.998,1.498,5.65,3.783,7.254,1.439,1.01,3.19,1.606,5.078,1.606,4.886,0,8.86-3.975,8.86-8.86V11.357c1.888,1.355,4.201,2.154,6.697,2.154v-4.814c-1.345,0-2.597-.4-3.647-1.085Z");

const PATH_APPLE = new Path2D(
    "M19.61,4.808c1.035-1.294,1.737-3.032,1.552-4.808-1.515,.075-3.363,.999-4.433,2.295-.961,1.109-1.811,2.92-1.59,4.621,1.7,.147,3.399-.85,4.471-2.108 " +
    "M21.143,7.248c-2.469-.147-4.569,1.401-5.748,1.401s-2.986-1.327-4.939-1.292c-2.542,.037-4.901,1.475-6.191,3.761-2.653,4.573-.7,11.357,1.88,15.081,1.253,1.843,2.763,3.872,4.753,3.799,1.88-.074,2.617-1.217,4.902-1.217s2.947,1.217,4.937,1.18c2.064-.037,3.354-1.844,4.607-3.688,1.437-2.101,2.026-4.129,2.063-4.24-.037-.037-3.98-1.549-4.016-6.084-.037-3.797,3.095-5.603,3.243-5.716-1.769-2.616-4.533-2.911-5.491-2.985"
);

const PATH_SHIELD = new Path2D(
    "M9.305,1.848l5.25,1.68c.414,.133,.695,.518,.695,.952v6.52c0,3.03-4.684,4.748-5.942,5.155-.203,.066-.413,.066-.616,0-1.258-.407-5.942-2.125-5.942-5.155V4.48c0-.435,.281-.82,.695-.952l5.25-1.68c.198-.063,.411-.063,.61,0Z " +
    "M6.497,9.75 L8.106,11.25 L11.503,6.75"
);

const PATH_ANDROID = new Path2D(
    "M23.364,18.448c-.736,0-1.333-.595-1.333-1.33,0-.735,.596-1.33,1.332-1.331s1.333,.595,1.333,1.33c0,.734-.597,1.33-1.332,1.331m-14.728,0c-.736,0-1.333-.595-1.333-1.33s.596-1.33,1.332-1.331c.736,0,1.333,.595,1.333,1.33,0,.734-.597,1.33-1.332,1.331m15.206-8.013l2.663-4.605c.153-.265,.063-.603-.202-.756-.265-.153-.604-.062-.757,.202h0l-2.697,4.663c-2.062-.94-4.378-1.463-6.849-1.463s-4.787,.524-6.849,1.463l-2.696-4.663c-.153-.265-.492-.355-.757-.203-.265,.153-.356,.491-.203,.756h0l2.663,4.605C3.585,12.918,.458,17.54,0,23H32c-.458-5.46-3.585-10.082-8.158-12.565"
);

/**
 * Helper menggambar Path2D SVG dengan skala 32x32 dan fill rule evenodd yang benar
 */
function drawSvgPath(ctx, pathObj, x, y, size, color = '#FFFFFF') {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 32;
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.fill(pathObj, 'evenodd');
    ctx.restore();
}

function drawInstagramIcon(ctx, x, y, size, color = '#FFFFFF') {
    drawSvgPath(ctx, PATH_INSTAGRAM, x, y, size, color);
}

function drawWhatsappIcon(ctx, x, y, size, color = '#FFFFFF') {
    drawSvgPath(ctx, PATH_WHATSAPP, x, y, size, color);
}

function drawTiktokIcon(ctx, x, y, size, color = '#FFFFFF') {
    drawSvgPath(ctx, PATH_TIKTOK, x, y, size, color);
}

/**
 * Helper menggambar rounded rectangle dengan ARC SEJATI (Mencegah bevel/sudut terpotong aneh)
 */
function drawRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.arc(x + width - r, y + r, r, -Math.PI / 2, 0);
    ctx.lineTo(x + width, y + height - r);
    ctx.arc(x + width - r, y + height - r, r, 0, Math.PI / 2);
    ctx.lineTo(x + r, y + height);
    ctx.arc(x + r, y + height - r, r, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 3 * Math.PI / 2);
    ctx.closePath();
}

/**
 * Ikon Vektor Apple (Presisi Tinggi SVG Path 32x32)
 */
function drawAppleIcon(ctx, x, y, size, color = '#000000') {
    drawSvgPath(ctx, PATH_APPLE, x, y, size, color);
}

/**
 * Ikon Vektor Android (Presisi Tinggi SVG Path 32x32)
 */
function drawAndroidIcon(ctx, x, y, size, color = '#000000') {
    drawSvgPath(ctx, PATH_ANDROID, x, y, size, color);
}

/**
 * Ikon Vektor Chipset / RAM / ROM
 */
function drawChipIcon(ctx, x, y, size, color = '#000000') {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 24;
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeRect(5.5, 5.5, 13, 13);
    ctx.strokeRect(8.5, 8.5, 7, 7);

    ctx.beginPath();
    ctx.moveTo(8, 2); ctx.lineTo(8, 5.5);
    ctx.moveTo(12, 2); ctx.lineTo(12, 5.5);
    ctx.moveTo(16, 2); ctx.lineTo(16, 5.5);

    ctx.moveTo(8, 18.5); ctx.lineTo(8, 22);
    ctx.moveTo(12, 18.5); ctx.lineTo(12, 22);
    ctx.moveTo(16, 18.5); ctx.lineTo(16, 22);

    ctx.moveTo(2, 8); ctx.lineTo(5.5, 8);
    ctx.moveTo(2, 12); ctx.lineTo(5.5, 12);
    ctx.moveTo(2, 16); ctx.lineTo(5.5, 16);

    ctx.moveTo(18.5, 8); ctx.lineTo(22, 8);
    ctx.moveTo(18.5, 12); ctx.lineTo(22, 12);
    ctx.moveTo(18.5, 16); ctx.lineTo(22, 16);
    ctx.stroke();
    ctx.restore();
}

/**
 * Ikon Vektor Baterai Sesuai Desain SVG (ViewBox 18x18)
 */
function drawBatteryIcon(ctx, x, y, size, color = '#000000') {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 18;
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Tiga garis level baterai di dalam
    ctx.beginPath();
    ctx.moveTo(4.75, 7.25); ctx.lineTo(4.75, 10.75);
    ctx.moveTo(7.5, 7.25);  ctx.lineTo(7.5, 10.75);
    ctx.moveTo(10.25, 7.25); ctx.lineTo(10.25, 10.75);
    ctx.stroke();

    // 2. Bodi baterai rounded (width: 14, height: 9.5, rx: 2)
    drawRoundedRect(ctx, 1.75, 4.25, 14, 9.5, 2);
    ctx.stroke();

    // 3. Kutub baterai kanan (width: 1.5, height: 2.5, filled)
    drawRoundedRect(ctx, 15.75, 7.75, 1.5, 2.5, 0.5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
}

/**
 * Ikon Vektor Perisai Garansi Sesuai Desain SVG (ViewBox 18x18)
 */
function drawShieldIcon(ctx, x, y, size, color = '#000000') {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 18;
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(PATH_SHIELD);
    ctx.restore();
}

/**
 * Logo Badge Lingkaran Toko di Kiri Atas
 */
async function drawStoreLogoBadge(ctx, x, y, size, storeName = 'nst_ore7', customLogoPath = null, deviceBrand = 'apple') {
    const radius = size / 2;
    const cx = x + radius;
    const cy = y + radius;

    const resolvedLogoPath = customLogoPath || path.join(__dirname, '../assets/images/nst_logo.png');
    if (fs.existsSync(resolvedLogoPath)) {
        try {
            const logoImg = await loadImage(resolvedLogoPath);
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 5;

            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.clip();

            const imgRatio = logoImg.width / logoImg.height;
            let drawW = size;
            let drawH = size;
            let drawX = x;
            let drawY = y;

            if (imgRatio > 1) {
                drawW = size * imgRatio;
                drawX = cx - (drawW / 2);
            } else if (imgRatio < 1) {
                drawH = size / imgRatio;
                drawY = cy - (drawH / 2);
            }

            ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
            ctx.restore();

            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.restore();
            return;
        } catch (e) {
            console.error('[NST Generator] Gagal memuat custom logo:', e.message);
        }
    }

    // Fallback: Default vector logo badge
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = 'transparent';

    ctx.fillStyle = '#0f141c';
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 10, 0, Math.PI * 2);
    ctx.stroke();

    if (deviceBrand === 'android') {
        drawAndroidIcon(ctx, cx - 13, cy - 42, 26, '#FFFFFF');
    } else {
        drawAppleIcon(ctx, cx - 13, cy - 42, 26, '#FFFFFF');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold 22px ${FONT_FAMILY_BOLD}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(storeName, cx, cy + 10);

    ctx.restore();
}

/**
 * Generate Mockup Katalog Gadget ala NST Store
 */
export async function generateNstMockup(imageBuffer, details, options = {}) {
    const {
        model = 'iPhone 13 mini',
        storage = '256 GB',
        battery = null,
        warranty = 'GA Toko 1 Tahun',
        badgeStatus = 'RESMI INDONESIA',
        device = 'auto',
        brand = null
    } = details;

    const {
        ig = 'nst_ore7',
        wa = '6281275417695',
        tiktok = '@nst_ore7',
        storeName = 'nst_ore7',
        watermark = null,
        logoPath = null,
        deviceType = null
    } = options;

    // Deteksi otomatis atau paksa brand perangkat (apple vs android)
    let selectedBrand = (deviceType || brand || device || 'auto').toLowerCase().trim();
    if (selectedBrand === 'auto') {
        if (/iphone|ipad|apple|mac|ios/i.test(model)) {
            selectedBrand = 'apple';
        } else {
            selectedBrand = 'android';
        }
    } else if (selectedBrand.includes('apple') || selectedBrand.includes('ios') || selectedBrand.includes('iphone')) {
        selectedBrand = 'apple';
    } else {
        selectedBrand = 'android';
    }

    const img = await loadImage(imageBuffer);

    const CANVAS_W = 1080;
    const rawH = Math.round(CANVAS_W * (img.height / img.width));
    const CANVAS_H = Math.max(1350, Math.min(1920, rawH));

    const canvas = createCanvas(CANVAS_W, CANVAS_H);
    const ctx = canvas.getContext('2d');
    const blurBleed = 50;

    // 1. Background Foto Produk
    const imgRatio = img.width / img.height;
    const canvasRatio = CANVAS_W / CANVAS_H;
    let sx, sy, sW, sH;

    if (imgRatio > canvasRatio) {
        sH = img.height;
        sW = img.height * canvasRatio;
        sx = (img.width - sW) / 2;
        sy = 0;
    } else {
        sW = img.width;
        sH = img.width / canvasRatio;
        sx = 0;
        sy = (img.height - sH) / 2;
    }

    ctx.drawImage(img, sx, sy, sW, sH, 0, 0, CANVAS_W, CANVAS_H);

    // 2. Watermark Tepat di Tengah-tengah Gambar (Orientasi Normal / Horizontal, Opasitas 60%)
    const wmText = watermark || (ig ? (ig.startsWith('@') ? ig : `@${ig}`) : '@nst_ore7');
    if (wmText) {
        ctx.save();
        ctx.translate(CANVAS_W / 2, CANVAS_H / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 80px ${FONT_FAMILY_BOLD}`;

        // Auto-scale font jika teks watermark panjang agar tetap pas di tengah
        const measuredW = ctx.measureText(wmText).width;
        if (measuredW > CANVAS_W - 120) {
            const scaledSize = Math.floor(80 * ((CANVAS_W - 120) / measuredW));
            ctx.font = `bold ${scaledSize}px ${FONT_FAMILY_BOLD}`;
        }

        ctx.shadowColor = 'rgba(0, 0, 0, 0.40)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.60)';
        ctx.fillText(wmText, 0, 0);

        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.20)';
        ctx.lineWidth = 2.5;
        ctx.strokeText(wmText, 0, 0);

        ctx.restore();
    }

    // 3. Logo Toko Lingkaran (Kiri Atas)
    const logoSize = 145;
    const margin = 44;
    await drawStoreLogoBadge(ctx, margin, margin, logoSize, storeName, logoPath, selectedBrand);

    // 4. Spec Card (Kanan Atas)
    ctx.save();
    ctx.font = `bold 30px ${FONT_FAMILY_BOLD}`;

    // Tentukan nilai baterai: Khusus non-Apple bisa dihilangkan jika tidak diisi atau diisi '-'
    const cleanBattery = battery !== undefined && battery !== null ? String(battery).trim() : '';
    const isBatteryOmitted = !cleanBattery || ['-', '--', 'none', 'null', 'undefined', 'tidak ada', 'kosong', '0', 'no'].includes(cleanBattery.toLowerCase());

    let finalBattery = null;
    if (selectedBrand === 'apple') {
        if (!isBatteryOmitted) {
            finalBattery = cleanBattery;
        } else if (battery === undefined || battery === null || battery === '') {
            finalBattery = '100%';
        }
    } else {
        // Non-Apple: Hanya tampil jika diisi teks baterai yang valid
        if (!isBatteryOmitted) {
            finalBattery = cleanBattery;
        }
    }

    const items = [
        { type: selectedBrand, text: model },
        { type: 'chip', text: storage }
    ];

    if (finalBattery) {
        items.push({ type: 'battery', text: finalBattery });
    }

    if (warranty && String(warranty).trim()) {
        items.push({ type: 'shield', text: String(warranty).trim() });
    }

    let maxTextW = 0;
    for (const it of items) {
        const w = ctx.measureText(it.text).width;
        if (w > maxTextW) maxTextW = w;
    }

    const cardPaddingX = 36;
    const cardPaddingY = 32;
    const iconSize = 38;
    const iconGap = 24;
    const rowGap = 20;
    const rowHeight = 44;

    const cardW = Math.max(390, maxTextW + iconSize + iconGap + (cardPaddingX * 2));
    const cardH = (items.length * rowHeight) + ((items.length - 1) * rowGap) + (cardPaddingY * 2);

    const cardX = CANVAS_W - cardW - margin;
    const cardY = margin;
    const cardRadius = 30;

    // --- A. Shadow di Belakang Card ---
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();
    ctx.restore();

    // --- B. Backdrop Blur untuk Card Detail Ponsel ---
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.clip();

    ctx.filter = 'blur(28px)';
    ctx.drawImage(img, sx, sy, sW, sH, -blurBleed, -blurBleed, CANVAS_W + (blurBleed * 2), CANVAS_H + (blurBleed * 2));
    ctx.restore();
    ctx.filter = 'none';

    // --- C. Frosted Glass Tint 50% & Border Halus ---
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.50)';
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.stroke();
    ctx.restore();

    let currentY = cardY + cardPaddingY;
    for (const it of items) {
        const rowCenterY = currentY + (rowHeight / 2);
        const iconX = cardX + cardPaddingX;
        const iconY = rowCenterY - (iconSize / 2);

        const customSpecIcon = await getCustomIcon(it.type);
        if (customSpecIcon) {
            ctx.drawImage(customSpecIcon, iconX, iconY, iconSize, iconSize);
        } else {
            if (it.type === 'apple') {
                drawAppleIcon(ctx, iconX, iconY, iconSize, '#000000');
            } else if (it.type === 'android' || it.type === 'phone') {
                drawAndroidIcon(ctx, iconX, iconY, iconSize, '#000000');
            } else if (it.type === 'chip') {
                drawChipIcon(ctx, iconX, iconY, iconSize, '#000000');
            } else if (it.type === 'battery') {
                drawBatteryIcon(ctx, iconX, iconY, iconSize, '#000000');
            } else if (it.type === 'shield') {
                drawShieldIcon(ctx, iconX, iconY, iconSize, '#000000');
            } else {
                drawAndroidIcon(ctx, iconX, iconY, iconSize, '#000000');
            }
        }

        ctx.fillStyle = '#0a0a0a';
        ctx.font = `bold 30px ${FONT_FAMILY_BOLD}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.text, iconX + iconSize + iconGap, rowCenterY);

        currentY += rowHeight + rowGap;
    }
    ctx.restore();

    // 5. Footer Bar Kontak Media Sosial (Bawah - Flat 70% Opasitas & Uniform Blur Tanpa Gradasi)
    const footerH = 90;
    const footerY = CANVAS_H - footerH;

    // --- A. Efek Backdrop Blur Menyeluruh (Bleeding margin 50px agar blur rata sempurna dari ujung ke ujung) ---
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, footerY, CANVAS_W, footerH);
    ctx.clip();

    ctx.filter = 'blur(25px)';
    ctx.drawImage(img, sx, sy, sW, sH, -blurBleed, -blurBleed, CANVAS_W + (blurBleed * 2), CANVAS_H + (blurBleed * 2));
    ctx.restore();
    ctx.filter = 'none';

    // --- B. Warna Solid Rata 70% Opasitas (Murni Flat, Bebas Gradasi / Garis Batas) ---
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.70)';
    ctx.fillRect(0, footerY, CANVAS_W, footerH);
    ctx.restore();

    const cleanWa = wa.startsWith('62') ? '0' + wa.slice(2) : wa;
    const contacts = [
        { type: 'ig', text: ig.startsWith('@') ? ig : `@${ig}` },
        { type: 'wa', text: cleanWa },
        { type: 'tiktok', text: tiktok.startsWith('@') ? tiktok : `@${tiktok}` }
    ];

    ctx.font = `bold 23px ${FONT_FAMILY_BOLD}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const segmentW = CANVAS_W / contacts.length;
    for (let idx = 0; idx < contacts.length; idx++) {
        const c = contacts[idx];
        const segCenterX = (idx * segmentW) + (segmentW / 2);
        const iconSize = 32;
        const textW = ctx.measureText(c.text).width;
        const totalW = iconSize + 14 + textW;
        const startX = segCenterX - (totalW / 2);
        const iconY = footerY + (footerH / 2) - (iconSize / 2);

        const customSocialIcon = await getCustomIcon(c.type);
        if (customSocialIcon) {
            ctx.drawImage(customSocialIcon, startX, iconY, iconSize, iconSize);
        } else {
            if (c.type === 'ig') drawInstagramIcon(ctx, startX, iconY, iconSize, '#FFFFFF');
            if (c.type === 'wa') drawWhatsappIcon(ctx, startX, iconY, iconSize, '#FFFFFF');
            if (c.type === 'tiktok') drawTiktokIcon(ctx, startX, iconY, iconSize, '#FFFFFF');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(c.text, startX + iconSize + 14, footerY + (footerH / 2));
    }
    ctx.restore();

    // 6. Badge Status Garansi (Kanan Bawah, bentuk kapsul bulat sempurna)
    if (badgeStatus && badgeStatus.trim()) {
        ctx.save();
        const badgeUpper = badgeStatus.toUpperCase().trim();
        ctx.font = `bold 27px ${FONT_FAMILY_BOLD}`;
        const badgeTextW = ctx.measureText(badgeUpper).width;
        const badgePaddingX = 36;
        const badgeH = 62;
        const badgeW = badgeTextW + (badgePaddingX * 2);
        const badgeX = CANVAS_W - badgeW - margin;
        const badgeY = footerY - badgeH - 26;

        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 5;

        // Background Gradasi Monokrom
        const badgeGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY + badgeH);
        badgeGrad.addColorStop(0, '#262626');
        badgeGrad.addColorStop(1, '#0a0a0a');
        ctx.fillStyle = badgeGrad;
        drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
        ctx.fill();

        // Border Halus Putih
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 1.8;
        drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
        ctx.stroke();

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeUpper, badgeX + (badgeW / 2), badgeY + (badgeH / 2) + 1);

        ctx.restore();
    }

    return canvas.toBuffer('image/jpeg', { quality: 95 });
}
