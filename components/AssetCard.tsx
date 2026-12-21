import React, { useState } from 'react';
import { Download, Edit, Mic, Play, Pause, Trash2, CheckSquare, Square } from 'lucide-react';
import { GeneratedAsset } from '../types';

interface AssetCardProps {
  asset: GeneratedAsset;
  onDelete: (id: string) => void;
  onEdit?: (asset: GeneratedAsset, prompt: string) => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string, selected: boolean) => void;
}

export const AssetCard: React.FC<AssetCardProps> = ({ 
  asset, 
  onDelete, 
  onEdit, 
  selectable, 
  selected, 
  onToggleSelect 
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [isListening, setIsListening] = useState(false);

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = asset.url;
    // Determine extension
    let ext = 'png';
    if (asset.type === 'audio') ext = 'wav';
    
    link.download = `${asset.type}-${asset.id}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePlayAudio = async () => {
    if (asset.type !== 'audio') return;
    
    const audio = new Audio(asset.url);
    setIsPlaying(true);
    audio.onended = () => setIsPlaying(false);
    audio.play().catch(e => {
        console.error("Audio play failed", e);
        setIsPlaying(false);
    });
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
        const transcript = event.results[0][0].transcript;
        setEditPrompt(transcript);
      };

      recognition.start();
    } else {
      setEditPrompt("（不支援語音輸入，請手動輸入描述）");
    }
  };

  return (
    <div className={`
        group relative bg-slate-800 rounded-lg overflow-hidden border shadow-sm transition-all duration-300
        ${selected ? 'border-orange-500 ring-1 ring-orange-500 shadow-orange-500/20' : 'border-slate-700 hover:shadow-orange-500/20 hover:border-orange-500/50'}
    `}>
      
      {/* Content Area */}
      <div className={`${asset.type === 'background' ? 'aspect-[4/3]' : 'aspect-square'} w-full bg-slate-900 flex items-center justify-center overflow-hidden relative`}
           onClick={() => selectable && onToggleSelect && onToggleSelect(asset.id, !selected)}
      >
        {/* Checkerboard background for transparency visualization */}
        <div className="absolute inset-0 opacity-20 pointer-events-none" 
             style={{ 
               backgroundImage: `linear-gradient(45deg, #334155 25%, transparent 25%), linear-gradient(-45deg, #334155 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #334155 75%), linear-gradient(-45deg, transparent 75%, #334155 75%)`,
               backgroundSize: `16px 16px`,
               backgroundPosition: `0 0, 0 8px, 8px -8px, -8px 0px` 
             }} 
        />

        {asset.type === 'audio' ? (
          <div className="flex flex-col items-center gap-2 text-slate-400 z-10 pointer-events-none transform scale-75">
             <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center border border-slate-700 shadow-lg">
                {isPlaying ? <Pause className="w-5 h-5 text-orange-400 animate-pulse" /> : <Play className="w-5 h-5" />}
             </div>
          </div>
        ) : (
          <img 
            src={asset.url} 
            alt="Generated Asset" 
            className="w-full h-full object-contain relative z-10 pointer-events-none"
            style={{ opacity: asset.metadata.opacity ? asset.metadata.opacity / 100 : 1 }}
          />
        )}
        
        {/* Selection Checkbox */}
        {selectable && (
            <div className={`absolute top-1 left-1 z-30 transition-opacity ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                <div className={`p-0.5 rounded ${selected ? 'bg-orange-500 text-white' : 'bg-slate-900/80 text-slate-400 hover:text-white'}`}>
                    {selected ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3" />}
                </div>
            </div>
        )}

        {/* Overlay Actions - Compact */}
        <div className="absolute inset-0 z-20 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-wrap items-center justify-center gap-1 p-1"
             onClick={(e) => e.stopPropagation()} 
        >
            {asset.type === 'audio' ? (
                 <button onClick={handlePlayAudio} className="p-1 bg-orange-500 rounded-full text-white hover:bg-orange-600 transition-colors" title="預覽">
                   {isPlaying ? <Pause className="w-3 h-3"/> : <Play className="w-3 h-3" />}
                 </button>
            ) : null}
            <button onClick={handleDownload} className="p-1 bg-slate-700 rounded-full text-white hover:bg-slate-600 transition-colors" title="下載">
              <Download className="w-3 h-3" />
            </button>
            {onEdit && (
              <button onClick={() => setIsEditing(!isEditing)} className="p-1 bg-blue-600 rounded-full text-white hover:bg-blue-700 transition-colors" title="AI 編輯">
                <Edit className="w-3 h-3" />
              </button>
            )}
            <button onClick={() => onDelete(asset.id)} className="p-1 bg-red-600/80 rounded-full text-white hover:bg-red-700 transition-colors" title="刪除">
              <Trash2 className="w-3 h-3" />
            </button>
        </div>
      </div>

      {/* Info Area - Hidden on very small width if needed, or truncated */}
      <div className="p-1.5 border-t border-slate-700 bg-slate-800 z-30 relative"
           onClick={() => selectable && onToggleSelect && onToggleSelect(asset.id, !selected)}
      >
         <p className="text-[9px] text-slate-400 font-mono truncate leading-tight">{asset.metadata.prompt}</p>
      </div>

      {/* Edit Mode Overlay */}
      {isEditing && (
        <div className="absolute inset-0 z-40 bg-slate-900/95 p-2 flex flex-col justify-center gap-1 animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="relative">
              <textarea 
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="輸入指令..."
                className="w-full bg-slate-800 text-[10px] text-white p-1 rounded border border-slate-600 focus:border-orange-500 outline-none resize-none h-12 pr-6 leading-tight"
              />
              <button 
                onClick={startListening}
                className={`absolute right-0.5 bottom-0.5 p-0.5 rounded-full ${isListening ? 'bg-red-500 animate-pulse' : 'bg-slate-700 hover:bg-slate-600'} text-white transition-colors`}
              >
                <Mic className="w-3 h-3" />
              </button>
            </div>
            <div className="flex gap-1 justify-end">
              <button 
                onClick={() => setIsEditing(false)} 
                className="px-1.5 py-0.5 text-[9px] text-slate-300 hover:text-white"
              >
                取消
              </button>
              <button 
                onClick={() => {
                  if(onEdit && editPrompt) {
                     onEdit(asset, editPrompt);
                     setIsEditing(false);
                     setEditPrompt('');
                  }
                }}
                disabled={!editPrompt}
                className="px-1.5 py-0.5 bg-blue-600 text-[9px] text-white rounded hover:bg-blue-500 disabled:opacity-50"
              >
                生成
              </button>
            </div>
        </div>
      )}
    </div>
  );
};