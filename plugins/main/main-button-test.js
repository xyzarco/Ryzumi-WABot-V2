import { getInteractiveResponse } from 'baileys';

export default {
    command: ['btnmenu', 'buttontest'],
    category: 'main',
    isRegistered: true,
    description: 'Test fitur buttons & list interactive messages (Baileys 7.2.x).',
    async execute(sock, m, msgData) {
        const { remoteJid, commandName } = msgData;

        // ─── .btnmenu list → single-select listMessage ───
        if (commandName === 'btnmenu') {
            await sock.sendMessage(remoteJid, {
                list: {
                    title: 'Menu Ryzumi',
                    body: 'Pilih salah satu dari daftar di bawah ini kak~',
                    footer: 'Ryzumi Bot • Baileys 7.2.2',
                    buttonText: 'Buka menu',
                    sections: [
                        {
                            title: 'Downloader',
                            rows: [
                                { id: 'btn_yt', title: 'YouTube', description: 'Download video/audio YT' },
                                { id: 'btn_tiktok', title: 'TikTok', description: 'Download video TikTok' },
                                { id: 'btn_ig', title: 'Instagram', description: 'Download media IG' }
                            ]
                        },
                        {
                            title: 'AI',
                            rows: [
                                { id: 'btn_kino', title: 'Kino AI', description: 'Ngobrol dengan Kino' },
                                { id: 'btn_ai_model', title: 'Ganti Model', description: 'Lihat & ganti model AI' }
                            ]
                        }
                    ]
                }
            }, { quoted: m });
            return;
        }

        // ─── .buttontest → quick reply buttons (interactiveMessage) ───
        // Docs: quick_reply dan cta_url TIDAK BOLEH dicampur dalam satu pesan —
        // WhatsApp tidak merender pesan yang campur keduanya.
        await sock.sendMessage(remoteJid, {
            interactive: {
                header: { title: 'Ryzumi Bot' },
                body: 'Tes tombol interaktif kak~ Pilih salah satu:',
                footer: 'Baileys 7.2.2 • quick reply test',
                nativeFlow: {
                    buttons: [
                        { type: 'quick_reply', id: 'bt_ping', text: 'Ping' },
                        { type: 'quick_reply', id: 'bt_menu', text: 'Menu' }
                    ]
                }
            }
        }, { quoted: m });

        // CTA URL dikirim terpisah (max 3 per pesan, tidak boleh campur quick_reply)
        await sock.sendMessage(remoteJid, {
            interactive: {
                body: 'Ini tes tombol link kak~',
                footer: 'Baileys 7.2.2 • cta_url test',
                nativeFlow: {
                    buttons: [
                        { type: 'cta_url', text: 'Repo GitHub', url: 'https://github.com/xyzarco/Ryzumi-WABot-V2' }
                    ]
                }
            }
        }, { quoted: m });
    }
};
