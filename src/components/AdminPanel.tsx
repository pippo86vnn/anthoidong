import React, { useMemo, useState } from 'react';
import { PhanAnhItem, TrangThaiPhanAnh, DANH_MUC_LIST, KHU_PHO_LIST } from '../types';
import { compressImageToDataUrl } from '../utils/image';
import { ShieldCheck, Lock, RefreshCw, Edit3, Search, AlertCircle, CheckCircle2, Clock, Upload, LogOut, MapPin } from 'lucide-react';

interface AdminPanelProps {
  items: PhanAnhItem[];
  /** Đã có token đăng nhập do Apps Script cấp. */
  isAuthenticated: boolean;
  /** Thông báo hiển thị ở màn hình đăng nhập (ví dụ: phiên hết hạn). */
  notice: string | null;
  /** Gửi mật khẩu lên Apps Script để kiểm tra; ném Error nếu sai. */
  onLogin: (pin: string) => Promise<void>;
  onLogout: () => void;
  /** Lưu lên Apps Script; chỉ resolve khi server xác nhận đã lưu, ném Error nếu chưa lưu được. */
  onUpdateItem: (id: string, newStatus: TrangThaiPhanAnh, adminReply: string, canBoXuLy: string, hinhAnhXuLy: string) => Promise<void>;
  onOpenImageModal: (url: string) => void;
}

// Chỉ hiển thị link http(s); chặn giá trị như "javascript:..." do người gửi tự điền.
const safeHttpUrl = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : '');

const STATUS_BADGE: Record<TrangThaiPhanAnh, { label: string; className: string }> = {
  'Mới tiếp nhận': { label: '🔴 Mới tiếp nhận', className: 'bg-rose-100 text-rose-700' },
  'Đang xử lý': { label: '🟡 Đang xử lý', className: 'bg-amber-100 text-amber-800' },
  'Đã hoàn thành': { label: '🟢 Đã hoàn thành', className: 'bg-emerald-100 text-emerald-800' },
};

const StatusBadge: React.FC<{ status: TrangThaiPhanAnh }> = ({ status }) => {
  const badge = STATUS_BADGE[status];
  if (!badge) return null;
  return <span className={`px-2.5 py-1 rounded-full text-2xs font-bold whitespace-nowrap ${badge.className}`}>{badge.label}</span>;
};

export const AdminPanel: React.FC<AdminPanelProps> = ({ items, isAuthenticated, notice, onLogin, onLogout, onUpdateItem, onOpenImageModal }) => {
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [khuPhoFilter, setKhuPhoFilter] = useState('');
  const [danhMucFilter, setDanhMucFilter] = useState('');

  // Modal Editing State
  const [editingItem, setEditingItem] = useState<PhanAnhItem | null>(null);
  const [editStatus, setEditStatus] = useState<TrangThaiPhanAnh>('Mới tiếp nhận');
  const [editReply, setEditReply] = useState('');
  const [editCanBo, setEditCanBo] = useState('');
  const [editHinhAnhXuLy, setEditHinhAnhXuLy] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin) return;
    setIsLoggingIn(true);
    setPinError(null);
    try {
      await onLogin(pin);
      setPin('');
    } catch (error) {
      setPinError(error instanceof Error ? error.message : 'Đăng nhập không thành công.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleOpenEdit = (item: PhanAnhItem) => {
    setEditingItem(item);
    setEditStatus(item.trangThai);
    setEditReply(item.phanHoiAdmin || '');
    setEditCanBo(item.canBoXuLy || '');
    setEditHinhAnhXuLy(item.hinhAnhXuLy || '');
    setSaveError(null);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      setEditHinhAnhXuLy(await compressImageToDataUrl(file));
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : 'Lỗi khi xử lý ảnh.');
    } finally {
      setIsUploading(false);
      input.value = ''; // cho phép chọn lại cùng một ảnh
    }
  };

  // Chờ server xác nhận rồi mới đóng modal; nếu lỗi thì giữ modal mở kèm thông báo để cán bộ lưu lại.
  const handleSaveEdit = async () => {
    if (!editingItem) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onUpdateItem(editingItem.id, editStatus, editReply.trim(), editCanBo, editHinhAnhXuLy);
      setEditingItem(null);
    } catch (error) {
      console.error(error);
      setSaveError(error instanceof Error ? error.message : 'Chưa lưu được. Vui lòng thử lại.');
    } finally {
      setIsSaving(false);
    }
  };

  const filteredItems = useMemo(() => items.filter((item) => {
    const kw = searchFilter.toLowerCase().trim();
    const matchKw =
      !kw ||
      item.id.toLowerCase().includes(kw) ||
      item.nguoiGui.toLowerCase().includes(kw) ||
      item.soDienThoai.toLowerCase().includes(kw) ||
      item.noiDung.toLowerCase().includes(kw) ||
      item.khuPho.toLowerCase().includes(kw);

    const matchSt = !statusFilter || item.trangThai === statusFilter;
    const matchKp = !khuPhoFilter || item.khuPho === khuPhoFilter;
    const matchDm = !danhMucFilter || item.danhMuc === danhMucFilter;

    return matchKw && matchSt && matchKp && matchDm;
  }), [items, searchFilter, statusFilter, khuPhoFilter, danhMucFilter]);

  if (!isAuthenticated) {
    return (
      <div className="max-w-md mx-auto my-8 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-lg p-6 sm:p-8 text-center space-y-5">
        <div className="w-16 h-16 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center mx-auto text-2xl shadow-inner">
          <Lock className="w-8 h-8 text-amber-600" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Xác thực Quản trị viên</h2>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            Phản hồi từ MTTQ Xã An Thới Đông: nơi cán bộ cập nhật tiến độ xử lý vào Google Sheet
          </p>
        </div>

        {notice && (
          <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            {notice}
          </p>
        )}

        <form onSubmit={handleLogin} className="space-y-4 pt-2">
          <div>
            <input
              type="password"
              autoComplete="current-password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setPinError(null);
              }}
              placeholder="Nhập mật khẩu"
              className={`w-full text-center text-lg font-mono tracking-widest py-3 px-4 bg-slate-50 dark:bg-slate-900 border rounded-xl focus:bg-white dark:bg-slate-800 focus:ring-2 ${pinError ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-300 dark:border-slate-600 focus:ring-amber-500'
                }`}
            />
            {pinError && (
              <p role="alert" className="text-xs text-rose-600 font-medium mt-1.5 flex items-center justify-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {pinError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoggingIn || !pin}
            className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl transition shadow-md hover:shadow-lg text-sm disabled:opacity-60"
          >
            {isLoggingIn ? 'Đang kiểm tra...' : 'Đăng Nhập Quản Trị'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner Control */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <ShieldCheck className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">
                CÁN BỘ XÃ AN THỚI ĐÔNG
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 px-2 py-0.5 rounded-lg hover:bg-rose-50 transition"
              >
                <LogOut className="w-3.5 h-3.5" /> Đăng xuất
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Đã đồng bộ Google Sheet tab <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded text-slate-700 dark:text-slate-300">DuLieuPhanAnh</code>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:flex xl:items-center gap-2 w-full xl:w-auto">
          <div className="relative flex-1 xl:w-48">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Tìm ID, SĐT..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl focus:bg-white dark:bg-slate-800"
            />
          </div>

          <select
            value={khuPhoFilter}
            onChange={(e) => setKhuPhoFilter(e.target.value)}
            className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl focus:bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300"
          >
            <option value="">Tất cả các Ấp</option>
            {KHU_PHO_LIST.map((kp) => (
              <option key={kp} value={kp}>{kp}</option>
            ))}
          </select>

          <select
            value={danhMucFilter}
            onChange={(e) => setDanhMucFilter(e.target.value)}
            className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl focus:bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300"
          >
            <option value="">Tất cả Lĩnh vực</option>
            {DANH_MUC_LIST.map((dm) => (
              <option key={dm} value={dm}>{dm}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl focus:bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300"
          >
            <option value="">Tất cả Trạng thái</option>
            <option value="Mới tiếp nhận">🔴 Mới</option>
            <option value="Đang xử lý">🟡 Xử lý</option>
            <option value="Đã hoàn thành">🟢 Xong</option>
          </select>
        </div>
      </div>

      {/* Dưới xl (điện thoại, máy tính bảng): hiển thị dạng thẻ thay cho bảng 8 cột phải vuốt ngang */}
      <div className="xl:hidden grid md:grid-cols-2 gap-3 items-start">
        {filteredItems.length === 0 ? (
          <p className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 text-center py-8 text-sm text-slate-400">
            Không có phản ánh nào phù hợp.
          </p>
        ) : (
          filteredItems.map((item, index) => (
            <div
              key={`card-${item.id}-${index}`}
              className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 space-y-3 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-sky-800 dark:text-sky-300 break-all">{item.id}</p>
                  <p className="text-2xs text-slate-400 mt-0.5">{item.thoiGian}</p>
                </div>
                <StatusBadge status={item.trangThai} />
              </div>

              <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                <p><strong>{item.nguoiGui}</strong> · <a href={`tel:${item.soDienThoai}`} className="font-mono text-sky-700 dark:text-sky-400">{item.soDienThoai}</a></p>
                <p>📍 {item.khuPho} · 🏷️ {item.danhMuc}</p>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3">{item.noiDung}</p>

              {(item.hinhAnh || safeHttpUrl(item.viTri)) && (
                <div className="flex flex-wrap gap-3 text-xs">
                  {item.hinhAnh && (
                    <button type="button" onClick={() => onOpenImageModal(item.hinhAnh)} className="text-sky-600 font-medium">
                      📷 Xem ảnh
                    </button>
                  )}
                  {safeHttpUrl(item.viTri) && (
                    <a href={safeHttpUrl(item.viTri)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <MapPin className="w-3.5 h-3.5" /> Xem vị trí
                    </a>
                  )}
                </div>
              )}

              {item.phanHoiAdmin && (
                <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900 rounded-lg p-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <p className="line-clamp-3">{item.phanHoiAdmin}</p>
                  {item.canBoXuLy && <p className="text-sky-700 font-semibold mt-1">👤 {item.canBoXuLy}</p>}
                </div>
              )}

              <button
                onClick={() => handleOpenEdit(item)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-xl text-sm transition"
              >
                <Edit3 className="w-4 h-4" /> Xử lý
              </button>
            </div>
          ))
        )}
      </div>

      {/* Máy tính (≥ xl): bảng */}
      <div className="hidden xl:block bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-500 uppercase font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3.5">Mã ID</th>
                <th className="p-3.5">Thời Gian</th>
                <th className="p-3.5">Người Gửi / SĐT</th>
                <th className="p-3.5">Ấp</th>
                <th className="p-3.5">Danh Mục & Nội Dung</th>
                <th className="p-3.5">Trạng Thái</th>
                <th className="p-3.5">Cán Bộ Phản Hồi</th>
                <th className="p-3.5 text-center">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-slate-400">
                    Không có phản ánh nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item, index) => (
                  <tr key={`${item.id}-${index}`} className="hover:bg-slate-50 dark:bg-slate-900/80 transition">
                    <td className="p-3.5 font-mono font-bold text-sky-800 whitespace-nowrap">
                      ...{item.id.slice(-3)}
                    </td>
                    <td className="p-3.5 whitespace-nowrap text-slate-500 text-2xs">
                      {item.thoiGian.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] || item.thoiGian.split(' ')[0]}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{item.nguoiGui}</div>
                      <div className="text-2xs font-mono text-slate-400">{item.soDienThoai}</div>
                    </td>
                    <td className="p-3.5 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                      📍 {item.khuPho}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <div className="font-semibold text-sky-700 mb-0.5">🏷️ {item.danhMuc}</div>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{item.noiDung}</p>
                      {item.hinhAnh && (
                        <button
                          type="button"
                          onClick={() => onOpenImageModal(item.hinhAnh)}
                          className="text-2xs text-sky-600 hover:underline mt-1 block"
                        >
                          📷 Xem ảnh đính kèm
                        </button>
                      )}
                      {safeHttpUrl(item.viTri) && (
                        <a
                          href={safeHttpUrl(item.viTri)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-2xs text-emerald-700 hover:underline mt-1 inline-flex items-center gap-1"
                        >
                          <MapPin className="w-3 h-3" /> Xem vị trí
                        </a>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <StatusBadge status={item.trangThai} />
                    </td>
                    <td className="p-3.5 max-w-xs">
                      {item.phanHoiAdmin ? (
                        <div className="text-slate-700 dark:text-slate-300 bg-sky-50 p-2 rounded-lg border border-sky-100 text-2xs">
                          <p className="line-clamp-3">{item.phanHoiAdmin}</p>
                          {item.canBoXuLy && (
                            <p className="text-sky-700 font-semibold mt-1">👤 {item.canBoXuLy}</p>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-300 italic text-2xs">Chưa phản hồi</span>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap text-center">
                      <button
                        onClick={() => handleOpenEdit(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg shadow-xs transition text-xs"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Xử lý
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EDIT MODAL FOR OFFICIALS */}
      {editingItem && (
        // max-h + overflow-y-auto: trên điện thoại (nhất là khi bàn phím mở) modal cao hơn màn hình,
        // phải cuộn được thì mới bấm tới nút "Lưu".
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Cập nhật phản ánh hạ tầng</h3>
                <p className="text-xs text-slate-500 font-mono">Mã: {editingItem.id}</p>
              </div>
              <button
                onClick={() => setEditingItem(null)}
                disabled={isSaving}
                aria-label="Đóng"
                className="text-slate-400 hover:text-slate-600 dark:text-slate-400 text-2xl font-bold px-2 -mr-2"
              >
                &times;
              </button>
            </div>

            {/* Readonly details */}
            <div className="bg-slate-50 dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1">
              <div><strong>Người gửi:</strong> {editingItem.nguoiGui} ({editingItem.soDienThoai}) - {editingItem.khuPho}</div>
              <div><strong>Danh mục:</strong> {editingItem.danhMuc}</div>
              <div className="text-slate-600 dark:text-slate-400 italic">"{editingItem.noiDung}"</div>
              {safeHttpUrl(editingItem.viTri) && (
                <a
                  href={safeHttpUrl(editingItem.viTri)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline"
                >
                  <MapPin className="w-3.5 h-3.5" /> Xem vị trí người gửi trên bản đồ
                </a>
              )}
            </div>

            {/* Select Status */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                Cập nhật Trạng thái <span className="text-rose-500">*</span>
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as TrangThaiPhanAnh)}
                className="w-full text-xs font-bold py-2.5 px-3 border border-slate-300 dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 focus:bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sky-500"
              >
                <option value="Mới tiếp nhận">🔴 Mới tiếp nhận</option>
                <option value="Đang xử lý">🟡 Đang xử lý</option>
                <option value="Đã hoàn thành">🟢 Đã hoàn thành</option>
              </select>
            </div>

            {/* Admin Response Text */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase">
                Nội dung cán bộ trả lời người dân
              </label>
              <textarea
                rows={4}
                value={editReply}
                onChange={(e) => setEditReply(e.target.value)}
                placeholder="Nhập phương án xử lý, đơn vị phụ trách, dự kiến ngày hoàn thành..."
                className="w-full text-xs p-3 border border-slate-300 dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 focus:bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Select Cán bộ xử lý */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                Cán bộ xử lý
              </label>
              <select
                value={editCanBo}
                onChange={(e) => setEditCanBo(e.target.value)}
                className="w-full text-xs font-bold py-2.5 px-3 border border-slate-300 dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 focus:bg-white dark:bg-slate-800 focus:ring-2 focus:ring-sky-500"
              >
                <option value="">-- Chọn cán bộ --</option>
                <option value="Lê Võ Đăng Khoa">Lê Võ Đăng Khoa</option>
                <option value="Ngô Hoàng Quý">Ngô Hoàng Quý</option>
              </select>
            </div>

            {/* Upload Ảnh đã xử lý */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                Đính kèm ảnh đã xử lý (Tùy chọn)
              </label>
              <div className="flex items-center gap-4">
                <label className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition ${isUploading ? 'opacity-50' : ''}`}>
                  <Upload className="w-4 h-4 text-slate-500" />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isUploading ? 'Đang xử lý...' : 'Chọn ảnh thực tế'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                    disabled={isUploading}
                  />
                </label>
              </div>

              {editHinhAnhXuLy && (
                <div className="mt-3 p-2 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 inline-block relative">
                  <button
                    type="button"
                    onClick={() => setEditHinhAnhXuLy('')}
                    className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1 shadow hover:bg-rose-600 z-10"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                  <img
                    src={editHinhAnhXuLy}
                    alt="Xem trước"
                    className="h-24 object-contain rounded-lg border border-slate-300 dark:border-slate-600 bg-white"
                  />
                </div>
              )}
            </div>

            {saveError && (
              <div role="alert" className="flex items-start gap-2 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Chưa lưu được. {saveError}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                disabled={isSaving}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 rounded-xl transition"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isUploading || isSaving}
                className="px-5 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition shadow-md disabled:opacity-60"
              >
                {isSaving ? 'Đang lưu...' : saveError ? 'Lưu lại' : 'Lưu Cập Nhật Về Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
