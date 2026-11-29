import axios from 'axios';
import config from '../../config.js';

let activeModel = null;
let activeVisionModel = null;

export function getTextApiBaseUrl() {
    return (config.OPENAI_API_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
}

export function getTextApiKey() {
    return (config.OPENAI_API_KEY || '').trim();
}

export function getActiveModel() {
    return activeModel || config.OPENAI_API_MODEL || 'gpt-4o-mini';
}

export function setActiveModel(model) {
    activeModel = model;
}

export function getVisionApiBaseUrl() {
    const visionBase = config.OPENAI_VISION_API_BASE_URL && config.OPENAI_VISION_API_BASE_URL.trim();
    return (visionBase || getTextApiBaseUrl()).replace(/\/$/, '');
}

export function getVisionApiKey() {
    const visionKey = config.OPENAI_VISION_API_KEY && config.OPENAI_VISION_API_KEY.trim();
    return visionKey || getTextApiKey();
}

export function getActiveVisionModel() {
    if (activeVisionModel) return activeVisionModel;
    const configuredVisionModel = config.OPENAI_VISION_API_MODEL && config.OPENAI_VISION_API_MODEL.trim();
    return configuredVisionModel || getActiveModel();
}

export function setActiveVisionModel(model) {
    activeVisionModel = model;
}

export function hasSeparateVisionConfig() {
    return Boolean(
        (config.OPENAI_VISION_API_KEY && config.OPENAI_VISION_API_KEY.trim()) ||
        (config.OPENAI_VISION_API_BASE_URL && config.OPENAI_VISION_API_BASE_URL.trim()) ||
        (config.OPENAI_VISION_API_MODEL && config.OPENAI_VISION_API_MODEL.trim())
    );
}

/**
 * Mengambil daftar model yang tersedia dari API endpoint /models
 * @param {'text' | 'vision'} target
 */
export async function getAvailableModels(target = 'text') {
    const isVision = target === 'vision';
    const baseUrl = isVision ? getVisionApiBaseUrl() : getTextApiBaseUrl();
    const apiKey = isVision ? getVisionApiKey() : getTextApiKey();

    try {
        const response = await axios.get(`${baseUrl}/models`, {
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 15000
        });
        const models = response.data?.data || [];
        return models.map(m => m.id).filter(Boolean);
    } catch (err) {
        console.error(`Gagal mengambil daftar model (${target}):`, err.message);
        return null;
    }
}

