export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function sliceImage(
  base64Image: string,
  cols: number,
  rows: number,
  totalCount: number,
  removeBg: boolean = false,
  isGreenScreen: boolean = false
): Promise<{ url: string; base64: string }[]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.onload = () => {
      const results: { url: string; base64: string }[] = [];
      const totalWidth = img.width;
      const totalHeight = img.height;
      const frameWidth = totalWidth / cols;
      const frameHeight = totalHeight / rows;
      
      // 1. Prepare Main Canvas with full image
      const mainCanvas = document.createElement('canvas');
      const mainCtx = mainCanvas.getContext('2d', { willReadFrequently: true });
      
      if (!mainCtx) {
        reject(new Error("Canvas context failed"));
        return;
      }

      mainCanvas.width = totalWidth;
      mainCanvas.height = totalHeight;
      mainCtx.drawImage(img, 0, 0);

      // 2. Global Background Removal (Process the whole sheet at once BEFORE slicing)
      if (removeBg) {
        const imageData = mainCtx.getImageData(0, 0, totalWidth, totalHeight);
        const data = imageData.data;
        const tolerance = 60; 

        if (isGreenScreen) {
            // Robust Green Screen Detection (Dominant Color Logic)
            for (let j = 0; j < data.length; j += 4) {
                const r = data[j];
                const g = data[j + 1];
                const b = data[j + 2];

                // Logic: Green must be dominant.
                // Lowered threshold slightly to catch shadows on green screen (30 diff instead of 45)
                // Added a safety check that it's not super dark (g > 40)
                if (g > 60 && g > r + 30 && g > b + 30) {
                    data[j + 3] = 0; // Set Alpha to 0 (Transparent)
                    // Clear RGB to prevent green halos during interpolation/resizing
                    data[j] = 0;
                    data[j + 1] = 0;
                    data[j + 2] = 0;
                }
            }
        } else {
            // Fallback / White Background logic (For Backgrounds if prompted to remove white)
            // Target: #FFFFFF
            const targetR = 255;
            const targetG = 255;
            const targetB = 255;

            for (let j = 0; j < data.length; j += 4) {
                const r = data[j];
                const g = data[j + 1];
                const b = data[j + 2];

                const dist = Math.sqrt(
                    (r - targetR) ** 2 +
                    (g - targetG) ** 2 +
                    (b - targetB) ** 2
                );

                if (dist < tolerance) {
                    data[j + 3] = 0;
                    // Clear RGB to prevent white halos
                    data[j] = 0;
                    data[j + 1] = 0;
                    data[j + 2] = 0;
                }
            }
        }
        
        mainCtx.putImageData(imageData, 0, 0);
      }

      // 3. Slice from the processed main canvas
      const sliceCanvas = document.createElement('canvas');
      const sliceCtx = sliceCanvas.getContext('2d');
      if (!sliceCtx) {
        reject(new Error("Slice Canvas failed"));
        return;
      }

      sliceCanvas.width = frameWidth;
      sliceCanvas.height = frameHeight;

      for (let i = 0; i < totalCount; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);

        // Clear local slice canvas
        sliceCtx.clearRect(0, 0, frameWidth, frameHeight);
        
        // Draw the slice from the MAIN canvas (which already has BG removed)
        sliceCtx.drawImage(
          mainCanvas,
          col * frameWidth,
          row * frameHeight,
          frameWidth,
          frameHeight,
          0,
          0,
          frameWidth,
          frameHeight
        );
        
        const dataUrl = sliceCanvas.toDataURL('image/png');
        const base64 = dataUrl.split(',')[1];
        results.push({ url: dataUrl, base64 });
      }
      resolve(results);
    };
    img.onerror = (e) => reject(e);
    img.src = `data:image/png;base64,${base64Image}`;
  });
}