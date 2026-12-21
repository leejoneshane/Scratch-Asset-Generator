import { decodeBase64, decodeAudioData } from "./audioUtils";

export const generateImage = async (
  prompt: string, 
  aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' = '4:3',
  referenceImage?: string, // Base64 string of reference
  seed?: number
): Promise<{ url: string; base64: string }> => {
  try {
    const response = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, aspectRatio, referenceImage, seed })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to generate image");
    }

    return await response.json();
  } catch (error) {
    console.error("Gemini Image Gen Error:", error);
    throw error;
  }
};

export const editImage = async (
  base64Image: string,
  prompt: string,
  mimeType: string = 'image/png'
): Promise<{ url: string; base64: string }> => {
  try {
    const response = await fetch('/api/edit-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64Image, prompt, mimeType })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to edit image");
    }

    return await response.json();
  } catch (error) {
    console.error("Gemini Image Edit Error:", error);
    throw error;
  }
};

export const generateSpeech = async (
  text: string,
  voiceName: string = 'Kore'
): Promise<{ buffer: AudioBuffer; base64: string }> => {
  try {
    const response = await fetch('/api/generate-speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceName })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to generate speech");
    }

    const { base64: base64Audio } = await response.json();

    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    const audioBytes = decodeBase64(base64Audio);
    const buffer = await decodeAudioData(audioBytes, audioContext, 24000, 1);

    return { buffer, base64: base64Audio };
  } catch (error) {
    console.error("Gemini TTS Error:", error);
    throw error;
  }
};

export interface SfxRecipeInfo {
  summary: string;
  category: string;
  layerCount: number;
  totalDuration: number;
}

export const generateSoundEffect = async (
  prompt: string,
  duration?: number,
  style: string = 'auto'
): Promise<{ buffer: AudioBuffer; base64: string; recipe?: SfxRecipeInfo }> => {
  try {
    const response = await fetch('/api/generate-sfx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, duration, style })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to generate sound effect");
    }

    const { base64: base64Audio, sampleRate = 44100, recipe } = await response.json();

    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBytes = decodeBase64(base64Audio);
    const buffer = await decodeAudioData(audioBytes, audioContext, sampleRate, 1);

    return { buffer, base64: base64Audio, recipe };
  } catch (error) {
    console.error("Gemini SFX Error:", error);
    throw error;
  }
};

export const expandPrompt = async (
  currentText: string,
  context: 'background' | 'sprite' | 'audio' | 'sfx'
): Promise<string> => {
  try {
    const response = await fetch('/api/expand-prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentText, context })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to expand prompt");
    }

    const { text } = await response.json();
    return text || currentText;
  } catch (error) {
    console.error("Expand Prompt Error:", error);
    throw error;
  }
};