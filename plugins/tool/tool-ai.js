import config from '../../config.js';
import {
    getAvailableModels,
    setActiveModel,
    getActiveModel,
    getActiveVisionModel,
    setActiveVisionModel,
    hasSeparateVisionConfig
} from '../../libs/ai/models.js';
import { clearHistory } from '../../libs/ai/memory.js';
import { processAIChat } from '../../libs/ai/index.js';

// Security: Standard TLS certificate verification enabled

export default {
    command: ['ai', 'openai', 'chatgpt', 'forget', 'aimodel', 'aimodels', 'aivisionmodel', 'aivisionmodels', 'setprofile', 'myprofile', 'profile', 'biodata'],
    category: 'tool',
    isRegistered: true,
    limit: 1,
    description: 'Bertanya sesuatu kepada Kino AI dengan memori chat berkelanjutan, akses internet, dan kemampuan menggunakan berbagai fitur bot.',
    async execute(sock, m, msgData, user, group) {

        // ─── AIMODELS: Lihat daftar model teks & status vision ───
        if (msgData.commandName === 'aimodels') {
            if (!user.isOwner) return msgData.reply('Gomenne kak! (｡T ω T｡) Perintah ini cuma bisa dipakai sama Owner aja..');
            await msgData.react('⏳');
            const models = await getAvailableModels('text');
            if (!models) { await msgData.react('❌'); return msgData.reply('Gagal mengambil daftar model teks dari API server..'); }
            const currentModel = getActiveModel();
            const currentVisionModel = getActiveVisionModel();
            const isSeparateVision = hasSeparateVisionConfig();
            const modelList = models.map((id, i) => `${i + 1}. ${id}${id === currentModel ? ' ✅ (aktif)' : ''}`).join('\n');
            await msgData.react('✅');
            return msgData.reply(
                `*Daftar Model Teks AI yang Tersedia:*\n\n${modelList}\n\n` +
                `*Model Teks Aktif:* ${currentModel}\n` +
                `*Model Vision Aktif:* ${currentVisionModel} ${isSeparateVision ? '(API Terpisah)' : '(Fallback Teks)'}\n\n` +
                `• Gunakan *.aimodel <nama_model>* untuk mengganti model teks.\n` +
                `• Gunakan *.aivisionmodels* untuk melihat daftar model vision.\n` +
                `• Gunakan *.aivisionmodel <nama_model>* untuk mengganti model vision.`
            );
        }

        // ─── AIMODEL: Ganti model teks ───
        if (msgData.commandName === 'aimodel') {
            if (!user.isOwner) return msgData.reply('Gomenne kak! (｡T ω T｡) Perintah ini cuma bisa dipakai sama Owner aja..');
            const targetModel = msgData.args.join(' ').trim();
            if (!targetModel) {
                const currentModel = getActiveModel();
                return msgData.reply(`*Model AI Aktif Saat Ini:* ${currentModel}\n\nGunakan *.aimodels* untuk melihat daftar model.\nGunakan *.aimodel <nama_model>* untuk mengganti model.`);
            }
            await msgData.react('⏳');
            const models = await getAvailableModels('text');
            if (models && !models.includes(targetModel)) {
                await msgData.react('❌');
                return msgData.reply(`Model *${targetModel}* tidak ditemukan di server.\n\nKetik *.aimodels* untuk melihat daftar model.`);
            }
            setActiveModel(targetModel);
            await msgData.react('✅');
            return msgData.reply(`✅ Model AI (Teks) berhasil diganti ke *${targetModel}*!\nSemua obrolan berikutnya akan menggunakan model ini.`);
        }

        // ─── AIVISIONMODELS: Lihat daftar model vision ───
        if (msgData.commandName === 'aivisionmodels') {
            if (!user.isOwner) return msgData.reply('Gomenne kak! (｡T ω T｡) Perintah ini cuma bisa dipakai sama Owner aja..');
            await msgData.react('⏳');
            const models = await getAvailableModels('vision');
            if (!models) { await msgData.react('❌'); return msgData.reply('Gagal mengambil daftar model vision dari API server..'); }
            const currentVisionModel = getActiveVisionModel();
            const modelList = models.map((id, i) => `${i + 1}. ${id}${id === currentVisionModel ? ' ✅ (aktif)' : ''}`).join('\n');
            await msgData.react('✅');
            return msgData.reply(
                `*Daftar Model Vision AI yang Tersedia:*\n\n${modelList}\n\n` +
                `*Model Vision Aktif Saat Ini:* ${currentVisionModel}\n\n` +
                `Gunakan *.aivisionmodel <nama_model>* untuk mengganti model vision.`
            );
        }

        // ─── AIVISIONMODEL: Ganti model vision ───
        if (msgData.commandName === 'aivisionmodel') {
            if (!user.isOwner) return msgData.reply('Gomenne kak! (｡T ω T｡) Perintah ini cuma bisa dipakai sama Owner aja..');
            const targetModel = msgData.args.join(' ').trim();
            if (!targetModel) {
                const currentVisionModel = getActiveVisionModel();
                return msgData.reply(
                    `*Model Vision AI Aktif Saat Ini:* ${currentVisionModel}\n\n` +
                    `Gunakan *.aivisionmodels* untuk melihat daftar model vision.\n` +
                    `Gunakan *.aivisionmodel <nama_model>* untuk mengganti model vision.`
                );
            }
            await msgData.react('⏳');
            const models = await getAvailableModels('vision');
            if (models && !models.includes(targetModel)) {
                await msgData.react('❌');
                return msgData.reply(`Model vision *${targetModel}* tidak ditemukan di server API vision.\n\nKetik *.aivisionmodels* untuk melihat daftar model vision.`);
            }
            setActiveVisionModel(targetModel);
            await msgData.react('✅');
            return msgData.reply(`✅ Model Vision AI berhasil diganti ke *${targetModel}*!\nSemua analisis gambar berikutnya akan menggunakan model ini.`);
        }

        // ─── FORGET: Reset memori ───
        if (msgData.commandName === 'forget') {
            if (!user.isOwner) return msgData.reply('Gomenne kak! (｡T ω T｡) Perintah ini rahasia dan cuma bisa dipakai sama Owner kesayangan Kino aja.. (´･ᴗ･ ` )');
            clearHistory(msgData.remoteJid);
            return msgData.reply('Konteks obrolan di chatroom ini berhasil dihapus yaa kak! (˶˃ ᵕ ˂˶)\nSekarang kita bisa mulai obrolan baru lagi dari awal~');
        }

        // ─── SETPROFILE / BIODATA (dengan argumen): Atur biodata ───
        if (msgData.commandName === 'setprofile' || (msgData.commandName === 'biodata' && msgData.args.length > 0)) {
            const bioText = msgData.args.join(' ').trim();
            if (!bioText) {
                return msgData.reply('Kakak manis~ Silakan ketik perintahnya diikuti dengan biodata/profil kakak yaa.\n\nContoh:\n*.setprofile Saya adalah mahasiswa Informatika yang hobi bermain catur.*\n\nAtau gunakan *.setprofile clear* untuk menghapus biodata.');
            }
            if (bioText.toLowerCase() === 'clear') {
                await user.update({ profile_bio: null });
                return msgData.reply('Bio/Profil kakak berhasil dihapus dari database! Kino tidak akan mengingat profil kakak lagi (｡╯︵╰｡)');
            }
            await user.update({ profile_bio: bioText });
            return msgData.reply('Keren! Bio/Profil kakak berhasil disimpan (˶˃ ᵕ ˂˶)\nKino akan selalu mengingat fakta ini saat kita mengobrol~');
        }

        // ─── MYPROFILE / PROFILE / BIODATA (tanpa argumen): Tampilkan biodata ───
        if (msgData.commandName === 'myprofile' || msgData.commandName === 'profile' || msgData.commandName === 'biodata') {
            const currentBio = user.profile_bio || '(Belum diatur. Gunakan *.setprofile <text>* untuk mengatur)';
            const userStatus = user.is_premium ? 'Premium 🌟' : 'Biasa (Free)';
            const limitInfo = user.limit !== null ? `${user.limit}` : 'Tak Terbatas';
            const senderNumber = msgData.senderJid.split('@')[0];
            return msgData.reply(
                `✨ *PROFIL PENGGUNA KINO AI* ✨\n\n` +
                `👤 *Nama:* ${msgData.pushName || 'Tidak diketahui'}\n` +
                `🆔 *ID/No:* ${senderNumber}\n` +
                `🌟 *Status:* ${userStatus}\n` +
                `⏳ *Sisa Limit:* ${limitInfo}\n\n` +
                `📄 *Bio/Fakta untuk Kino:* \n"${currentBio}"`
            );
        }

        // ─── Main AI chat (agentic loop, tools, vision, memory, responses) ───
        // All heavy logic lives in libs/ai/* for maintainability
        await processAIChat(sock, m, msgData, user, group);
    }
};
