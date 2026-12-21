import JSZip from 'jszip';
import SparkMD5 from 'spark-md5';
import { GeneratedAsset } from '../types';
import { decodeBase64 } from './audioUtils';

export async function generateSprite3(assets: GeneratedAsset[], spriteName: string = 'GeneratedSprite'): Promise<Blob> {
  const zip = new JSZip();
  const costumes = [];
  
  // Filter for valid sprite assets
  const spriteAssets = assets.filter(a => a.type === 'sprite');

  if (spriteAssets.length === 0) {
    throw new Error("No sprite assets selected");
  }

  for (let i = 0; i < spriteAssets.length; i++) {
    const asset = spriteAssets[i];
    const ext = 'png'; // Always PNG now
    const data = decodeBase64(asset.originalData || '');
    
    // Calculate MD5 hash required by Scratch
    const spark = new SparkMD5.ArrayBuffer();
    spark.append(data);
    const md5 = spark.end();
    
    const fileName = `${md5}.${ext}`;
    
    // Add file to zip
    zip.file(fileName, data);
    
    // Create costume entry
    // Note: Rotation center defaults to 50,50. ideally 50,50 since we generate 1:1 roughly centered content
    costumes.push({
      assetId: md5,
      name: asset.metadata.action ? `${asset.metadata.action}_${i+1}` : `costume${i+1}`,
      bitmapResolution: 1, // 1 for standard, 2 for retina. AI output is usually standard density relative to canvas.
      md5ext: fileName,
      dataFormat: ext,
      rotationCenterX: 50, 
      rotationCenterY: 50
    });
  }

  const spriteJson = {
    isStage: false,
    name: spriteName,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    currentCostume: 0,
    costumes: costumes,
    sounds: [],
    volume: 100,
    visible: true,
    x: 0,
    y: 0,
    size: 100,
    direction: 90,
    draggable: false,
    rotationStyle: "all around"
  };

  zip.file('sprite.json', JSON.stringify(spriteJson));

  return await zip.generateAsync({ type: 'blob' });
}