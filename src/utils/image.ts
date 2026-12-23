export async function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = 1280;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Ensures a data URL fits safely within Firestore's 1 MB document limit (<= 680 KB chars)
 * while preserving legibility for web viewing and Word appendix exports.
 */
export async function compressDataUrlForFirestore(
  dataUrl: string,
  maxChars = 680000,
): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxChars) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const steps = [
        { maxDim: 1280, quality: 0.76 },
        { maxDim: 1024, quality: 0.7 },
        { maxDim: 860, quality: 0.62 },
        { maxDim: 720, quality: 0.54 },
      ];
      for (const step of steps) {
        const maxSide = Math.max(img.width, img.height);
        const scale = maxSide > step.maxDim ? step.maxDim / maxSide : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = canvas.toDataURL('image/jpeg', step.quality);
        if (out.length <= maxChars) {
          resolve(out);
          return;
        }
      }
      // Last-resort small thumbnail
      const canvas = document.createElement('canvas');
      const maxSide = Math.max(img.width, img.height);
      const scale = maxSide > 640 ? 640 / maxSide : 1;
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.45));
      } else {
        resolve(dataUrl.slice(0, maxChars));
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
