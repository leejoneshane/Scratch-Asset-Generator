import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Modality } from "@google/genai";
import { synthesizeSfxWav, SfxRecipe } from './services/sfxSynth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // Initialize Gemini
  const genAI = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || '',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  // API Routes
  app.post('/api/generate-image', async (req, res) => {
    const errors: string[] = [];
    try {
      const { prompt, aspectRatio, referenceImage, seed } = req.body;
      
      console.log(`Generating image for prompt: "${prompt}", aspectRatio: "${aspectRatio}", seed: "${seed}"`);

      // Try 1: gemini-3.1-flash-image-preview (highest quality, supports modern config)
      try {
        const parts: any[] = [];
        if (referenceImage) {
          parts.push({
            inlineData: {
              data: referenceImage,
              mimeType: 'image/png'
            }
          });
        }
        parts.push({ text: prompt });

        const response = await genAI.models.generateContent({
          model: 'gemini-3.1-flash-image-preview',
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio || '4:3',
            },
            seed: seed
          } as any
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (part) {
          console.log("Success with gemini-3.1-flash-image-preview");
          return res.json({
            url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            base64: part.inlineData.data
          });
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        errors.push(`gemini-3.1-flash-image-preview: ${errMsg}`);
        console.warn("gemini-3.1-flash-image-preview failed, attempting fallback to gemini-2.5-flash-image...", errMsg);
      }

      // Try 2: gemini-2.5-flash-image (standard quality, might have different quota limits)
      try {
        const parts: any[] = [];
        if (referenceImage) {
          parts.push({
            inlineData: {
              data: referenceImage,
              mimeType: 'image/png'
            }
          });
        }
        parts.push({ text: prompt });

        const response = await genAI.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio || '4:3',
            },
            seed: seed
          } as any
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (part) {
          console.log("Success with gemini-2.5-flash-image");
          return res.json({
            url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            base64: part.inlineData.data
          });
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        errors.push(`gemini-2.5-flash-image: ${errMsg}`);
        console.warn("gemini-2.5-flash-image failed, attempting fallback to imagen-3.0-generate-002...", errMsg);
      }

      // Try 3: imagen-3.0-generate-002 (reliable, active on standard AI Studio Free Tier!)
      try {
        // Validate / normalize aspect ratio for Imagen 3
        const validAspectRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
        let finalAspectRatio = aspectRatio || '4:3';
        if (!validAspectRatios.includes(finalAspectRatio)) {
          if (finalAspectRatio === '1:4' || finalAspectRatio === '1:8') finalAspectRatio = '3:4';
          else if (finalAspectRatio === '4:1' || finalAspectRatio === '8:1') finalAspectRatio = '4:3';
          else finalAspectRatio = '4:3';
        }

        console.log(`Running imagen-3.0-generate-002 with prompt: "${prompt}", aspectRatio: "${finalAspectRatio}"`);
        const response = await genAI.models.generateImages({
          model: 'imagen-3.0-generate-002',
          prompt: prompt,
          config: {
            numberOfImages: 1,
            outputMimeType: 'image/jpeg',
            aspectRatio: finalAspectRatio,
          },
        });

        const base64Bytes = response.generatedImages?.[0]?.image?.imageBytes;
        if (base64Bytes) {
          console.log("Success with imagen-3.0-generate-002 text-to-image generation!");
          return res.json({
            url: `data:image/jpeg;base64,${base64Bytes}`,
            base64: base64Bytes
          });
        } else {
          throw new Error("No image bytes returned from imagen-3.0-generate-002");
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        errors.push(`imagen-3.0-generate-002: ${errMsg}`);
        console.error("All image generation models failed. Logged errors:", errors);
        
        // Formulate a clean aggregate exception to pass down
        const isQuotaExceeded = errors.some(e => e.includes("quota") || e.includes("429") || e.includes("RESOURCE_EXHAUSTED") || e.includes("Limit"));
        const isModelNotFound = errors.some(e => e.includes("not found") || e.includes("404") || e.includes("NOT_FOUND"));

        if (isQuotaExceeded) {
          throw new Error("QUOTA_LIMIT: 【API 生成額度已達上限或此 API Key 為非付費之免費 Tier】系統已嘗試多種模型（包括 gemini-3.1-flash-image 與 gemini-2.5-flash-image），但其呼叫限制皆遭拒絕。請稍後再試，或在 Google AI Studio 右上角的 Settings > Secrets 面板中設定您個人的 API Key。");
        } else if (isModelNotFound) {
          throw new Error("MODEL_NOT_AVAILABLE: 【免費圖像模型不可用】在當前 API 金鑰下偵測不到可用於 generateImages 的 imagen-3.0-generate-002。請於 AI Studio 設定您個人的 API 密鑰。");
        } else {
          throw new Error(`GEN_FAILED: 生成失敗。伺服器詳細錯誤訊息：\n${errors.join('\n')}`);
        }
      }

    } catch (error: any) {
      console.error("Server Final Image Gen Error:", error);
      res.status(500).json({ error: error.message || "Failed to generate image" });
    }
  });

  app.post('/api/edit-image', async (req, res) => {
    try {
      const { base64Image, prompt, mimeType } = req.body;

      console.log(`Editing image with prompt: "${prompt}"`);

      // Try 1: gemini-3.1-flash-image-preview
      try {
        const response = await genAI.models.generateContent({
          model: 'gemini-3.1-flash-image-preview',
          contents: {
            parts: [
              { inlineData: { data: base64Image, mimeType: mimeType || 'image/png' } },
              { text: prompt }
            ]
          }
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (part) {
          console.log("Edit success with gemini-3.1-flash-image-preview");
          return res.json({
            url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            base64: part.inlineData.data
          });
        }
      } catch (err: any) {
        console.warn("Edit failing with gemini-3.1-flash-image-preview, attempting fallback to gemini-2.5-flash-image...", err.message || err);
      }

      // Try 2: gemini-2.5-flash-image
      try {
        const response = await genAI.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: {
            parts: [
              { inlineData: { data: base64Image, mimeType: mimeType || 'image/png' } },
              { text: prompt }
            ]
          }
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
        if (part) {
          console.log("Edit success with gemini-2.5-flash-image");
          return res.json({
            url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            base64: part.inlineData.data
          });
        }
      } catch (err: any) {
        console.error("All image edit models failed. Final error:", err);
        throw err;
      }

      throw new Error("Could not edit image using any available models.");
    } catch (error: any) {
      console.error("Server Image Edit Error:", error);
      
      let friendlyMessage = error.message || "Failed to edit image";
      if (friendlyMessage.includes("Quota exceeded") || friendlyMessage.includes("429") || friendlyMessage.includes("RESOURCE_EXHAUSTED")) {
        friendlyMessage = "【影像修改 API 額度已達上限】目前免費版模型的影像編輯配額已用盡。需要影像修改或風格變更時，請在 settings 的 secrets 中設定付費 API Key，或者您可直接到「素材產生器」首頁使用一般「文字生成圖片」生成，系統將自動套用免費且極高品質的 Imagen 3。";
      }
      res.status(500).json({ error: friendlyMessage });
    }
  });

  app.post('/api/generate-speech', async (req, res) => {
    try {
      const { text, voiceName } = req.body;

      const response = await genAI.models.generateContent({
        model: 'gemini-3.1-flash-tts-preview',
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' },
            },
          },
        } as any
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) throw new Error("No audio data found");

      res.json({ base64: base64Audio });
    } catch (error: any) {
      console.error("Server TTS Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/generate-sfx', async (req, res) => {
    try {
      const { prompt, duration, style } = req.body;
      const safeDuration = Math.max(0.1, Math.min(10.0, Number(duration) || 1.0));
      const styleMap: Record<string, string> = {
        auto: 'Automatically choose the most realistic and fitting synthesis style based on the prompt.',
        realistic: 'Prioritize realistic physical acoustics, natural foley layering, colored noise, resonant filters, and natural room reverb. Avoid bitcrush and harsh chiptune square waves.',
        modern_game: 'Prioritize polished modern game sound design: punchy sub-bass, shimmering FM harmonics, resonant sweeps, stereo-feeling delay/reverb, and crisp transients.',
        retro_8bit: 'Prioritize classic retro 8-bit/16-bit arcade chiptune style using square, pulse, triangle, white_noise, stepped sweeps, and optional bitcrush (4-6).',
        musical_ui: 'Prioritize clean, pleasant musical tones, plucked strings, bell FM harmonics, arpeggio note sequences, and subtle reverb for crisp UI/notifications/stingers.',
      };
      const styleDirective = styleMap[style] || styleMap.auto;

      const systemInstruction = `You are a master procedural sound designer and DSP synthesis engineer.
Your job is to translate ANY non-speech sound effect description into a rich, multi-layer procedural synthesis recipe (2 to 6 layers) for our 44.1kHz DSP engine. NEVER fall back to speech.

Available sources per layer:
- "sine", "triangle", "sawtooth", "square", "pulse" (set pulseWidth 0.1-0.5)
- "fm": Carrier + Modulator FM synthesis. Essential for bells, coins, glass, swords, metal clinks, sci-fi zaps, laser harmonics, xylophones, roars. Use inharmonic fmRatio (1.414, 2.76, 3.14) for metallic/glass sounds, integer ratios (1.0, 2.0, 3.0) for harmonic chimes/instruments, and fmDecay (1-6) so the metallic attack softens naturally.
- "pluck": Karplus-Strong plucked string. Great for harp, guitar, bow twang, spring/boing, wooden marimba, fairy sparkles. Set pluckDamping (0.94-0.997).
- "white_noise": Bright broadband noise (snaps, gunshots, cymbal splash, harsh wind, steam, retro explosions).
- "pink_noise": Natural balanced noise (rain, ocean waves, grass footsteps, sword whoosh, fire body, magic air).
- "brown_noise": Deep rumbling noise (thunder, heavy stone doors, explosions, earthquakes, engines, waterfall).
- "crackle": Sparse micro-impulses (set crackleDensity 15-250/sec). Great for crackling fire, gravel crunch, rain hits, breaking debris, static.

Sound Design Best Practices:
1. LAYER LIKE A REAL FOLEY ARTIST (usually 2-5 layers):
   - Impacts/Explosions/Thunder/Punches: Layer 1 sharp transient crack (short white_noise highpass/bandpass 0.03-0.12s) + Layer 2 sub-bass body (sine/triangle pitch drop 160->35Hz) + Layer 3 debris/rumble tail (brown_noise lowpass + crackle) + distortion (0.2-0.5) + reverb.
   - Water Drops / Bubbles: sine exponential UPWARD sweep (450->1650Hz in 0.06-0.09s) + small harmonic blip + reverbMix 0.35-0.55.
   - Glass Shatter / Metallic Clink: sharp noise click + multiple fm layers (fmRatio 2.76 & 1.414, high freq 1400-4500Hz) with repeatCount 6-14, repeatInterval 0.03-0.05, repeatJitter 0.75, repeatGainDecay 0.85.
   - Footsteps / Typing / Clock / Heartbeat: use repeatCount (2-10), repeatInterval, repeatJitter (0.05-0.25 for natural steps, 0 for precise clock) combining a low thump layer + textured surface noise layer (pink/crackle with bandpass).
   - Doors / Creaks / Heavy Stone: brown_noise lowpass rumble + sawtooth/fm with resonant bandpass (Q 5-12) and amp LFO (10-25Hz) for friction/stick-slip + final thud layer near the end.
   - Magic / Sparkles / Sci-Fi / Powerup: fm or pluck with "notes" array (e.g. [523, 659, 784, 1046, 1318, 1568]) + sweeping resonant pink_noise whoosh (bandpass 400->4500Hz, Q 4) + delayMix & reverbMix.
   - Weather / Nature (Wind, Rain, Fire, Ocean): long pink/brown noise bed with slow attack/release and filter LFO (lfoTarget "filter", lfoRate 0.3-1.5) + crackle layer for fire/rain.
   - Animals / Creatures (Bird, Frog, Cricket, Cat, Dog, Monster):
     * Bird: sine/fm with pitchCurve "arch" (e.g. 2200 -> freqMid 4600 -> 2600), fast pitch LFO, repeatCount 2-4.
     * Frog: sawtooth 100->160Hz + bandpass 350->950Hz Q=5 + fast amp LFO (28Hz, depth 0.85).
     * Cricket: sine 4200Hz + amp LFO (45Hz, depth 0.95) + repeatCount 3-5.
     * Monster roar / growl: low sawtooth/fm (65->42Hz) + bandpass formant sweep + brown_noise breath + distortion 0.45 + large reverb.
   - Sword Slash / Whoosh: pink_noise bandpass sweep (250->3200->500Hz via two overlapping layers or sweep, Q 3-5) + metallic fm ring (freqStart 1800, fmRatio 2.76, fmDecay 4).
2. Fit all layer timings cleanly inside totalDuration (${safeDuration}s). Leave slight room at the end if reverb/delay is used.
3. Keep gains balanced (typically 0.2 to 0.85 per layer).
4. Write "summary" and "category" in Traditional Chinese (繁體中文).`;

      const interaction = await genAI.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Design a procedural sound effect for: "${prompt}".
Target total duration: ${safeDuration} seconds.
Style preference: ${styleDirective}`,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Short Traditional Chinese summary of sound layers (under 28 chars).' },
              category: { type: 'string', description: 'Short Traditional Chinese category, e.g. 物理擬音, 自然環境, 魔法科幻, 遊戲動作, 動物生物, 樂器介面.' },
              totalDuration: { type: 'number' },
              reverbMix: { type: 'number' },
              reverbSize: { type: 'number' },
              delayTime: { type: 'number' },
              delayFeedback: { type: 'number' },
              delayMix: { type: 'number' },
              distortion: { type: 'number' },
              bitcrush: { type: 'number' },
              layers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    source: {
                      type: 'string',
                      enum: [
                        'sine', 'triangle', 'sawtooth', 'square', 'pulse',
                        'fm', 'pluck', 'white_noise', 'pink_noise', 'brown_noise', 'crackle'
                      ],
                    },
                    startTime: { type: 'number' },
                    duration: { type: 'number' },
                    gain: { type: 'number' },
                    freqStart: { type: 'number' },
                    freqEnd: { type: 'number' },
                    freqMid: { type: 'number' },
                    pitchCurve: { type: 'string', enum: ['linear', 'exponential', 'arch', 'stepped'] },
                    notes: { type: 'array', items: { type: 'number' } },
                    fmRatio: { type: 'number' },
                    fmIndex: { type: 'number' },
                    fmDecay: { type: 'number' },
                    pulseWidth: { type: 'number' },
                    pluckDamping: { type: 'number' },
                    crackleDensity: { type: 'number' },
                    attack: { type: 'number' },
                    decay: { type: 'number' },
                    sustain: { type: 'number' },
                    release: { type: 'number' },
                    filterType: { type: 'string', enum: ['none', 'lowpass', 'highpass', 'bandpass', 'notch'] },
                    filterFreqStart: { type: 'number' },
                    filterFreqEnd: { type: 'number' },
                    filterQ: { type: 'number' },
                    lfoRate: { type: 'number' },
                    lfoTarget: { type: 'string', enum: ['none', 'pitch', 'amp', 'filter'] },
                    lfoDepth: { type: 'number' },
                    repeatCount: { type: 'integer' },
                    repeatInterval: { type: 'number' },
                    repeatJitter: { type: 'number' },
                    repeatPitchStep: { type: 'number' },
                    repeatGainDecay: { type: 'number' },
                  },
                  required: ['source', 'startTime', 'duration', 'gain'],
                },
              },
            },
            required: ['summary', 'category', 'totalDuration', 'layers'],
          },
        },
        store: false,
      });

      const responseText = interaction.output_text?.trim();
      if (!responseText) throw new Error("AI 音效配方生成失敗，未收到回覆");

      const recipe: SfxRecipe = JSON.parse(responseText);
      if (!Array.isArray(recipe.layers) || recipe.layers.length === 0) {
        throw new Error("AI 音效配方缺少合成圖層，請重試");
      }

      console.log(`Synthesizing multi-layer SFX [${recipe.category}] (${recipe.layers.length} layers): ${recipe.summary}`);
      const audioBuffer = synthesizeSfxWav(recipe, safeDuration);

      res.json({
        base64: audioBuffer.toString('base64'),
        sampleRate: 44100,
        recipe: {
          summary: recipe.summary,
          category: recipe.category,
          layerCount: recipe.layers.length,
          totalDuration: safeDuration,
        },
      });
    } catch (error: any) {
      console.error("Server SFX Error:", error);
      res.status(500).json({ error: error.message || "Failed to generate sound effect" });
    }
  });

  app.post('/api/expand-prompt', async (req, res) => {
    try {
      const { currentText, context } = req.body;
      const contextMap: Record<string, string> = {
        background: 'Scratch 遊戲背景圖片',
        sprite: 'Scratch 角色造型',
        audio: '遊戲語音台詞',
        sfx: '非語音遊戲或自然環境音效（著重音色質感、高低頻層次、空間殘響與動態變化）',
      };

      const systemPrompt = `你是一個創意助手，正在協助使用者撰寫用於生成 ${contextMap[context] || '素材'} 的提示詞 (Prompt)。
任務: 請發揮創意，根據上下文重新撰寫使用者輸入的簡短描述，使其成為一段豐富、具體的生成提示詞。
輸出要求:
1. 請直接回傳完整的句子。
2. 保持與輸入相同的語言（如果是繁體中文就用繁體中文）。
3. 內容控制在 1-2 句話以內，專注於視覺或聽覺細節。
4. 不要回傳任何解釋性文字，只回傳重新撰寫後的 Prompt。`;

      const interaction = await genAI.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemPrompt,
        input: `目前使用者輸入的內容: "${currentText}"`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      res.json({ text: interaction.output_text?.trim() || currentText });
    } catch (error: any) {
      console.error("Server Expand Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite Middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
