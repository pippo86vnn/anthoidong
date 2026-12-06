// Nén ảnh trước khi gửi lên Apps Script.
// Apps Script giải mã data URL base64 và lưu ảnh lên Google Drive (uploadBase64ToDrive_ trong apps-script/Code.gs),
// trong ô Sheet chỉ ghi link Drive. Nén ở đây để người dân gửi nhanh trên 3G/4G và không tốn dung lượng Drive.

/** Giới hạn độ dài data URL (~750 KB ảnh JPEG). */
export const MAX_IMAGE_DATA_URL_LENGTH = 1_000_000;

// Thử từ chất lượng cao xuống thấp; dừng ở phương án đầu tiên vừa giới hạn.
const MAX_DIMENSIONS = [1600, 1280, 1024, 800, 640];
const JPEG_QUALITIES = [0.75, 0.6, 0.45];

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh này. Vui lòng chọn ảnh JPG hoặc PNG khác.'));
    };
    img.src = url;
  });

/**
 * Thu nhỏ và nén ảnh thành data URL JPEG có độ dài ≤ maxLength.
 * Ném lỗi (thông báo tiếng Việt, hiển thị được cho người dùng) nếu không đọc được ảnh
 * hoặc không nén được xuống dưới giới hạn.
 */
export async function compressImageToDataUrl(
  file: File,
  maxLength: number = MAX_IMAGE_DATA_URL_LENGTH
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Tệp đã chọn không phải là ảnh.');
  }

  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh. Vui lòng thử trình duyệt khác.');
  }

  const longestSide = Math.max(img.naturalWidth, img.naturalHeight);

  for (const maxDim of MAX_DIMENSIONS) {
    const scale = Math.min(1, maxDim / longestSide);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));

    // Nền trắng để ảnh PNG trong suốt không bị thành nền đen khi chuyển sang JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const quality of JPEG_QUALITIES) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxLength) {
        return dataUrl;
      }
    }
  }

  throw new Error('Ảnh quá chi tiết, không nén được xuống kích thước cho phép. Vui lòng chọn ảnh khác.');
}
