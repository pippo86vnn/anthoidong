import React, { useState, useEffect, useRef } from 'react';
import { TabType, PhanAnhItem, TrangThaiPhanAnh } from './types';
import { INITIAL_PHAN_ANH_DATA } from './data/initialData';
import { Header } from './components/Header';
import { CitizenForm } from './components/CitizenForm';
import { PublicList } from './components/PublicList';
import { AdminPanel } from './components/AdminPanel';
import { DashboardView } from './components/DashboardView';
import { ImageModal } from './components/ImageModal';
import { RotateCcw, Heart, Building, CheckCircle2 } from 'lucide-react';

const LOCAL_STORAGE_KEY = 'phan_anh_tan_thuan_items_v1';

const GAS_URL = 'https://script.google.com/macros/s/AKfycbwfwGys0ShHpGCokomefdPTWIwIQOy2vR4sOFeIDSIh-hD5zHggnUpBJ2KASi8MuShi/exec';

// Token đăng nhập cán bộ do Apps Script cấp (action "login"), hết hạn sau 6 giờ.
// Lưu trong sessionStorage: đóng tab là phải đăng nhập lại.
const ADMIN_TOKEN_KEY = 'mttq_admin_token';

interface GasResult {
  success?: boolean;
  authError?: boolean;
  message?: string;
  id?: string;
  token?: string;
  items?: PhanAnhItem[];
  hinhAnhXuLy?: string;
}

/** Gọi Apps Script. Ném Error (thông báo tiếng Việt) khi lỗi mạng, lỗi HTTP hoặc phản hồi không phải JSON. */
async function postToGas<T = GasResult>(payload: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(GAS_URL, {
      method: 'POST',
      // text/plain để tránh CORS preflight (Apps Script không trả lời được OPTIONS).
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error('Network error calling Apps Script:', error);
    throw new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng (wifi/4G) rồi thử lại.');
  }
  if (!response.ok) {
    console.error('Apps Script HTTP status', response.status);
    throw new Error(`Máy chủ đang gặp sự cố (mã ${response.status}). Vui lòng thử lại sau ít phút.`);
  }
  try {
    return await response.json();
  } catch (error) {
    console.error('Apps Script returned non-JSON response:', error);
    throw new Error('Máy chủ phản hồi không hợp lệ. Vui lòng thử lại sau ít phút.');
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [items, setItems] = useState<PhanAnhItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [themeColor, setThemeColor] = useState<'blue' | 'red'>('blue');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [adminToken, setAdminToken] = useState<string | null>(() => sessionStorage.getItem(ADMIN_TOKEN_KEY));
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  // Đánh số mỗi lần tải dữ liệu; chỉ lần mới nhất được ghi vào state. Apps Script khởi động chậm,
  // nên nếu cán bộ đăng nhập khi bản công khai còn đang tải, phản hồi cũ về sau không được đè dữ liệu cán bộ.
  const latestFetchId = useRef(0);

  const saveAdminToken = (token: string | null) => {
    if (token) sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    setAdminToken(token);
  };

  // Có token: tải dữ liệu đầy đủ cho cán bộ (getAdmin). Không có: chỉ tải bản công khai đã che (getAll).
  const fetchItems = async (token: string | null = adminToken) => {
    const fetchId = ++latestFetchId.current;
    const isStale = () => fetchId !== latestFetchId.current;
    setIsLoading(true);
    setFetchError(null);
    try {
      if (token) {
        const result = await postToGas({ action: 'getAdmin', token });
        if (isStale()) return;
        if (result.success && Array.isArray(result.items)) {
          setItems(result.items);
          return;
        }
        if (result.authError) {
          saveAdminToken(null);
          setAdminNotice(result.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        } else {
          console.error('getAdmin failed:', result.message);
        }
      }
      const data = await postToGas<PhanAnhItem[] | GasResult>({ action: 'getAll' });
      if (isStale()) return;
      if (Array.isArray(data)) {
        setItems(data);
      } else {
        setFetchError('Máy chủ trả về dữ liệu không đúng định dạng.');
      }
    } catch (error) {
      if (isStale()) return;
      console.error('Error fetching data:', error);
      setFetchError('Lỗi kết nối máy chủ Google Apps Script. Script có thể đang thiếu hàm doPost() để xử lý API, hoặc chưa được cấp quyền truy cập công khai.');
    } finally {
      if (!isStale()) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  /** Đăng nhập cán bộ: PIN được kiểm tra ở Apps Script. Ném Error nếu sai hoặc lỗi mạng. */
  const handleAdminLogin = async (pin: string) => {
    const result = await postToGas({ action: 'login', pin });
    if (!result.success || !result.token) {
      throw new Error(result.message || 'Đăng nhập không thành công.');
    }
    setAdminNotice(null);
    saveAdminToken(result.token);
    await fetchItems(result.token);
  };

  const handleAdminLogout = () => {
    if (adminToken) postToGas({ action: 'logout', token: adminToken }).catch(() => {});
    saveAdminToken(null);
    fetchItems(null); // bỏ dữ liệu đầy đủ khỏi bộ nhớ, tải lại bản công khai
  };

  // Trả về mã phản ánh do server xác nhận. Ném lỗi nếu chưa lưu được,
  // để form không báo "thành công" với một mã không tồn tại trên Sheet.
  const handleCreateItem = async (newItem: PhanAnhItem): Promise<string> => {
    const result = await postToGas({ action: 'create', data: newItem });
    if (!result.success) {
      console.error('Failed to create:', result.message);
      throw new Error('Máy chủ chưa lưu được phản ánh. Vui lòng thử lại sau ít phút.');
    }

    // Danh sách trên màn hình chỉ giữ bản đã che (như dữ liệu công khai), trừ khi đang đăng nhập cán bộ.
    const savedItem: PhanAnhItem = adminToken
      ? { ...newItem, id: result.id || newItem.id }
      : { ...newItem, id: result.id || newItem.id, soDienThoai: '', viTri: '' };
    setItems((prev) => [savedItem, ...prev]);
    return savedItem.id;
  };

  /**
   * Cán bộ cập nhật một phản ánh. Chỉ cập nhật màn hình sau khi Apps Script xác nhận đã lưu;
   * ném Error (thông báo tiếng Việt) nếu chưa lưu được, để AdminPanel giữ modal mở và báo lỗi.
   */
  const handleUpdateItem = async (id: string, newStatus: TrangThaiPhanAnh, adminReply: string, canBoXuLy: string = '', hinhAnhXuLy: string = ''): Promise<void> => {
    const result = await postToGas({
      action: 'updateAdmin',
      token: adminToken,
      id,
      trangThai: newStatus,
      phanHoiAdmin: adminReply,
      canBoXuLy,
      hinhAnhXuLy,
    });

    if (result.authError) {
      saveAdminToken(null);
      setAdminNotice('Phiên đăng nhập đã hết hạn, thay đổi vừa rồi CHƯA được lưu. Vui lòng đăng nhập lại và cập nhật lại.');
      fetchItems(null);
      throw new Error('Phiên đăng nhập đã hết hạn.');
    }
    if (!result.success) {
      console.error('Failed to update:', result.message);
      throw new Error(result.message ? `Máy chủ báo: ${result.message}` : 'Máy chủ chưa lưu được. Vui lòng thử lại.');
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              trangThai: newStatus,
              phanHoiAdmin: adminReply,
              ngayCapNhat: `${dateStr} ${timeStr}`,
              canBoXuLy,
              // Server đã đưa ảnh lên Drive: dùng link Drive thay cho data URL base64.
              hinhAnhXuLy: result.hinhAnhXuLy ?? hinhAnhXuLy,
            }
          : item
      )
    );
  };

  const handleResetData = () => {
    fetchItems();
  };

  const feedbackItems = items.filter((x) => x.danhMuc !== 'Chia sẻ cộng đồng ấp');
  const completedCount = feedbackItems.filter((x) => x.trangThai === 'Đã hoàn thành').length;

  return (
    <div className={`min-h-screen flex flex-col font-sans antialiased ${isDarkMode ? 'dark bg-slate-900 text-slate-100 selection:bg-sky-500 selection:text-white' : 'bg-slate-100/70 text-slate-800 selection:bg-sky-500 selection:text-white'}`}>
      {/* Header & Tabs */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        totalCount={feedbackItems.length}
        completedCount={completedCount}
        themeColor={themeColor}
        setThemeColor={setThemeColor}
        isDarkMode={isDarkMode}
        setIsDarkMode={setIsDarkMode}
        isLoading={isLoading}
        hasError={!!fetchError}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {fetchError && (
          <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl shadow-sm text-sm font-medium">
            ⚠️ {fetchError}
            <div className="mt-2 text-xs font-normal text-rose-600 space-y-1">
              <p>1. Hãy kiểm tra lại file Code.gs của dự án Google Apps Script, đảm bảo bạn đã thêm hàm <code>doPost(e)</code>.</p>
              <p>2. Chọn <strong>Deploy &gt; Manage deployments</strong>, nhấn vào biểu tượng cây bút chì, chọn <strong>New version</strong> và nhấn Deploy.</p>
            </div>
          </div>
        )}

        {activeTab === 'citizen_submit' && (
          <CitizenForm
            onSubmit={handleCreateItem}
            onSuccessNavigate={() => setActiveTab('public_list')}
          />
        )}

        {activeTab === 'public_list' && (
          <PublicList
            items={items}
            onOpenImageModal={(url) => setSelectedImageUrl(url)}
          />
        )}

        {activeTab === 'admin_manage' && (
          <AdminPanel
            items={items}
            isAuthenticated={!!adminToken}
            notice={adminNotice}
            onLogin={handleAdminLogin}
            onLogout={handleAdminLogout}
            onUpdateItem={handleUpdateItem}
            onOpenImageModal={(url) => setSelectedImageUrl(url)}
          />
        )}

        {activeTab === 'dashboard' && <DashboardView items={items} />}
      </main>

      {/* Image Modal Preview */}
      <ImageModal
        imageUrl={selectedImageUrl}
        onClose={() => setSelectedImageUrl(null)}
      />

      {/* Footer */}
      <footer className={`${isDarkMode ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'} border-t mt-12 text-xs py-6`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col xl:flex-row items-center text-center xl:text-left justify-between gap-4">
          <div className={`flex items-center gap-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
            <Building className={`w-4 h-4 ${themeColor === 'red' ? 'text-red-600' : 'text-sky-600'}`} />
            <span>
              <strong>Hệ thống tiếp nhận ý kiến, kiến nghị của Đoàn viên, Hội viên và nhân dân Xã An Thới Đông</strong>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
            <button
              onClick={handleResetData}
              className={`${isDarkMode ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'} flex items-center gap-1 whitespace-nowrap transition`}
              title="Tải lại dữ liệu"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Tải lại dữ liệu</span>
            </button>

            <span className={`hidden sm:inline ${isDarkMode ? 'text-slate-700' : 'text-slate-300'}`}>|</span>

            <span className={isDarkMode ? 'text-slate-500' : 'text-slate-400'}>
              Hotline: 0377 783 877. Địa chỉ: Lý Nhơn, ấp Lý Thái Bửu, xã An Thới Đông, TP. Hồ Chí Minh
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
