import React, { useEffect } from 'react';
import { X, ExternalLink } from 'lucide-react';

interface ImageModalProps {
  imageUrl: string | null;
  onClose: () => void;
}

export const ImageModal: React.FC<ImageModalProps> = ({ imageUrl, onClose }) => {
  // Đóng bằng phím Esc.
  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  // Trình duyệt chặn mở data URL (ảnh base64) trong tab mới, nên chỉ hiện link với ảnh http(s).
  const canOpenOriginal = /^https?:\/\//i.test(imageUrl);

  return (
    // Chạm vào vùng tối bên ngoài để đóng.
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Hình ảnh minh họa thực địa"
    >
      <div
        className="relative max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-800 text-white">
          <span className="text-xs font-semibold text-slate-300">Hình ảnh minh họa thực địa</span>
          <div className="flex items-center gap-3">
            {canOpenOriginal && (
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-sky-400 hover:underline flex items-center gap-1"
              >
                Mở link gốc <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              onClick={onClose}
              aria-label="Đóng"
              className="text-slate-400 hover:text-white p-2 -m-1 rounded-lg transition"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="p-4 flex items-center justify-center bg-black/50 min-h-[300px]">
          <img
            src={imageUrl}
            alt="Hình ảnh phản ánh"
            className="max-h-[70vh] object-contain rounded-lg border border-slate-800"
            onError={(e) => {
              (e.target as HTMLImageElement).src = 'https://placehold.co/600x400?text=Loi+Khong+Tai+Duoc+Anh';
            }}
          />
        </div>
      </div>
    </div>
  );
};
