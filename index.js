import { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from 'baileys';
import chalk from 'chalk';
import pino from 'pino';
import config from './config.js';
import sequelize from './databases/connector.js';
import qrcode from 'qrcode-terminal';
import botHandler from './middlewares/handler.js';
import { extractMessageData } from './libs/adapter/messageAdapter.js';
import { logMessage } from './libs/console.js';
import fs from 'fs';
import { startCronJobs } from './libs/cronjob.js';
import Group from './databases/orm/Group.js';
import { setGroupMetadata } from './libs/groupCache.js';
import { cacheMessage, getCachedMessage } from './libs/messageCache.js';
import Setting from './databases/orm/Setting.js';


// Pastikan inisialisasi database hanya berjalan sekali di luar loop agar tidak memanggil berkali-kali saat reconnect
const startTime = Math.floor(Date.now() / 1000);
let isDbConnected = false;

/**
 * Sinkronisasi semua grup yang diikuti bot ke database secara otomatis.
 * Menggunakan groupFetchAllParticipating untuk menghindari spam request (rate limit).
 */
async function syncGroups(sock) {
    try {
        console.log('⏳ Sedang menyinkronkan data grup ke database...');
        const groups = await sock.groupFetchAllParticipating();
        const groupJids = Object.keys(groups);

        // Populasikan cache segera agar middleware bisa langsung menggunakan data yang ada
        for (const jid of groupJids) {
            setGroupMetadata(jid, groups[jid]);
        }

        let newGroups = 0;
        let updatedGroups = 0;

        for (const jid of groupJids) {
            const groupData = groups[jid];
            const [group, created] = await Group.findOrCreate({
                where: { jid: jid },
                defaults: {
                    name: groupData.subject,
                    is_welcome: false,
                    is_ban: false
                }
            });

            if (created) {
                newGroups++;
            } else if (group.name !== groupData.subject) {
                await group.update({ name: groupData.subject });
                updatedGroups++;
            }
        }

        if (newGroups > 0 || updatedGroups > 0) {
            console.log(`✅ Sinkronisasi grup selesai! (${newGroups} baru, ${updatedGroups} diperbarui)`);
        } else {
            console.log('✅ Data grup sudah sesuai dengan database.');
        }
    } catch (e) {
        console.error('❌ Gagal sinkronisasi grup:', e.message);
    }
}

async function connectToWhatsApp() {
    // Mengecek dan melakukan sinkronisasi database (Auto Migrate layaknya Laravel)
    if (!isDbConnected) {
        try {
            await sequelize.authenticate();
            console.log('✅ Database terhubung!');

            await sequelize.sync({ alter: true });
            console.log('✅ Database berhasil di-synchronize (Migrations selesai).');

            // Inisialisasi Setting default jika belum ada
            await Setting.findOrCreate({
                where: { id: 1 },
                defaults: { is_public: true, is_register: true, is_gconly: false, is_autogpt: false, is_anticall: false }
            });

            isDbConnected = true;


            // Inisialisasi jadwal Cron (Reset limit harian dll)
            startCronJobs();
        } catch (error) {
            console.error('❌ Gagal menghubungkan ke database:', error.message);
            return;
        }
    }

    // Fetch versi WA Web terlangsung dari sw.js web.whatsapp.com (fix 405, lihat issue Baileys #2943:
    // fetchLatestBaileysVersion() hanya membaca konstanta repo yang bisa ditolak WA).
    let waVersion = undefined;
    let isLatest = false;
    try {
        const res = await fetch('https://web.whatsapp.com/sw.js', {
            headers: {
                'sec-fetch-site': 'none',
                'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
            }
        });
        if (res.ok) {
            const src = await res.text();
            const m = src.match(/client_revision[\\":]+(\d+)/);
            if (m?.[1]) {
                waVersion = [2, 3000, parseInt(m[1], 10)];
                isLatest = true;
            }
        }
    } catch (err) {
        console.error('Failed to fetch WA Web version from sw.js:', err.message);
    }
    if (!waVersion) {
        // fallback ke fetchLatestBaileysVersion (konstanta repo)
        const fb = await fetchLatestBaileysVersion().catch(err => {
            console.error('Failed to fetch latest Baileys version:', err);
            return { version: undefined, isLatest: false };
        });
        waVersion = fb.version;
        isLatest = fb.isLatest;
    }

    if (waVersion) {
        const verStr = waVersion.join('.');
        console.log(chalk.cyan(`Using WhatsApp Web version: v${verStr} (${isLatest ? 'latest' : 'not latest'})`));
    }

    // Konfigurasi Session
    const { state, saveCreds } = await useMultiFileAuthState('sessions');

    // Koneksi Baileys
    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        version: waVersion,
        // browser: Browsers.android('13'),
        browser: ["macOS", "Safari", "20.0.00"],
        printQRInTerminal: false,
        markOnlineOnConnect: true,
        keepAliveIntervalMs: 30000,
        connectTimeoutMs: 60000,
        retryRequestDelayMs: 5000,
        maxMsgRetryCount: 5,
        generateHighQualityLinkPreview: true,
        syncFullHistory: false,
        getMessage: async (key) => getCachedMessage(key?.id)?.message || undefined,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        // Menampilkan QR
        if (qr) {
            console.log('\nScan QR Code ini menggunakan WhatsApp Anda:');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const reason = lastDisconnect.error?.output?.statusCode;
            console.log(`Koneksi terputus. Alasan: ${reason}`);

            if (reason === DisconnectReason.loggedOut) {
                console.log('Sesi telah kedaluwarsa atau dilogout. Menghapus session...');
                if (fs.existsSync('sessions')) {
                    fs.rmSync('sessions', { recursive: true, force: true });
                }
                setTimeout(connectToWhatsApp, 2000);
            } else {
                console.log('Mencoba menyambungkan kembali...');
                setTimeout(connectToWhatsApp, 2000);
            }
        } else if (connection === 'open') {
            console.log('✅ Bot berhasil terhubung ke WhatsApp! Sedang menyinkronkan data...');

            // Tunggu sinkronisasi awal maksimal 3 detik agar cache terisi sebelum melayani pesan
            const syncPromise = syncGroups(sock);
            await Promise.race([
                syncPromise,
                new Promise(resolve => setTimeout(resolve, 3000))
            ]);

            console.log('✅ Bot siap digunakan!');
        }
    });

    // Event Handler Pesan Masuk via Middleware
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        // 'notify' = pesan baru saat online, 'append' = pesan offline yang baru masuk setelah bot reconnect
        if (type !== 'notify' && type !== 'append') return;

        for (const m of messages) {
            if (!m.message) continue;

            // Simpan pesan ke cache agar media yang di-strip saat reply (seperti view-once) tetap bisa diproses
            cacheMessage(m);

            // Abaikan pesan yang dikirim sebelum bot dinyalakan (menghindari spam command offline)
            const msgTime = m.messageTimestamp ? (typeof m.messageTimestamp === 'number' ? m.messageTimestamp : Number(m.messageTimestamp)) : 0;
            if (msgTime < startTime - 15) continue;

            // Abaikan pesan sistem/dummy messageContextInfo atau senderKeyDistributionMessage agar tidak membebani log
            const msgData = extractMessageData(m, sock);

            // Abaikan pesan sistem/metadata/protokol agar tidak mengganggu log dan eksekusi
            const protocolTypes = ['messageContextInfo', 'senderKeyDistributionMessage', 'protocolMessage', 'peerDataOperationRequestMessage'];
            if (protocolTypes.includes(msgData.messageType)) continue;

            // Jika pesan berasal dari bot sendiri (balasan atau owner ngetik dari nomor bot)
            if (m.key.fromMe) {
                logMessage(sock, msgData);

                // Jika bot ngetik command sendiri, biarkan lanjut ke handler
                if (!msgData.commandName) continue;
            } else {
                logMessage(sock, msgData);
            }

            // FORWARD DM ke owner: forward pesan pribadi non-command ke owner agar owner tahu siapa yang chat bot
            if (!m.key.fromMe && !msgData.isGroup && !msgData.commandName && config.OWNER_NUMBER) {
                try {
                    const ownerNum = config.OWNER_NUMBER.replace(/[^0-9]/g, '');
                    const ownerJid = ownerNum + '@s.whatsapp.net';
                    const senderNumber = (msgData.senderJid || '').split('@')[0];
                    const isOwner = msgData.senderJid && ownerNum && (senderNumber === ownerNum || msgData.senderJid.includes(ownerNum));

                    // Jangan forward status broadcast & pesan dari owner sendiri
                    if (!isOwner && msgData.remoteJid !== 'status@broadcast') {
                        const content = msgData.messageContent || `[Media: ${msgData.messageType}]`;
                        const fwdText = `📩 *DM dari ${msgData.pushName || 'Tanpa Nama'}* (${senderNumber})\n\n${content}`;
                        sock.sendMessage(ownerJid, { text: fwdText }).catch(() => {});
                    }
                } catch (fwdErr) {
                    console.error('Forward DM to owner error:', fwdErr.message);
                }
            }

            // Limpahkan pesan masuk ke handler secara paralel agar tidak saling menunggu (non-blocking)
            botHandler(sock, m, msgData).catch(err => console.error('Handler Error:', err));
        }
    });

    // Deteksi Grup Baru secara Real-time
    sock.ev.on('groups.upsert', async (groups) => {
        for (const group of groups) {
            try {
                const [record, created] = await Group.findOrCreate({
                    where: { jid: group.id },
                    defaults: {
                        name: group.subject,
                        is_welcome: false,
                        is_ban: false
                    }
                });
                if (created) {
                    console.log(`✨ Terdeteksi masuk ke grup baru: ${group.subject} (${group.id}) - Berhasil didaftarkan ke database.`);
                }

                // Update Cache Metadata
                const metadata = await sock.groupMetadata(group.id);
                setGroupMetadata(group.id, metadata);
            } catch (e) {
                console.error('❌ Gagal mendaftarkan grup baru dari upsert:', e.message);
            }
        }
    });

    sock.ev.on('group-participants.update', async (update) => {
        const { plugins } = await import('./libs/hot-reload.js');
        for (const plugin of plugins) {
            if (plugin.onParticipantsUpdate) {
                await plugin.onParticipantsUpdate(sock, update);
            }
        }
    });

    // Event Handler Panggilan Masuk (Anti-Call)
    sock.ev.on('call', async (calls) => {
        const { plugins } = await import('./libs/hot-reload.js');
        for (const plugin of plugins) {
            if (plugin.onCall) {
                await plugin.onCall(sock, calls);
            }
        }
    });
}

connectToWhatsApp();