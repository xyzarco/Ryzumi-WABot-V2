import config from '../../config.js';

export default {
    command: ['read', 'rvo', 'viewonce'],
    category: 'tool',
    isRegistered: true,
    description: 'Melihat pesan media yang dikirim satu kali (view-once).',
    async execute(sock, m, msgData, user) {
        if (!msgData.isQuoted) {
            return sock.sendMessage(msgData.remoteJid, { text: config.RYZUMI_MSG_QUOTED }, { quoted: m });
        }

        const { quotedType, quotedMsg, quotedSenderJid } = msgData;

        // Cek jika quoted message berasal dari owner
        const ownerJid = config.OWNER_NUMBER.includes('@') ? config.OWNER_NUMBER : `${config.OWNER_NUMBER}@s.whatsapp.net`;
        const quotedSenderNum = quotedSenderJid?.split(':')[0].split('@')[0];
        const ownerNum = ownerJid.split(':')[0].split('@')[0];

        if (quotedSenderNum === ownerNum) {
            return sock.sendMessage(msgData.remoteJid, {
                text: 'nggak mauuu'
            }, { quoted: m });
        }

        // Cek apakah pengirim media membatasi pemanggil perintah (strictthem)
        if (quotedSenderJid) {
            try {
                const [quotedUser] = await msgData.db.User.findOrCreate({
                    where: { jid: quotedSenderJid },
                    defaults: { is_registered: false }
                });

                let restrictedUsers = [];
                try {
                    restrictedUsers = JSON.parse(quotedUser.strictthem || '[]');
                } catch (e) {
                    restrictedUsers = [];
                }

                if (Array.isArray(restrictedUsers) && restrictedUsers.includes(msgData.senderJid)) {
                    return sock.sendMessage(msgData.remoteJid, {
                        text: 'Aduh gawat! Kakak dibatasi oleh pemilik media untuk membaca media sekali lihat ini.. (｡>﹏<｡)'
                    }, { quoted: m });
                }
            } catch (err) {
                console.error('Failed to check strictthem in read-viewonce:', err);
            }
        }

        if (!/image|video/i.test(quotedType)) {
            return sock.sendMessage(msgData.remoteJid, {
                text: 'Aduuh, pesan yang kakak balas itu bukan gambar atau video lhooo~ (๑>ᴗ<๑)'
            }, { quoted: m });
        }

        try {
            // Gunakan helper downloadMedia dari messageAdapter
            const buffer = await msgData.downloadMedia();
            if (!buffer) throw new Error('Gagal mendownload media kak.. (╥﹏╥)');

            const caption = quotedMsg[quotedType]?.caption || '';
            const mediaObj = quotedType.includes('image') ? { image: buffer } : { video: buffer };

            await sock.sendMessage(msgData.remoteJid, {
                ...mediaObj,
                caption: caption
            }, { quoted: m });
        } catch (error) {
            console.error('RVO Error:', error);
            await sock.sendMessage(msgData.remoteJid, { react: { text: '❌', key: m.key } });
            await sock.sendMessage(msgData.remoteJid, {
                text: `Maafin aku kak, gagal memproses pesan sekali lihatnya: ${error.message}.. (╥﹏╥)`
            }, { quoted: m });
        }
    }
};
