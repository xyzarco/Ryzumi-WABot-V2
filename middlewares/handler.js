import path from 'path';
import { plugins, loadPlugins, watchPlugins } from '../libs/hot-reload.js';
import { processAuth } from './auth.js';
import { validatePlugin } from './validator.js';
import { handleAutoAi } from '../libs/autoAiHandler.js';
import { processAIChat } from '../libs/ai/index.js';
import { resolveLidToJid } from '../libs/lid-resolver.js';
import config from '../config.js';

// Inisialisasi Hot-Reload untuk Plugins
const pluginDir = path.join(process.cwd(), 'plugins');
await loadPlugins(pluginDir);
watchPlugins(pluginDir);

export default async function botHandler(sock, m, msgData) {
    try {
        if (!msgData.commandName) {
            if (m.key.fromMe || (!msgData.messageContent && !msgData.isMedia && !msgData.isQuotedMedia) || msgData.senderJid === 'status@broadcast') return;

            const { user, group, setting } = await processAuth(sock, msgData);

            // KINO TRIGGER: merespons pesan yang mengandung kata "kino" (tanpa perlu .autogpt on)
            // memakai kino agent lama (libs/ai/processAIChat) dengan system prompt kino + bubble chat dinamis
            const mentionsKino = /\bkino\b/i.test(msgData.messageContent || '');
            // Reply ke pesan bot (isQuotedBot dihitung andal di messageAdapter: nomor + LID bot) juga memicu kino
            const isQuotedBot = !!msgData.isQuotedBot;
            if (mentionsKino || isQuotedBot) {
                // Agent lama membaca prompt dari msgData.args — isi dengan seluruh isi pesan.
                // Reply tanpa teks (cuma quote) tetap memicu kino dengan prompt default berkonteks quote.
                msgData.commandName = 'ai';
                msgData.args = (msgData.messageContent || (isQuotedBot ? 'tolong lanjutkan percakapan dari pesan yang aku reply ini' : '')).split(/ +/).filter(Boolean);
                await processAIChat(sock, m, msgData, user, group);
                return;
            }

            if (!setting.is_public && !user.isOwner) return;
            if (setting.is_gconly && !msgData.isGroup && !user.isOwner) return;

            const isAutoAiEnabled = msgData.isGroup ? (group?.is_autogpt ?? false) : (user?.is_autogpt || setting?.is_autogpt || false);
            if (!isAutoAiEnabled) return;

            if (msgData.isGroup) {
                const rawBotId = sock?.user?.id || sock?.user?.jid || '';
                const rawBotLid = sock?.user?.lid || '';

                const botNumber = rawBotId.split(':')[0].split('@')[0];
                const botLidNumber = rawBotLid.split(':')[0].split('@')[0];

                const botIdentifiers = [botNumber, botLidNumber].filter(Boolean);

                const isMentioned = (msgData.mentions || []).some(jid => {
                    const resolved = resolveLidToJid(jid, sock);
                    return botIdentifiers.some(b => b && (jid.includes(b) || resolved.includes(b)));
                }) || (msgData.messageContent && botIdentifiers.some(b => b && msgData.messageContent.includes(b)));

                const quotedParticipant = msgData.contextInfo?.participant || '';
                const resolvedQuotedParticipant = resolveLidToJid(quotedParticipant, sock);

                const isQuotedBot = msgData.isQuoted && (
                    msgData.contextInfo?.quotedMessage?.fromMe === true ||
                    (quotedParticipant && botIdentifiers.some(b => b && (quotedParticipant.includes(b) || resolvedQuotedParticipant.includes(b))))
                );

                if (!isMentioned && !isQuotedBot) return;
            }

            await handleAutoAi(sock, m, msgData, user, group, setting, plugins);
            return;
        }

        const { user, group, setting } = await processAuth(sock, msgData);

        // Logic is_public & is_gconly
        if (!setting.is_public) {
            if (!user.isOwner) return;
        } else if (setting.is_gconly) {
            if (!msgData.isGroup && !user.isOwner) return;
        }

        for (const plugin of plugins) {
            if (plugin.command && plugin.command.includes(msgData.commandName)) {
                const isValid = await validatePlugin(sock, m, msgData, user, group, plugin, setting);
                if (!isValid) return;

                await plugin.execute(sock, m, msgData, user, group, plugins);
                break;
            }
        }
    } catch (error) {
        console.error('Global Handler Error:', error);
        const ownerJid = config.OWNER_NUMBER.includes('@') ? config.OWNER_NUMBER : `${config.OWNER_NUMBER}@s.whatsapp.net`;
        await sock.sendMessage(ownerJid, {
            text: `[SYSTEM ERROR]\n\nMsg: ${error.message}\n\nStack:\n${error.stack}`
        });
    }
}
