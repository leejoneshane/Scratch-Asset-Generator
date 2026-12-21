import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AssetGenerator } from './components/AssetGenerator';
import { AssetCard } from './components/AssetCard';
import { AssetType, GeneratedAsset } from './types';
import { Image as ImageIcon, Music, Ghost, Code2, Sparkles, Layout, X, Package, Play, Pause, Film } from 'lucide-react';
import { editImage } from './services/gemini';
import { generateSprite3 } from './services/scratchUtils';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AssetType>('background');
  const [assets, setAssets] = useState<GeneratedAsset[]>([]);
  const [isProcessingEdit, setIsProcessingEdit] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false); // Default hidden on mobile
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    const timer = setTimeout(() => {
      setToast(prev => prev?.message === message ? null : prev);
    }, 4500);
    return timer;
  };
  
  // Selection state for packing sprites
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());

  // Animation Preview State
  const [showAnimPreview, setShowAnimPreview] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(0);
  const animationIntervalRef = useRef<number | null>(null);

  // Audio Sequence State
  const [isPlayingAllAudio, setIsPlayingAllAudio] = useState(false);
  const audioQueueRef = useRef<HTMLAudioElement | null>(null);

  const handleAssetGenerated = (asset: GeneratedAsset) => {
    setAssets(prev => [asset, ...prev]);
    // On mobile, show sidebar to see result
    if (window.innerWidth < 1024) {
        setShowSidebar(true);
    }
  };

  const handleDelete = (id: string) => {
    setAssets(prev => prev.filter(a => a.id !== id));
    if (selectedAssetIds.has(id)) {
        const newSet = new Set(selectedAssetIds);
        newSet.delete(id);
        setSelectedAssetIds(newSet);
    }
  };

  const handleEditAsset = async (asset: GeneratedAsset, editPrompt: string) => {
    if (!asset.originalData || asset.type === 'audio') return;
    
    setIsProcessingEdit(true);
    try {
      const { url, base64 } = await editImage(asset.originalData, editPrompt);
      const newAsset: GeneratedAsset = {
        ...asset,
        id: Date.now().toString(),
        url: url,
        originalData: base64,
        metadata: {
          ...asset.metadata,
          prompt: `編輯：${editPrompt}`,
          createdAt: Date.now()
        }
      };
      setAssets(prev => [newAsset, ...prev]);
    } catch (error: any) {
      console.error("Edit failed", error);
      showToast(error?.message || "編輯失敗，請重試。", "error");
    } finally {
      setIsProcessingEdit(false);
    }
  };

  const handleToggleSelect = (id: string, selected: boolean) => {
    const newSet = new Set(selectedAssetIds);
    if (selected) {
        newSet.add(id);
    } else {
        newSet.delete(id);
    }
    setSelectedAssetIds(newSet);
  };

  const handleDownloadSprite3 = async () => {
    const selectedAssets = assets.filter(a => selectedAssetIds.has(a.id) && a.type === 'sprite');
    if (selectedAssets.length === 0) {
        showToast("請先勾選要打包的角色造型！", "info");
        return;
    }

    try {
        const name = selectedAssets[0].metadata.action || 'Character';
        const blob = await generateSprite3(selectedAssets, name);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${name}.sprite3`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } catch (e: any) {
        console.error("Failed to pack sprite", e);
        showToast(e?.message || "打包失敗，請確保選擇了有效的角色素材。", "error");
    }
  };

  // Group Assets (Memoized)
  const bgAssets = useMemo(() => assets
      .filter(a => a.type === 'background')
      .sort((a, b) => b.metadata.createdAt - a.metadata.createdAt), [assets]);
      
  const spriteAssets = useMemo(() => assets
      .filter(a => a.type === 'sprite')
      .sort((a, b) => a.metadata.createdAt - b.metadata.createdAt), [assets]);

  const audioAssets = useMemo(() => assets
      .filter(a => a.type === 'audio')
      .sort((a, b) => b.metadata.createdAt - a.metadata.createdAt), [assets]);

  // Filter for animation: If items are selected, only play those. Otherwise play all.
  const sortedSpritesForAnim = useMemo(() => {
    return selectedAssetIds.size > 0 
      ? spriteAssets.filter(a => selectedAssetIds.has(a.id))
      : spriteAssets;
  }, [spriteAssets, selectedAssetIds]);

  // Animation Loop Logic
  useEffect(() => {
    if (showAnimPreview && sortedSpritesForAnim.length > 0) {
      // Reset frame when starting or when list changes
      setCurrentFrame(0);
      
      const interval = window.setInterval(() => {
        setCurrentFrame(prev => (prev + 1) % sortedSpritesForAnim.length);
      }, 125); // 8 FPS
      animationIntervalRef.current = interval;
    } else {
      if (animationIntervalRef.current) clearInterval(animationIntervalRef.current);
    }
    return () => {
      if (animationIntervalRef.current) clearInterval(animationIntervalRef.current);
    };
  }, [showAnimPreview, sortedSpritesForAnim]);

  // Audio Sequence Logic
  const playNextAudio = (index: number, list: GeneratedAsset[]) => {
      if (index >= list.length) {
          setIsPlayingAllAudio(false);
          audioQueueRef.current = null;
          return;
      }
      
      const asset = list[index];
      const audio = new Audio(asset.url);
      audioQueueRef.current = audio;
      
      audio.onended = () => {
          playNextAudio(index + 1, list);
      };
      
      audio.play().catch(e => {
          console.error("Audio play error", e);
          setIsPlayingAllAudio(false);
      });
  };

  const togglePlayAllAudio = () => {
      if (isPlayingAllAudio) {
          // Stop
          if (audioQueueRef.current) {
              audioQueueRef.current.pause();
              audioQueueRef.current = null;
          }
          setIsPlayingAllAudio(false);
      } else {
          // Start
          if (audioAssets.length === 0) return;
          setIsPlayingAllAudio(true);
          playNextAudio(0, audioAssets);
      }
  };

  // Safely get current frame
  const activeFrame = sortedSpritesForAnim[currentFrame] || sortedSpritesForAnim[0];

  return (
    <div className="h-screen bg-slate-950 text-slate-50 font-sans selection:bg-orange-500/30 flex flex-col overflow-hidden">
      
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md flex-none z-50">
        <div className="w-full px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-gradient-to-br from-orange-500 to-amber-500 p-2 rounded-lg">
              <Code2 className="w-6 h-6 text-white" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-xl font-bold tracking-tight text-white">ScratchGen <span className="text-orange-500">AI</span></h1>
              <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">素材生成器</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
             <div className="flex items-center gap-2 text-xs text-slate-500 font-mono bg-slate-900 px-3 py-1 rounded-full border border-slate-800 hidden sm:flex">
                <Sparkles className="w-3 h-3 text-yellow-500" />
                <span>由 Gemini 2.5 Flash 驅動</span>
             </div>
             
             {/* Mobile Sidebar Toggle */}
             <button 
                onClick={() => setShowSidebar(!showSidebar)}
                className="lg:hidden p-2 text-slate-400 hover:text-white bg-slate-800 rounded-lg"
             >
                <Layout className="w-5 h-5" />
             </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1920px] mx-auto p-4 lg:p-6 flex flex-col lg:flex-row gap-6 overflow-hidden min-h-0">
        
        {/* Left Column: Generator (Flex-1) */}
        <div className={`
             flex-1 flex flex-col gap-6 overflow-y-auto custom-scrollbar pb-20 lg:pb-0 h-full min-h-0 min-w-0 pr-2
             ${showSidebar ? 'hidden lg:flex' : 'flex'}
        `}>
            
            {/* Navigation Tabs */}
            <nav className="flex-none flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800 w-full">
                <button 
                    onClick={() => setActiveTab('background')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'background' ? 'bg-orange-600 text-white shadow-lg shadow-orange-900/20' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
                >
                    <ImageIcon className="w-4 h-4" />
                    背景
                </button>
                <button 
                    onClick={() => setActiveTab('sprite')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'sprite' ? 'bg-orange-600 text-white shadow-lg shadow-orange-900/20' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
                >
                    <Ghost className="w-4 h-4" />
                    角色
                </button>
                <button 
                    onClick={() => setActiveTab('audio')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'audio' ? 'bg-orange-600 text-white shadow-lg shadow-orange-900/20' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
                >
                    <Music className="w-4 h-4" />
                    音訊
                </button>
            </nav>

            {/* Generator Input */}
            <div className="flex-none">
              <AssetGenerator onAssetGenerated={handleAssetGenerated} activeTab={activeTab} />
            </div>
            
            {/* Info Box */}
            <div className="mt-auto bg-slate-900/50 p-4 rounded-xl border border-slate-800 text-xs text-slate-500 flex-none">
                <h4 className="font-bold text-slate-400 mb-2 flex items-center gap-2">
                    <Sparkles className="w-3 h-3" /> 使用技巧
                </h4>
                <ul className="list-disc list-inside space-y-1">
                    {activeTab === 'background' && <li>嘗試加入風格描述，例如「像素風格」或「水彩畫」。</li>}
                    {activeTab === 'sprite' && <li>動作描述越具體，生成的連續動畫效果越好。例如「向右奔跑的忍者」。</li>}
                    {activeTab === 'audio' && <li>您可以指定情緒，例如「開心地說」或「憤怒地大喊」。</li>}
                    <li>所有生成的素材都會自動儲存在右側列表中。</li>
                </ul>
            </div>
        </div>

        {/* Right Column: Assets Library */}
        <div className={`
             flex-none lg:flex flex-col gap-4 overflow-hidden h-full min-h-0
             ${showSidebar ? 'flex fixed inset-0 z-40 bg-slate-950 p-4' : 'hidden'}
             lg:static lg:bg-transparent lg:p-0
        `}>
             <div className="flex items-center justify-between lg:hidden mb-4 flex-none">
                 <h2 className="text-lg font-bold">素材庫</h2>
                 <button onClick={() => setShowSidebar(false)} className="p-2 bg-slate-800 rounded-lg"><X className="w-5 h-5"/></button>
             </div>

             {/* Main Content Area - Flex Row on Desktop */}
             <div className="flex flex-col md:flex-row gap-6 h-full min-h-0 overflow-hidden">
                
                {/* Column 1: Backgrounds (Fixed 480px on desktop) */}
                <div className="flex flex-col gap-4 h-full min-h-0 flex-1 lg:flex-none lg:w-[480px] overflow-y-auto custom-scrollbar pr-2">
                    <div className="flex-none flex items-center justify-between sticky top-0 bg-slate-950/80 backdrop-blur z-10 py-2 border-b border-slate-800">
                        <h3 className="font-bold text-slate-300 flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-blue-400" /> 背景
                            <span className="text-xs bg-slate-800 px-2 py-0.5 rounded-full">{bgAssets.length}</span>
                        </h3>
                    </div>
                    <div className="flex flex-col gap-3 pb-4">
                        {bgAssets.map(asset => (
                            <AssetCard 
                                key={asset.id} 
                                asset={asset} 
                                onDelete={handleDelete}
                                onEdit={handleEditAsset}
                            />
                        ))}
                        {bgAssets.length === 0 && <EmptyState type="background" />}
                    </div>
                </div>

                {/* Column 2: Costumes (Fixed Width ~110px) */}
                <div className="flex flex-col gap-4 h-full min-h-0 md:w-[110px] overflow-y-auto custom-scrollbar pr-1 border-l border-slate-800 md:pl-2">
                    <div className="flex-none flex items-center justify-between sticky top-0 bg-slate-950/80 backdrop-blur z-10 py-2 border-b border-slate-800">
                        <h3 className="font-bold text-slate-300 flex items-center gap-1 text-sm">
                            <Ghost className="w-3 h-3 text-orange-400" /> 造型
                        </h3>
                        <div className="flex gap-1">
                             {spriteAssets.length > 0 && (
                                <button 
                                    onClick={() => setShowAnimPreview(true)}
                                    className="p-1 bg-slate-800 hover:bg-orange-600 hover:text-white rounded text-slate-400 transition-colors"
                                    title={selectedAssetIds.size > 0 ? "播放選取的動畫" : "播放全部動畫"}
                                >
                                    <Film className="w-3 h-3" />
                                </button>
                             )}
                        </div>
                    </div>
                     {spriteAssets.length > 0 && selectedAssetIds.size > 0 && (
                        <button 
                            onClick={handleDownloadSprite3}
                            className="flex-none w-full py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-[10px] flex items-center justify-center gap-1 mb-1"
                            title="下載選取的造型"
                        >
                            <Package className="w-3 h-3" /> 打包
                        </button>
                     )}

                    <div className="flex flex-col gap-2 pb-4">
                        {spriteAssets.map(asset => (
                            <AssetCard 
                                key={asset.id} 
                                asset={asset} 
                                onDelete={handleDelete}
                                onEdit={handleEditAsset}
                                selectable={true}
                                selected={selectedAssetIds.has(asset.id)}
                                onToggleSelect={handleToggleSelect}
                            />
                        ))}
                        {spriteAssets.length === 0 && <EmptyState type="sprite" compact />}
                    </div>
                </div>

                {/* Column 3: Audio (Fixed Width ~90px) */}
                <div className="flex flex-col gap-4 h-full min-h-0 md:w-[90px] overflow-y-auto custom-scrollbar pr-1 border-l border-slate-800 md:pl-2">
                    <div className="flex-none flex items-center justify-between sticky top-0 bg-slate-950/80 backdrop-blur z-10 py-2 border-b border-slate-800">
                        <h3 className="font-bold text-slate-300 flex items-center gap-1 text-sm">
                            <Music className="w-3 h-3 text-purple-400" /> 音訊
                        </h3>
                        {audioAssets.length > 0 && (
                            <button 
                                onClick={togglePlayAllAudio}
                                className={`p-1 rounded transition-colors ${isPlayingAllAudio ? 'bg-red-500 text-white' : 'bg-slate-800 hover:bg-purple-600 hover:text-white text-slate-400'}`}
                                title={isPlayingAllAudio ? "停止" : "播放全部"}
                            >
                                {isPlayingAllAudio ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            </button>
                        )}
                    </div>
                    <div className="flex flex-col gap-2 pb-4">
                        {audioAssets.map(asset => (
                            <AssetCard 
                                key={asset.id} 
                                asset={asset} 
                                onDelete={handleDelete}
                            />
                        ))}
                        {audioAssets.length === 0 && <EmptyState type="audio" compact />}
                    </div>
                </div>

             </div>
        </div>

        {/* Animation Preview Modal */}
        {showAnimPreview && sortedSpritesForAnim.length > 0 && (
            <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowAnimPreview(false)}>
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl flex flex-col items-center gap-4" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-between w-full border-b border-slate-800 pb-2">
                        <h3 className="font-bold text-white flex items-center gap-2"><Film className="w-4 h-4" /> 動畫預覽</h3>
                        <button onClick={() => setShowAnimPreview(false)} className="text-slate-500 hover:text-white"><X className="w-5 h-5"/></button>
                    </div>
                    
                    <div className="w-64 h-64 bg-[url('https://upload.wikimedia.org/wikipedia/commons/0/0b/Transparent_square_tiles_texture.png')] bg-repeat rounded-lg flex items-center justify-center overflow-hidden border border-slate-700 bg-contain">
                        <img 
                            src={activeFrame?.url} 
                            alt="Animation Frame" 
                            className="w-full h-full object-contain"
                        />
                    </div>
                    
                    <div className="w-full bg-slate-800 p-3 rounded-lg flex flex-col gap-2">
                        <div className="flex justify-between text-xs text-slate-400">
                           <span>Frame: {currentFrame + 1} / {sortedSpritesForAnim.length}</span>
                           <span>8 FPS</span>
                        </div>
                        <div className="w-full bg-slate-700 h-1.5 rounded-full overflow-hidden">
                            <div 
                                className="h-full bg-orange-500 transition-all duration-100" 
                                style={{ width: `${((currentFrame + 1) / sortedSpritesForAnim.length) * 100}%` }}
                            ></div>
                        </div>
                    </div>
                </div>
            </div>
        )}

        {/* Global Loading Overlay for Edit */}
        {isProcessingEdit && (
           <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center">
             <div className="bg-slate-900 border border-orange-500/50 p-6 rounded-2xl flex flex-col items-center gap-4 shadow-2xl">
                <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-orange-100 font-medium animate-pulse">正在進行魔法編輯...</p>
             </div>
           </div>
        )}

        {/* Custom Premium Toast */}
        {toast && (
          <div className="fixed bottom-6 right-6 z-[999] max-w-sm w-full bg-slate-900/90 backdrop-blur-md border border-slate-700/80 p-4 rounded-xl shadow-2xl animate-in slide-in-from-bottom duration-300">
            <div className="flex items-start gap-3">
              <div className="mt-0.5">
                {toast.type === 'error' ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-900/50 text-red-400 font-bold text-xs border border-red-500/30">!</span>
                ) : toast.type === 'success' ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-green-900/50 text-green-400 font-bold text-xs border border-green-500/30">✓</span>
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-900/50 text-blue-400 font-bold text-xs border border-blue-500/30">i</span>
                )}
              </div>
              <div className="flex-1">
                <p className="text-xs text-slate-100 font-medium leading-relaxed">{toast.message}</p>
              </div>
              <button onClick={() => setToast(null)} className="text-slate-500 hover:text-slate-300 text-xs px-1 font-semibold">✕</button>
            </div>
            {toast.type === 'error' && (
              <div className="mt-2 text-[10px] text-slate-400 border-t border-slate-800 pt-2">
                💡 提示：此錯誤通常是由於 API 額度限制。如需解鎖無限高質生成，可在右下角 Settings &gt; Secrets 中設定自定義 API 密鑰。
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
};

const EmptyState = ({ type, compact = false }: { type: string, compact?: boolean }) => (
    <div className={`border border-dashed border-slate-800 rounded-xl flex flex-col items-center justify-center text-slate-600 gap-2 ${compact ? 'p-2 min-h-[80px]' : 'p-6 min-h-[120px]'}`}>
        {type === 'background' ? <ImageIcon className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} opacity-30`} /> : 
         type === 'sprite' ? <Ghost className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} opacity-30`} /> : 
         <Music className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} opacity-30`} />}
        {!compact && <p className="text-xs">尚無{type === 'background' ? '背景' : type === 'sprite' ? '造型' : '音訊'}</p>}
    </div>
);

export default App;