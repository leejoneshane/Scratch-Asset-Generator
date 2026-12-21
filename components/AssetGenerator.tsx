import React, { useState, useEffect } from 'react';
import { AssetType, GeneratedAsset, VOICES, VoiceOption } from '../types';
import { generateImage, generateSpeech, generateSoundEffect, expandPrompt, SfxRecipeInfo } from '../services/gemini';
import { Mic, Loader2, Wand2, PenLine, Eye, Move, Layers, Volume2, Mic2, Music2, Speech, Sparkles } from 'lucide-react';
import { audioBufferToWav, applyAudioFade } from '../services/audioUtils';
import { sliceImage } from '../services/imageUtils';

// Random Placeholder Examples
const BG_EXAMPLES = [
    "充滿科技感的未來城市，霓虹燈光閃爍", 
    "陽光灑落的魔法森林，有巨大的蘑菇屋", 
    "平靜的湖面，遠處有連綿的山脈",
    "陰森的古堡走廊，牆上掛著畫像",
    "8-bit 風格的像素地下城",
    "熱鬧的夏日海灘，有遮陽傘和沙堡",
    "飄浮在空中的天空之城",
    "充滿糖果和蛋糕的夢幻世界"
];

const SPRITE_EXAMPLES = [
    "一隻穿著太空衣的橘色貓咪", 
    "手持光劍的綠色外星人", 
    "正在飛行的紅色巨龍",
    "戴著墨鏡的帥氣鳳梨",
    "穿著偵探服的可愛狗狗",
    "藍色的像素史萊姆",
    "身穿盔甲的中世紀騎士",
    "正在跳舞的快樂機器人"
];

const SPEECH_EXAMPLES = [
    "歡迎來到我的遊戲！準備好冒險了嗎？", 
    "小心！前方有危險！", 
    "恭喜你過關了！太棒了！",
    "遊戲結束，請再試一次。",
    "快點！時間不多了！",
    "這是一個神秘的寶箱，裡面會有什麼呢？"
];

const SFX_EXAMPLES = [
    "清脆的水滴落入洞穴水面的回音",
    "玻璃杯摔碎並伴隨細小碎片四散",
    "沉重的古老石門緩緩摩擦開啟，最後轟然停住",
    "暴風雨中突然劈下一道響雷與大雨聲",
    "踩在乾草與碎石小路上的四步腳步聲",
    "施放治療魔法時的閃亮豎琴與星塵音效",
    "清晨森林裡小鳥清脆的啁啾鳴叫",
    "利劍迅速出鞘並劃破空氣的劍氣聲"
];

const SFX_QUICK_PRESETS: Array<{ label: string; prompt: string; duration: number; style: string }> = [
    { label: '水滴回音', prompt: '清脆的水滴落入洞穴水面的回音', duration: 0.8, style: 'realistic' },
    { label: '玻璃碎裂', prompt: '玻璃猛烈摔碎，細小碎片清脆散落一地', duration: 1.4, style: 'realistic' },
    { label: '石門開啟', prompt: '沉重的古老石門摩擦推開，最後低沉撞擊停住', duration: 2.2, style: 'realistic' },
    { label: '雷雨交加', prompt: '綿密雨聲中突然劃破天空的驚雷與低沉雷鳴', duration: 3.0, style: 'realistic' },
    { label: '草地腳步', prompt: '輕快踩在草地與碎石上的四步腳步聲', duration: 1.6, style: 'realistic' },
    { label: '魔法閃光', prompt: '施放治癒魔法的閃亮豎琴琶音與空氣微風', duration: 1.5, style: 'modern_game' },
    { label: '劍氣揮砍', prompt: '利劍迅速劃破空氣並帶有一絲金屬顫音', duration: 0.7, style: 'modern_game' },
    { label: '鳥鳴啁啾', prompt: '清晨森林裡小鳥輕快清脆的三聲啁啾叫聲', duration: 1.2, style: 'realistic' },
    { label: '青蛙叫聲', prompt: '池塘邊青蛙低沉共鳴的兩聲呱呱叫', duration: 1.1, style: 'realistic' },
    { label: '營火噼啪', prompt: '溫暖木柴燃燒與火星噼啪作響的營火聲', duration: 2.5, style: 'realistic' },
    { label: '8-bit 金幣', prompt: '復古 8-bit 遊戲吃到金幣的清脆跳躍雙音', duration: 0.4, style: 'retro_8bit' },
];

interface AssetGeneratorProps {
  onAssetGenerated: (asset: GeneratedAsset) => void;
  activeTab: AssetType;
}

export const AssetGenerator: React.FC<AssetGeneratorProps> = ({ onAssetGenerated, activeTab }) => {
  // Store separate prompts for each tab
  const [prompts, setPrompts] = useState<Record<AssetType, string>>({
    background: '',
    sprite: '',
    audio: ''
  });

  const [placeholders, setPlaceholders] = useState({
      background: '',
      sprite: '',
      speech: '',
      sfx: ''
  });

  // Initialize random placeholders on mount
  useEffect(() => {
      setPlaceholders({
          background: BG_EXAMPLES[Math.floor(Math.random() * BG_EXAMPLES.length)],
          sprite: SPRITE_EXAMPLES[Math.floor(Math.random() * SPRITE_EXAMPLES.length)],
          speech: SPEECH_EXAMPLES[Math.floor(Math.random() * SPEECH_EXAMPLES.length)],
          sfx: SFX_EXAMPLES[Math.floor(Math.random() * SFX_EXAMPLES.length)]
      });
  }, []);

  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isExpanding, setIsExpanding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  // Shared States
  const [removeBg, setRemoveBg] = useState(false); 
  
  // Specific States
  const [opacity, setOpacity] = useState(100);
  const [spriteAction, setSpriteAction] = useState('靜止'); 
  const [costumeCount, setCostumeCount] = useState(1);
  const [imageStyle, setImageStyle] = useState('Cartoon');
  
  // Sprite View Options
  const [spriteView, setSpriteView] = useState<'Side' | 'Top' | 'Front'>('Side');
  const [frontDirection, setFrontDirection] = useState<'Forward' | 'Back'>('Forward');
  
  // Audio States
  const [selectedVoice, setSelectedVoice] = useState<VoiceOption>(VOICES[0]);
  const [audioType, setAudioType] = useState<'Speech' | 'SFX'>('Speech');
  const [fadeIn, setFadeIn] = useState(true);
  const [fadeOut, setFadeOut] = useState(true);
  const [sfxDuration, setSfxDuration] = useState(1.2);
  const [sfxStyle, setSfxStyle] = useState<string>('auto');
  const [lastSfxRecipe, setLastSfxRecipe] = useState<SfxRecipeInfo | null>(null);

  // Derived current prompt based on active tab
  const prompt = prompts[activeTab];

  // Determine current placeholder
  let currentPlaceholder = '';
  if (activeTab === 'background') currentPlaceholder = placeholders.background;
  else if (activeTab === 'sprite') currentPlaceholder = placeholders.sprite;
  else if (activeTab === 'audio') {
      currentPlaceholder = audioType === 'Speech' ? placeholders.speech : placeholders.sfx;
  }

  // Auto-adjust costume count based on action
  useEffect(() => {
    if (spriteAction.includes('靜止') || spriteAction.toLowerCase().includes('idle')) {
        setCostumeCount(1);
    } else {
        if (costumeCount === 1) setCostumeCount(4); 
    }
  }, [spriteAction]);

  // Adjust default background removal setting based on tab
  useEffect(() => {
    if (activeTab === 'background') {
        setRemoveBg(false);
    } else if (activeTab === 'sprite') {
        setRemoveBg(true);
    }
  }, [activeTab]);

  const updatePrompt = (text: string) => {
    setPrompts(prev => ({
      ...prev,
      [activeTab]: text
    }));
  };

  const startListening = () => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.lang = 'zh-TW'; 
      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onresult = (event: any) => {
        updatePrompt(event.results[0][0].transcript);
      };
      recognition.start();
    } else {
      setErrorMsg("您的瀏覽器不支援 Web Speech API。請直接在輸入欄打字輸入描述。");
    }
  };

  const handleExpandText = async () => {
    if (!prompt.trim()) return;
    setIsExpanding(true);
    try {
        const expandContext = activeTab === 'audio' && audioType === 'SFX' ? 'sfx' : activeTab;
        const newText = await expandPrompt(prompt, expandContext);
        updatePrompt(newText);
    } catch (e) {
        console.error(e);
    } finally {
        setIsExpanding(false);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      if (activeTab === 'background') {
        const stylePrompt = imageStyle === 'Vector Art' ? 'Flat Vector Art style, clean lines' : imageStyle;
        const bgContext = `Scratch Game Background: ${prompt}. Style: ${stylePrompt}. NO TEXT, pure graphical elements only.`;
        
        // Background generation does NOT use Chroma Key strategy as it handles full scenes.
        const transparencyInstruction = removeBg 
            ? "OUTPUT FORMAT: PNG. BACKGROUND: Solid Pure White Background. Do NOT render any environment." 
            : "Full scene.";
        
        const imgPrompt = `${bgContext} ${transparencyInstruction}. Aspect ratio 4:3.`;
        
        // Generate single image
        const { url, base64 } = await generateImage(imgPrompt, '4:3');
        
        // If removeBg is true for background, we use the sliceImage utility (as 1x1) to remove white background
        // Note: For Backgrounds, we stick to white removal as green might conflict with nature scenes
        let finalUrl = url;
        let finalBase64 = base64;

        if (removeBg) {
           const processed = await sliceImage(base64, 1, 1, 1, true, false); // false = use white key, not green
           finalUrl = processed[0].url;
           finalBase64 = processed[0].base64;
        }
        
        onAssetGenerated({
            id: Date.now().toString(),
            type: 'background',
            url: finalUrl,
            mimeType: 'image/png',
            originalData: finalBase64,
            metadata: { 
              prompt, 
              style: imageStyle, 
              opacity: opacity,
              createdAt: Date.now() 
            }
        });

      } else if (activeTab === 'sprite') {
        // --- Sprite Generation Logic (Sprite Sheet Strategy) ---
        const isIdle = spriteAction.includes('靜止') || spriteAction.toLowerCase().includes('idle');
        const currentAction = isIdle ? 'Idle / Standing Still' : spriteAction;
        const stylePrompt = imageStyle === 'Vector Art' ? 'Flat Vector Graphics style, clear outlines, flat colors, no shading' : imageStyle;

        let viewInstruction = "";
        if (spriteView === 'Side') {
          viewInstruction = "Side view (Profile) facing RIGHT. The character is completely flat 2D side-scroller style.";
        } else if (spriteView === 'Top') {
          viewInstruction = "STRICT TOP-DOWN VIEW (Bird's-eye view). Camera directly above the head (Zenith angle). The character is FACING RIGHT (East / 3 o'clock). The face/eyes are pointing towards the right side of the canvas. The body is oriented horizontally moving right.";
        } else {
          viewInstruction = `Front view facing ${frontDirection === 'Forward' ? 'FORWARD' : 'BACKWARD'}.`;
        }

        // Calculate grid
        const cols = Math.ceil(Math.sqrt(costumeCount));
        const rows = Math.ceil(costumeCount / cols);

        // Motion Decomposition Logic
        // We explicitly calculate the "Time Step" for each cell to guide the AI
        let frameInstructions = "";
        for (let i = 0; i < costumeCount; i++) {
             const progress = Math.round((i / costumeCount) * 100);
             frameInstructions += `Frame ${i + 1}: ${progress}% of cycle. `;
        }

        // Chroma Key Strategy
        const bgPrompt = removeBg 
            ? 'BACKGROUND: SOLID GREEN (Color #00FF00). Flat lighting. NO CAST SHADOWS. No ground shadows. IT IS IMPERATIVE THAT THE BACKGROUND IS SOLID GREEN.' 
            : 'Solid white background.';

        const sheetPrompt = `
            Sprite Sheet Grid: ${cols} columns x ${rows} rows.
            Character: "${prompt}".
            Action: ${currentAction} (${costumeCount} frames loop).
            Style: ${stylePrompt}.
            View: ${viewInstruction}.
            
            MOTION PLANNING:
            This is a LOOPING ANIMATION SEQUENCE.
            Cycle Breakdown: ${frameInstructions}
            Ensure the action flows smoothly from 0% to 100%.

            RULES:
            1. BACKGROUND: ${bgPrompt}
            2. ALIGNMENT: Character centered in each cell. Feet at same height.
            3. CONSISTENCY: Identical character in all frames.
            4. LIGHTING: Flat lighting, no shadows on background.
        `;
        
        // Generate the full sheet
        const { base64 } = await generateImage(sheetPrompt, '1:1'); 

        // Slice the sheet (Pass 'true' for isGreenScreen if removeBg is active)
        const processedFrames = await sliceImage(base64, cols, rows, costumeCount, removeBg, true);

        // Register assets
        processedFrames.forEach((frame, i) => {
            onAssetGenerated({
                id: `${Date.now()}-${i}`,
                type: 'sprite',
                url: frame.url,
                mimeType: 'image/png',
                originalData: frame.base64,
                metadata: { 
                  prompt: `${prompt} (${spriteAction} - Frame ${i+1})`, 
                  action: spriteAction, 
                  createdAt: Date.now() + i 
                }
            });
        });

      } else if (activeTab === 'audio') {
        let buffer: AudioBuffer;
        let base64: string;
        let recipeInfo: SfxRecipeInfo | undefined;
        const mimeType = 'audio/wav';

        if (audioType === 'Speech') {
          const speechResult = await generateSpeech(prompt, selectedVoice.id);
          buffer = speechResult.buffer;
          base64 = speechResult.base64;
        } else {
          const sfxResult = await generateSoundEffect(prompt, sfxDuration, sfxStyle);
          buffer = sfxResult.buffer;
          base64 = sfxResult.base64;
          recipeInfo = sfxResult.recipe;
          setLastSfxRecipe(recipeInfo || null);
        }

        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({
          sampleRate: buffer.sampleRate,
        });
        const effectiveFadeDur =
          audioType === 'SFX' ? Math.min(0.15, buffer.duration * 0.25) : 0.5;
        const processedBuffer =
          fadeIn || fadeOut
            ? applyAudioFade(buffer, ctx, fadeIn, fadeOut, effectiveFadeDur)
            : buffer;
        const wavBlob = audioBufferToWav(processedBuffer);
        const url = URL.createObjectURL(wavBlob);

        onAssetGenerated({
          id: Date.now().toString(),
          type: 'audio',
          url,
          mimeType,
          originalData: base64,
          metadata: {
            prompt,
            voice:
              audioType === 'Speech'
                ? selectedVoice.name
                : recipeInfo
                ? `SFX · ${recipeInfo.category}`
                : 'SFX',
            style: recipeInfo?.summary,
            createdAt: Date.now(),
          },
        });
      }
    } catch (error: any) {
      console.error(error);
      setErrorMsg(error?.message || "生成失敗，請嘗試簡化提示詞或重試。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
      
      {/* Top Controls Bar - Contextual based on Active Tab */}
      <div className="flex flex-wrap items-center gap-4 mb-4 bg-slate-800/50 p-3 rounded-xl border border-slate-700/50">
         
         {/* Background Controls */}
         {activeTab === 'background' && (
           <>
             <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none bg-slate-900 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-600 transition-colors">
                <input 
                  type="checkbox" 
                  checked={removeBg} 
                  onChange={(e) => setRemoveBg(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-orange-600 focus:ring-orange-500 bg-slate-800"
                />
                去背 (AI)
             </label>

             <div className="flex items-center gap-2 flex-1 min-w-[140px] bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-700">
                <span className="text-xs text-slate-400 whitespace-nowrap">透明度</span>
                <input 
                  type="range" 
                  min="0" 
                  max="100" 
                  value={opacity} 
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-orange-500"
                />
                <span className="text-xs text-slate-300 w-8 text-right">{opacity}%</span>
             </div>
           </>
         )}

         {/* Sprite Controls */}
         {activeTab === 'sprite' && (
           <>
             <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-700">
                <Eye className="w-3 h-3 text-slate-400" />
                <select 
                    value={spriteView}
                    onChange={(e) => setSpriteView(e.target.value as any)}
                    className="bg-transparent text-xs text-slate-200 outline-none border-none cursor-pointer"
                >
                    <option value="Side">側視圖 (Side)</option>
                    <option value="Top">俯視圖 (Top)</option>
                    <option value="Front">正視圖 (Front)</option>
                </select>
             </div>

             {spriteView === 'Front' && (
                <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-700">
                    <span className="text-xs text-slate-400">方向</span>
                    <select 
                        value={frontDirection}
                        onChange={(e) => setFrontDirection(e.target.value as any)}
                        className="bg-transparent text-xs text-slate-200 outline-none border-none cursor-pointer"
                    >
                        <option value="Forward">面朝前</option>
                        <option value="Back">面朝後</option>
                    </select>
                </div>
             )}

             <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none bg-slate-900 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-600 transition-colors">
                <input 
                  type="checkbox" 
                  checked={removeBg} 
                  onChange={(e) => setRemoveBg(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-600 text-orange-600 focus:ring-orange-500 bg-slate-800"
                />
                去背 (綠幕)
             </label>
           </>
         )}

         {/* Audio Controls */}
         {activeTab === 'audio' && (
           <>
              <div className="flex bg-slate-900 rounded-lg p-1 border border-slate-700">
                 <button 
                    onClick={() => {
                      setAudioType('Speech');
                      setFadeIn(true);
                      setFadeOut(true);
                    }}
                    className={`flex items-center gap-2 px-3 py-1 rounded text-xs transition-colors ${audioType === 'Speech' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                 >
                    <Speech className="w-3 h-3" /> 語音
                 </button>
                 <button 
                    onClick={() => {
                      setAudioType('SFX');
                      setFadeIn(false);
                      setFadeOut(false);
                    }}
                    className={`flex items-center gap-2 px-3 py-1 rounded text-xs transition-colors ${audioType === 'SFX' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                 >
                    <Music2 className="w-3 h-3" /> 音效
                 </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-900 px-3 py-2 rounded-lg border border-slate-700">
                <input type="checkbox" checked={fadeIn} onChange={(e) => setFadeIn(e.target.checked)} className="rounded border-slate-600 text-orange-600 bg-slate-800" />
                淡入
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-900 px-3 py-2 rounded-lg border border-slate-700">
                <input type="checkbox" checked={fadeOut} onChange={(e) => setFadeOut(e.target.checked)} className="rounded border-slate-600 text-orange-600 bg-slate-800" />
                淡出
              </label>
           </>
         )}
      </div>

      {/* Main Input Area */}
      <div className="flex flex-col gap-4">
         {errorMsg && (
           <div className="bg-red-500/10 border border-red-500/30 text-amber-100 p-4 rounded-xl text-xs flex flex-col gap-2 relative">
             <div className="flex justify-between items-start">
               <span className="font-semibold text-red-400">⚠️ 發生錯誤 (Error Occurred)</span>
               <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-white font-bold text-sm px-1">✕</button>
             </div>
             <p className="leading-relaxed whitespace-pre-wrap text-slate-300">{errorMsg}</p>
             <div className="text-slate-400 mt-1 border-t border-slate-800/80 pt-2 flex items-start gap-1">
               <span>💡</span>
               <span>
                 提示：若您使用免費金鑰生成圖片遭拒（429 額度不足或 404 模型未啟用），係因 Google 限制免費模型的影音存取頻率。點選右上角 <strong>Settings &gt; Secrets (設置 &gt; 密鑰)</strong> 面板填寫並替換您个人的 API 金鑰，就能解鎖無限的高畫質生成體驗！
               </span>
             </div>
           </div>
         )}
         
         {/* Image Style / Voice Selection */}
         {activeTab !== 'audio' ? (
             <div className="flex flex-col gap-1">
                 <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">圖像風格</label>
                 <select 
                     value={imageStyle} 
                     onChange={(e) => setImageStyle(e.target.value)}
                     className="w-full bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 border border-slate-700 outline-none focus:border-orange-500 transition-colors"
                 >
                     <option value="Cartoon">卡通 (Cartoon)</option>
                     <option value="Pixel Art">像素 (Pixel)</option>
                     <option value="Anime">動漫 (Anime)</option>
                     <option value="Vector Art">向量風 (Vector)</option>
                     <option value="3D Render">3D 渲染 (3D)</option>
                     <option value="Watercolor">水彩 (Watercolor)</option>
                 </select>
             </div>
         ) : (
             <div className="flex flex-col gap-1">
                 <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                     {audioType === 'Speech' ? '選擇聲音' : '音效合成設定'}
                 </label>
                 {audioType === 'Speech' ? (
                     <select 
                         value={selectedVoice.id} 
                         onChange={(e) => {
                             const v = VOICES.find(v => v.id === e.target.value);
                             if (v) setSelectedVoice(v);
                         }}
                         className="w-full bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 border border-slate-700 outline-none focus:border-orange-500 transition-colors"
                     >
                         {VOICES.map(v => (
                             <option key={v.id} value={v.id}>{v.name} ({v.gender})</option>
                         ))}
                     </select>
                 ) : (
                     <div className="flex flex-col gap-3">
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                         <div className="bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 border border-slate-700 flex items-center justify-between gap-3">
                           <span className="text-xs text-slate-400 font-medium whitespace-nowrap">合成質感</span>
                           <select
                             value={sfxStyle}
                             onChange={(e) => setSfxStyle(e.target.value)}
                             className="bg-slate-900 text-slate-200 text-xs rounded-md px-2.5 py-1.5 border border-slate-700 outline-none focus:border-orange-500 flex-1"
                           >
                             <option value="auto">自動判斷（AI 智慧設計）</option>
                             <option value="realistic">擬真物理 / 自然環境 / 擬音</option>
                             <option value="modern_game">現代遊戲 / 魔法科幻</option>
                             <option value="musical_ui">樂器撥弦 / 介面提示</option>
                             <option value="retro_8bit">復古 8-bit 像素風格</option>
                           </select>
                         </div>

                         <div className="bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 border border-slate-700 flex items-center gap-3 justify-between">
                           <div className="flex items-center gap-2 shrink-0">
                             <Volume2 className="w-4 h-4 text-orange-500" />
                             <span className="text-xs text-slate-300 font-medium">持續秒數</span>
                           </div>
                           <div className="flex items-center gap-2 flex-1 justify-end">
                             <input
                               type="range"
                               min="0.1"
                               max="5.0"
                               step="0.1"
                               value={Math.min(5.0, sfxDuration)}
                               onChange={(e) => setSfxDuration(Number(e.target.value))}
                               className="w-24 sm:w-28 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-orange-500"
                             />
                             <input
                               type="number"
                               min="0.1"
                               max="10.0"
                               step="0.1"
                               value={sfxDuration}
                               onChange={(e) => {
                                 const val = Math.max(0.1, Math.min(10, Number(e.target.value) || 1.0));
                                 setSfxDuration(val);
                               }}
                               className="w-14 bg-slate-900 border border-slate-700 text-slate-300 rounded text-center text-xs py-1 outline-none focus:border-orange-500 font-mono"
                             />
                             <span className="text-xs text-slate-400 font-mono">秒</span>
                           </div>
                         </div>
                       </div>

                       <div className="flex flex-wrap items-center gap-1.5">
                         <span className="text-[11px] text-slate-400 mr-1 flex items-center gap-1">
                           <Sparkles className="w-3 h-3 text-orange-400" /> 快速試聽靈感：
                         </span>
                         {SFX_QUICK_PRESETS.map((preset) => (
                           <button
                             key={preset.label}
                             type="button"
                             onClick={() => {
                               updatePrompt(preset.prompt);
                               setSfxDuration(preset.duration);
                               setSfxStyle(preset.style);
                             }}
                             className="px-2 py-1 rounded-md text-[11px] bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/80 hover:border-orange-500/60 transition-colors"
                           >
                             {preset.label}
                           </button>
                         ))}
                       </div>

                       {lastSfxRecipe && (
                         <div className="bg-slate-800/60 border border-slate-700/70 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                           <span className="text-orange-400 font-medium">
                             上次合成：{lastSfxRecipe.category}（{lastSfxRecipe.layerCount} 層 DSP 合成）
                           </span>
                           <span className="text-slate-300">{lastSfxRecipe.summary}</span>
                         </div>
                       )}
                     </div>
                 )}
             </div>
         )}

         {/* Main Prompt Textarea */}
         <div className="flex-1 flex flex-col gap-1 relative">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {activeTab === 'background' ? '場景描述' : activeTab === 'sprite' ? '角色描述' : audioType === 'Speech' ? '語音內容' : '音效描述'}
            </label>
            <div className="relative">
                <textarea 
                    value={prompt}
                    onChange={(e) => updatePrompt(e.target.value)}
                    placeholder={currentPlaceholder}
                    className="w-full h-32 bg-slate-800 text-slate-200 text-sm rounded-xl p-4 border border-slate-700 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all resize-none pr-12"
                />
                <div className="absolute right-3 bottom-3 flex flex-col gap-2">
                     <button 
                        onClick={handleExpandText}
                        disabled={isExpanding || !prompt.trim()}
                        className={`p-2 rounded-lg transition-all ${isExpanding ? 'bg-indigo-600 animate-pulse' : 'bg-slate-700 hover:bg-indigo-600'} text-white shadow-lg`}
                        title="AI 續寫"
                     >
                        <PenLine className="w-4 h-4" />
                     </button>
                     <button 
                        onClick={startListening}
                        className={`p-2 rounded-lg transition-all ${isListening ? 'bg-red-500 animate-pulse' : 'bg-slate-700 hover:bg-red-500'} text-white shadow-lg`}
                        title="語音輸入"
                    >
                        {isListening ? <Mic2 className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                </div>
            </div>
         </div>

         {/* Bottom Control Row */}
         <div className="flex flex-col lg:flex-row gap-4 items-end">
            
            {activeTab === 'sprite' && (
                <>
                    <div className="flex-1 w-full flex flex-col gap-1">
                        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">動作描述</label>
                        <div className="relative">
                            <input 
                                type="text" 
                                value={spriteAction}
                                onChange={(e) => setSpriteAction(e.target.value)}
                                placeholder="例如：跑步、跳躍、靜止..."
                                className="w-full bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 pl-9 border border-slate-700 outline-none focus:border-orange-500 transition-colors"
                            />
                            <Move className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                        </div>
                    </div>

                    <div className="flex-none w-full lg:w-32 flex flex-col gap-1">
                        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">造型數量</label>
                        <div className="relative">
                             <input 
                                type="number" 
                                min="1" 
                                max="9" 
                                value={costumeCount}
                                onChange={(e) => setCostumeCount(Number(e.target.value))}
                                className="w-full bg-slate-800 text-slate-200 text-sm rounded-lg p-2.5 pl-9 border border-slate-700 outline-none focus:border-orange-500 transition-colors"
                             />
                             <Layers className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                        </div>
                    </div>
                </>
            )}

            <button 
                onClick={handleGenerate} 
                disabled={loading || !prompt.trim()}
                className={`
                    w-full lg:w-auto px-8 py-2.5 rounded-xl font-bold text-sm tracking-wide shadow-lg transition-all flex items-center justify-center gap-2
                    ${loading || !prompt.trim() ? 'bg-slate-700 text-slate-400 cursor-not-allowed' : 'bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white transform hover:scale-[1.02] active:scale-[0.98]'}
                `}
            >
                {loading ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> 生成中...</>
                ) : (
                    <><Wand2 className="w-4 h-4" /> 開始生成</>
                )}
            </button>
         </div>
      </div>
    </div>
  );
};