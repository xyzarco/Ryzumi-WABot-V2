import config from '../../config.js';

// In-memory chat history per chat (JID or channel ID).
// Simple Map is sufficient; cleared on restart or via .forget
const chatMemory = new Map();
const MAX_MEMORY_LIMIT = 15;

export function getHistory(remoteJid) {
    if (!chatMemory.has(remoteJid)) {
        chatMemory.set(remoteJid, []);
    }
    return chatMemory.get(remoteJid);
}

export function addToHistory(remoteJid, ...messages) {
    const history = getHistory(remoteJid);
    history.push(...messages);
    // Trim oldest pairs to keep under limit
    if (history.length > MAX_MEMORY_LIMIT) {
        history.splice(0, 2);
    }
}

export function clearHistory(remoteJid) {
    chatMemory.delete(remoteJid);
}

export function getHistorySize(remoteJid) {
    return chatMemory.get(remoteJid)?.length ?? 0;
}

export { MAX_MEMORY_LIMIT };
