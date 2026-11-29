import { getHistorySize, MAX_MEMORY_LIMIT } from '../../libs/ai/memory.js';

export default {
    command: ['memory', 'ingatan', 'cekmemori'],
    category: 'ai',
    isRegistered: true,
    description: 'Mengecek kapasitas memori (context length) Kino AI pada sesi obrolan ini.',
    async execute(sock, m, msgData, user) {
        const count = getHistorySize(msgData.remoteJid);
        const max = MAX_MEMORY_LIMIT;
        const persentase = Math.round((count / max) * 100);
        
        let text = `🧠 *Status Memori Kino AI*\n\n`;
        text += `• *Ruang Obrolan:* ${msgData.isGroup ? 'Grup' : 'Japri (Private)'}\n`;
        text += `• *Context Terpakai:* ${count} dari batas ${max} pesan\n`;
        text += `• *Kapasitas Terisi:* ${persentase}%\n\n`;
        
        if (count === 0) {
            text += `_Kino belum memiliki ingatan apa-apa di obrolan ini._`;
        } else if (persentase >= 100) {
            text += `_Memori penuh! Ingatan terlama akan mulai dilupakan secara otomatis secara perlahan agar tidak melebihi token limits._\n\nKetik *.forget* jika kamu ingin menghapus total ingatan Kino secara manual.`;
        } else {
            text += `_Kino masih mengingat alur obrolan dengan sangat baik. Ketik *.forget* jika ingin meresetnya dari 0._`;
        }
        
        await msgData.reply(text);
    }
};
