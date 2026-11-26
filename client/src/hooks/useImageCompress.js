import imageCompression from 'browser-image-compression';

export async function compressImage(file, maxSizeMB = 1, maxWidthOrHeight = 1920) {
  const isImage = file?.type?.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic|heif|avif)$/i.test(file?.name || '');
  if (!isImage) {
    return file;
  }

  const targetType = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const options = {
    maxSizeMB,
    maxWidthOrHeight,
    useWebWorker: true,
    fileType: targetType,
  };

  try {
    const compressedBlob = await imageCompression(file, options);
    // Convert Blob to File object with normalized MIME type and matching extension
    const finalType = compressedBlob.type && compressedBlob.type.startsWith('image/') ? compressedBlob.type : targetType;
    const ext = finalType === 'image/png' ? 'png' : finalType === 'image/webp' ? 'webp' : 'jpg';
    const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
    const name = `${baseName}.${ext}`;
    return new File([compressedBlob], name, { type: finalType });
  } catch (error) {
    console.error('Compression failed:', error);
    return file;
  }
}

export async function compressFiles(files) {
  const compressed = [];
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      const result = await compressImage(file);
      compressed.push(result);
    } else {
      compressed.push(file);
    }
  }
  return compressed;
}
