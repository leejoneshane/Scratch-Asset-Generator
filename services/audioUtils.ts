export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1
): Promise<AudioBuffer> {
  // Detect standard RIFF/WAVE header and decode natively to preserve sample rate and avoid header clicks
  const isWav =
    data.length >= 44 &&
    data[0] === 0x52 && // R
    data[1] === 0x49 && // I
    data[2] === 0x46 && // F
    data[3] === 0x46 && // F
    data[8] === 0x57 && // W
    data[9] === 0x41 && // A
    data[10] === 0x56 && // V
    data[11] === 0x45; // E

  if (isWav) {
    const arrayBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    return await ctx.decodeAudioData(arrayBuffer);
  }

  // Fallback: raw 16-bit signed little-endian PCM (e.g. Gemini TTS raw PCM)
  const evenByteLen = data.byteLength - (data.byteLength % 2);
  const view = new DataView(data.buffer, data.byteOffset, evenByteLen);
  const totalInt16 = evenByteLen / 2;
  const frameCount = Math.floor(totalInt16 / numChannels);
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      const sample = view.getInt16((i * numChannels + channel) * 2, true);
      channelData[i] = sample / 32768.0;
    }
  }
  return buffer;
}

export async function playAudioBuffer(buffer: AudioBuffer, context: AudioContext) {
  const source = context.createBufferSource();
  const gainNode = context.createGain();
  
  source.buffer = buffer;
  source.connect(gainNode);
  gainNode.connect(context.destination);

  source.start();
  return source;
}

/**
 * Applies fade in and fade out to the audio buffer data directly.
 * Returns a new AudioBuffer (or modifies the existing one if we were to copy data back).
 * Since AudioBuffer channels are Float32Arrays, we can modify them in place if we want,
 * but creating a new buffer is safer to avoid side effects on the original cached data if any.
 * However, here we are processing a fresh buffer from generation usually.
 */
export function applyAudioFade(
  buffer: AudioBuffer, 
  ctx: AudioContext, 
  fadeIn: boolean, 
  fadeOut: boolean, 
  fadeDuration: number = 0.5
): AudioBuffer {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  
  // Clone buffer
  const newBuffer = ctx.createBuffer(channels, length, sampleRate);
  
  const fadeSamples = Math.floor(fadeDuration * sampleRate);

  for (let c = 0; c < channels; c++) {
    const oldData = buffer.getChannelData(c);
    const newData = newBuffer.getChannelData(c);
    
    // Copy data
    for (let i = 0; i < length; i++) {
      newData[i] = oldData[i];
    }

    // Apply Fade In
    if (fadeIn) {
      for (let i = 0; i < fadeSamples && i < length; i++) {
        newData[i] *= (i / fadeSamples);
      }
    }

    // Apply Fade Out
    if (fadeOut) {
      for (let i = 0; i < fadeSamples && i < length; i++) {
        const index = length - 1 - i;
        if (index >= 0) {
           newData[index] *= (i / fadeSamples);
        }
      }
    }
  }

  return newBuffer;
}

// Helper to convert AudioBuffer to WAV for download
export function audioBufferToWav(buffer: AudioBuffer): Blob {
    const numOfChan = buffer.numberOfChannels;
    const length = buffer.length * numOfChan * 2 + 44;
    const bufferArr = new ArrayBuffer(length);
    const view = new DataView(bufferArr);
    const channels = [];
    let i;
    let sample;
    let offset = 0;
    let pos = 0;
  
    // write WAVE header
    setUint32(0x46464952);                         // "RIFF"
    setUint32(length - 8);                         // file length - 8
    setUint32(0x45564157);                         // "WAVE"
  
    setUint32(0x20746d66);                         // "fmt " chunk
    setUint32(16);                                 // length = 16
    setUint16(1);                                  // PCM (uncompressed)
    setUint16(numOfChan);
    setUint32(buffer.sampleRate);
    setUint32(buffer.sampleRate * 2 * numOfChan);  // avg. bytes/sec
    setUint16(numOfChan * 2);                      // block-align
    setUint16(16);                                 // 16-bit (hardcoded in this example)
  
    setUint32(0x61746164);                         // "data" - chunk
    setUint32(length - pos - 4);                   // chunk length
  
    // write interleaved data
    for (i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }

    for (let sampleIdx = 0; sampleIdx < buffer.length; sampleIdx++) {
      for (i = 0; i < numOfChan; i++) {
        sample = Math.max(-1, Math.min(1, channels[i][sampleIdx]));
        sample = Math.round(sample < 0 ? sample * 32768 : sample * 32767);
        view.setInt16(44 + offset, sample, true);
        offset += 2;
      }
    }

    return new Blob([bufferArr], { type: "audio/wav" });
  
    function setUint16(data: number) {
      view.setUint16(pos, data, true);
      pos += 2;
    }
  
    function setUint32(data: number) {
      view.setUint32(pos, data, true);
      pos += 4;
    }
}