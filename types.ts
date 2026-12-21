export type AssetType = 'background' | 'sprite' | 'audio';

export interface GeneratedAsset {
  id: string;
  type: AssetType;
  url: string; // Blob URL or Data URL
  originalData?: string; // Base64 for editing re-submission
  mimeType: string;
  metadata: {
    prompt: string;
    style?: string;
    action?: string;
    voice?: string;
    opacity?: number; // 0-100
    createdAt: number;
  };
}

export interface VoiceOption {
  name: string;
  id: string;
  gender: 'male' | 'female';
}

export const VOICES: VoiceOption[] = [
  { name: 'Kore', id: 'Kore', gender: 'female' },
  { name: 'Puck', id: 'Puck', gender: 'male' },
  { name: 'Charon', id: 'Charon', gender: 'male' },
  { name: 'Fenrir', id: 'Fenrir', gender: 'male' },
  { name: 'Zephyr', id: 'Zephyr', gender: 'female' },
];