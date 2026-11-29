/**
 * groupMessageCache.js
 * In-memory cache for storing recent group chat messages.
 * This provides context to the AI about what the group is currently discussing.
 */

const MAX_HISTORY = 15; // Simpan 15 pesan terakhir
const groupMessageHistory = new Map();

/**
 * Menambahkan pesan ke dalam histori grup
 * @param {string} groupId - ID dari grup atau channel
 * @param {string} senderName - Nama pengirim
 * @param {string} text - Isi pesan
 * @param {boolean} isBot - Apakah ini pesan dari bot?
 */
export const addGroupMessage = (groupId, senderName, text, isBot = false) => {
    if (!groupId || !text || text.trim() === '') return;

    if (!groupMessageHistory.has(groupId)) {
        groupMessageHistory.set(groupId, []);
    }

    const history = groupMessageHistory.get(groupId);
    
    // Format nama jika bot
    const nameLabel = isBot ? `${senderName} (Kino/Bot)` : senderName;
    
    history.push({
        sender: nameLabel,
        text: text.trim()
    });

    // Pertahankan hanya N pesan terakhir
    if (history.length > MAX_HISTORY) {
        history.shift(); // Hapus pesan paling lama
    }
};

/**
 * Mengambil histori pesan dari grup yang diformat sebagai string untuk prompt
 * @param {string} groupId - ID dari grup atau channel
 * @returns {string} String konteks yang siap dimasukkan ke prompt
 */
export const getGroupMessageHistory = (groupId) => {
    const history = groupMessageHistory.get(groupId);
    if (!history || history.length === 0) {
        return '';
    }

    let contextString = `\n\n[RINGKASAN ${history.length} PESAN TERAKHIR GRUP SEBAGAI KONTEKS, BACA INI AGAR PAHAM TOPIK OBROLAN!]\n`;
    history.forEach(msg => {
        contextString += `${msg.sender}: ${msg.text}\n`;
    });
    contextString += `\n[PENTING: Jangan balas konteks di atas secara literal. Gunakan hanya untuk memahami topik yang sedang dibicarakan. Lanjutkan obrolan secara natural.]\n`;

    return contextString;
};

/**
 * Menghapus histori untuk grup tertentu (misalnya jika grup dihapus/keluar)
 * @param {string} groupId 
 */
export const clearGroupMessageHistory = (groupId) => {
    groupMessageHistory.delete(groupId);
};

export default {
    addGroupMessage,
    getGroupMessageHistory,
    clearGroupMessageHistory
};
