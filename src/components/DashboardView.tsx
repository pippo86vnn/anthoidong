import React, { useState, useEffect, useMemo } from 'react';
import { PhanAnhItem, DANH_MUC_LIST, DanhMucPhanAnh } from '../types';
import { 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip, 
  Legend, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid 
} from 'recharts';
import { Activity, AlertTriangle, CheckCircle2, Clock, MapPin, Flame, Award, Image as ImageIcon, Users } from 'lucide-react';

interface DashboardViewProps {
  items: PhanAnhItem[];
}

const COMMUNITY_CATEGORY: DanhMucPhanAnh = 'Chia sẻ cộng đồng ấp';
const FEEDBACK_CATEGORIES: DanhMucPhanAnh[] = DANH_MUC_LIST.filter((dm) => dm !== COMMUNITY_CATEGORY);

const CATEGORY_COLORS: Record<DanhMucPhanAnh, string> = {
  'Kinh tế, Hạ tầng và Đô thị': '#0284c7', // Sky blue
  'An ninh trật tự': '#e11d48', // Rose
  'Văn hóa - Xã hội': '#f59e0b', // Amber
  'Cải cách hành chính': '#6366f1', // Indigo
  'Chia sẻ cộng đồng ấp': '#10b981', // Emerald
  'Khác': '#8b5cf6', // Purple
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Hiệu ứng đếm số ngắn (0,8 giây); bỏ hẳn nếu người dùng bật "giảm chuyển động" trong máy.
const AnimatedNumber = ({ value, duration = 800 }: { value: number; duration?: number }) => {
  const [currentValue, setCurrentValue] = useState(() => (prefersReducedMotion() ? value : 0));

  useEffect(() => {
    if (value === 0 || prefersReducedMotion()) {
      setCurrentValue(value);
      return;
    }
    
    let startTime: number | null = null;
    let animationFrameId: number;
    
    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = timestamp - startTime;
      const percentage = Math.min(progress / duration, 1);
      
      const easeOutQuart = 1 - Math.pow(1 - percentage, 4);
      
      setCurrentValue(Math.floor(value * easeOutQuart));
      
      if (progress < duration) {
        animationFrameId = requestAnimationFrame(animate);
      } else {
        setCurrentValue(value);
      }
    };
    
    animationFrameId = requestAnimationFrame(animate);
    
    return () => cancelAnimationFrame(animationFrameId);
  }, [value, duration]);

  return <>{currentValue}</>;
};

export const DashboardView: React.FC<DashboardViewProps> = ({ items }) => {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Các số liệu chỉ phụ thuộc vào items: tính lại khi dữ liệu đổi, không tính lại ở mỗi lần render.
  const {
    feedbackItems,
    total,
    newCount,
    processCount,
    doneCount,
    resolutionRate,
    communityTotal,
    communityByAp,
    latestCommunityItems,
    categoryData,
    hotspotData,
    pendingAllCount,
    urgentPendingItems,
    completedWithImages,
  } = useMemo(() => {
    // Tách riêng "Chia sẻ cộng đồng ấp" (đóng góp cộng đồng, không tính vào phản ánh & điểm nóng)
    const feedbackItems = items.filter((x) => x.danhMuc !== COMMUNITY_CATEGORY);
    const communityItems = items.filter((x) => x.danhMuc === COMMUNITY_CATEGORY);

    const total = feedbackItems.length;
    const newCount = feedbackItems.filter((x) => x.trangThai === 'Mới tiếp nhận').length;
    const processCount = feedbackItems.filter((x) => x.trangThai === 'Đang xử lý').length;
    const doneCount = feedbackItems.filter((x) => x.trangThai === 'Đã hoàn thành').length;
    const resolutionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    const communityTotal = communityItems.length;
    const communityNeighborhoodMap: Record<string, number> = {};
    communityItems.forEach((item) => {
      communityNeighborhoodMap[item.khuPho] = (communityNeighborhoodMap[item.khuPho] || 0) + 1;
    });
    const communityByAp = Object.entries(communityNeighborhoodMap)
      .map(([khuPho, count]) => ({ khuPho, count }))
      .sort((a, b) => b.count - a.count);
    const latestCommunityItems = communityItems.slice(0, 4);

    // Category statistics data for Pie Chart (chỉ 5 danh mục phản ánh, không gồm Chia sẻ cộng đồng ấp)
    const categoryData = FEEDBACK_CATEGORIES.map((dm) => {
      const count = feedbackItems.filter((x) => x.danhMuc === dm).length;
      return {
        name: dm,
        value: count,
        color: CATEGORY_COLORS[dm]
      };
    }).filter((x) => x.value > 0);

    // Top Neighborhoods Hotspot data for Bar Chart (không tính Chia sẻ cộng đồng ấp)
    const neighborhoodMap: Record<string, number> = {};
    feedbackItems.forEach((item) => {
      neighborhoodMap[item.khuPho] = (neighborhoodMap[item.khuPho] || 0) + 1;
    });

    const hotspotData = Object.entries(neighborhoodMap)
      .map(([khuPho, count]) => ({ khuPho, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5); // Top 5

    // Pending items feed (bao gồm cả phản ánh, góp ý, chia sẻ mới tiếp nhận chờ xử lý)
    const pendingAllItems = items.filter((x) => x.trangThai === 'Mới tiếp nhận');
    const pendingAllCount = pendingAllItems.length;
    const urgentPendingItems = pendingAllItems.slice(0, 4);
    
    // Completed items with images (chỉ tính phản ánh/sự cố đã xử lý)
    const completedWithImages = feedbackItems
      .filter((x) => x.trangThai === 'Đã hoàn thành' && ((x.hinhAnhXuLy && x.hinhAnhXuLy.length > 10) || (x.hinhAnh && x.hinhAnh.length > 10)))
      .slice(0, 4);

    return {
      feedbackItems,
      total,
      newCount,
      processCount,
      doneCount,
      resolutionRate,
      communityTotal,
      communityByAp,
      latestCommunityItems,
      categoryData,
      hotspotData,
      pendingAllCount,
      urgentPendingItems,
      completedWithImages,
    };
  }, [items]);

  const drilldownData = useMemo(() => {
    // Drilldown data for selected category
    const drilldownMap: Record<string, number> = {};
    if (selectedCategory) {
      feedbackItems.filter(item => item.danhMuc === selectedCategory).forEach(item => {
        drilldownMap[item.khuPho] = (drilldownMap[item.khuPho] || 0) + 1;
      });
    }
    const data = Object.entries(drilldownMap)
      .map(([khuPho, count]) => ({ khuPho, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Show top 10
    return data;
  }, [feedbackItems, selectedCategory]);

  const maskName = (name: string) => {
    if (!name) return '***';
    if (name.includes('*')) return name; // dữ liệu công khai đã được Apps Script che sẵn
    return name.trim().split(' ').map(p => '*'.repeat(p.length)).join(' ');
  };

  const maskPhone = (phone: string) => {
    if (!phone) return '***';
    return '*'.repeat(phone.trim().length);
  };

  return (
    <div className="space-y-6">
      {/* Stat Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-400">Tổng phản ánh</p>
            <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1"><AnimatedNumber value={total} /></h3>
            <p className="text-2xs text-slate-500 mt-1">Toàn Xã An Thới Đông</p>
          </div>
          <div className="w-11 h-11 bg-sky-50 text-sky-600 rounded-2xl hidden sm:flex items-center justify-center text-xl font-bold shrink-0">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-rose-600">Mới tiếp nhận</p>
            <h3 className="text-2xl sm:text-3xl font-black text-rose-700 mt-1"><AnimatedNumber value={newCount} /></h3>
            <p className="text-2xs text-rose-600/80 mt-1">Cần khảo sát ngay</p>
          </div>
          <div className="w-11 h-11 bg-rose-100 text-rose-600 rounded-2xl hidden sm:flex items-center justify-center font-bold shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-amber-600">Đang xử lý</p>
            <h3 className="text-2xl sm:text-3xl font-black text-amber-700 mt-1"><AnimatedNumber value={processCount} /></h3>
            <p className="text-2xs text-amber-600/80 mt-1">Đang tiếp nhận</p>
          </div>
          <div className="w-11 h-11 bg-amber-100 text-amber-600 rounded-2xl hidden sm:flex items-center justify-center font-bold shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-emerald-600">Đã hoàn thành</p>
            <h3 className="text-2xl sm:text-3xl font-black text-emerald-700 mt-1"><AnimatedNumber value={doneCount} /></h3>
            <p className="text-2xs text-emerald-600/80 mt-1">Đã hoàn thành</p>
          </div>
          <div className="w-11 h-11 bg-emerald-100 text-emerald-600 rounded-2xl hidden sm:flex items-center justify-center font-bold shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-sky-200 bg-sky-50/20 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-sky-600">Tỉ lệ giải quyết</p>
            <h3 className="text-2xl sm:text-3xl font-black text-sky-800 mt-1"><AnimatedNumber value={resolutionRate} />%</h3>
            <p className="text-2xs text-sky-600/80 mt-1">Chỉ số hoàn thành</p>
          </div>
          <div className="w-11 h-11 bg-sky-100 text-sky-700 rounded-2xl hidden sm:flex items-center justify-center font-bold shrink-0">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/30 dark:bg-teal-950/20 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-teal-700 dark:text-teal-400">Chia sẻ cộng đồng ấp</p>
            <h3 className="text-2xl sm:text-3xl font-black text-teal-800 dark:text-teal-300 mt-1"><AnimatedNumber value={communityTotal} /></h3>
            <p className="text-2xs text-teal-600/80 dark:text-teal-400/80 mt-1">Không tính điểm nóng</p>
          </div>
          <div className="w-11 h-11 bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300 rounded-2xl hidden sm:flex items-center justify-center font-bold shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Completed with images */}
      {completedWithImages.length > 0 && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-600" />
              Những góp ý, phản ánh đã xử lý
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {completedWithImages.map((item, index) => (
              <div key={item.id} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 flex flex-col">
                <div className="h-32 bg-slate-100 dark:bg-slate-900 relative">
                  <img src={item.hinhAnhXuLy || item.hinhAnh} alt={item.noiDung} className="w-full h-full object-cover" />
                  <div className="absolute top-2 right-2 bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded text-2xs font-bold border border-emerald-200 shadow-sm">
                    Đã hoàn thành
                  </div>
                </div>
                <div className="p-3 bg-white dark:bg-slate-800 flex-1">
                  <p className="text-2xs font-bold text-slate-800 dark:text-slate-200 line-clamp-1">{item.danhMuc}</p>
                  <p className="text-2xs text-slate-500 mt-1 flex items-center gap-1"><MapPin className="w-3 h-3 text-emerald-600" /> {item.khuPho}</p>
                  <p className="text-2xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1 italic">"{item.noiDung}"</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Breakdown Pie Chart */}
        <div className="bg-white dark:bg-slate-800 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-sky-100 text-sky-700">📊</span>
              Phân bổ phản ánh theo 5 Danh mục
            </h3>
          </div>

          <div className="h-96 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius="45%"
                  outerRadius="75%"
                  paddingAngle={4}
                  dataKey="value"
                  label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                  labelLine={false}
                  className="text-2xs cursor-pointer"
                  onClick={(data, index) => {
                    if (data && data.name) {
                      setSelectedCategory(selectedCategory === data.name ? null : data.name);
                    }
                  }}
                >
                  {categoryData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={entry.color} 
                      className="hover:opacity-80 transition-opacity outline-none"
                      stroke={selectedCategory === entry.name ? '#333' : '#fff'}
                      strokeWidth={selectedCategory === entry.name ? 2 : 1}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number) => [`${value} phản ánh`, 'Số lượng']}
                  contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '15px' }}
                />
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '14px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Neighborhood Hotspots Bar Chart */}
        <div className="bg-white dark:bg-slate-800 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-rose-100 text-rose-700">🔥</span>
              Top 5 Ấp về lượng góp ý
            </h3>
            <span className="text-2xs text-slate-400">Không tính chia sẻ cộng đồng</span>
          </div>

          <div className="h-96 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hotspotData} margin={{ top: 20, right: 20, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                {/* Bỏ chữ "Ấp " và xoay nhãn để 5 tên ấp không chồng lên nhau trên màn hình điện thoại; tooltip vẫn hiện tên đầy đủ. */}
                <XAxis
                  dataKey="khuPho"
                  interval={0}
                  angle={-45}
                  textAnchor="end"
                  height={92}
                  tick={{ fontSize: 14 }}
                  tickFormatter={(name: string) => name.replace(/^Ấp\s+/, '')}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 14 }} />
                <Tooltip
                  formatter={(value: number) => [`${value} phản ánh`, 'Số lượng']}
                  contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '15px' }}
                />
                <Bar dataKey="count" name="Số phản ánh" radius={[8, 8, 0, 0]}>
                  {hotspotData.map((entry, index) => {
                    const colors = ['#ef4444', '#f87171', '#ea580c', '#fb923c', '#3b82f6'];
                    return <Cell key={`cell-${index}`} fill={colors[index] || '#3b82f6'} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Drilldown Category Chart */}
      {selectedCategory && (
        <div className="bg-white dark:bg-slate-800 p-5 sm:p-6 rounded-2xl border border-sky-200 dark:border-sky-800 shadow-sm space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <span className="p-1.5 rounded-lg text-white" style={{ backgroundColor: CATEGORY_COLORS[selectedCategory] || '#0ea5e9' }}>
                <Activity className="w-4 h-4" />
              </span>
              Chi tiết: {selectedCategory} theo Ấp
            </h3>
            <button 
              onClick={() => setSelectedCategory(null)}
              className="text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-lg transition"
            >
              Đóng chi tiết
            </button>
          </div>

          {drilldownData.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-10">Không có dữ liệu cho danh mục này.</p>
          ) : (
            <div className="h-64 sm:h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={drilldownData} margin={{ top: 20, right: 20, left: -20, bottom: 5 }} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 14 }} />
                  <YAxis type="category" dataKey="khuPho" width={130} tick={{ fontSize: 14 }} />
                  <Tooltip
                    formatter={(value: number) => [`${value} trường hợp`, 'Số lượng']}
                    contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '15px' }}
                  />
                  <Bar dataKey="count" name="Số phản ánh" radius={[0, 8, 8, 0]} fill={CATEGORY_COLORS[selectedCategory] || '#0ea5e9'} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Independent Section: Chia sẻ cộng đồng ấp */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-teal-200 dark:border-teal-800 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700 pb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-600" />
            Chia sẻ cộng đồng ấp
          </h3>
          <span className="text-xs bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300 font-bold px-2.5 py-0.5 rounded-full w-fit">
            {communityTotal} lượt chia sẻ · Đóng góp cộng đồng
          </span>
        </div>

        {communityTotal === 0 ? (
          <p className="text-xs text-slate-400 italic text-center py-4">
            Chưa có lượt chia sẻ cộng đồng ấp nào được gửi.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Phân bổ theo Ấp */}
            <div className="flex flex-wrap gap-2">
              {communityByAp.map((entry) => (
                <span
                  key={entry.khuPho}
                  className="inline-flex items-center gap-1.5 text-xs bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 px-3 py-1 rounded-full font-medium"
                >
                  <MapPin className="w-3 h-3 text-teal-600" />
                  {entry.khuPho}: <strong>{entry.count}</strong>
                </span>
              ))}
            </div>

            {/* Danh sách chia sẻ mới nhất */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {latestCommunityItems.map((item, index) => (
                <div
                  key={`${item.id}-${index}`}
                  className="bg-teal-50/40 dark:bg-teal-950/20 border border-teal-200/80 dark:border-teal-800/70 rounded-xl p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-teal-900 dark:text-teal-200">
                    <span className="font-mono bg-teal-100 dark:bg-teal-900/60 px-2 py-0.5 rounded text-2xs">
                      {item.id}
                    </span>
                    <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400 font-normal text-2xs">
                      <MapPin className="w-3 h-3 text-teal-600" /> {item.khuPho}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    🤝 {item.danhMuc} - Người gửi: {maskName(item.nguoiGui)} ({maskPhone(item.soDienThoai)})
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 line-clamp-2 italic">"{item.noiDung}"</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Priority Alert List for Pending Items */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-600 animate-pulse" />
            Danh sách góp ý mới tiếp nhận
          </h3>
          <span className="text-xs bg-rose-100 text-rose-700 font-bold px-2.5 py-0.5 rounded-full">
            {pendingAllCount} Phản ánh, góp ý, chia sẻ chờ xử lý
          </span>
        </div>

        {urgentPendingItems.length === 0 ? (
          <p className="text-xs text-slate-400 italic text-center py-4">
            Tuyệt vời! Hiện tại không có phản ánh, góp ý, chia sẻ tồn đọng mới tiếp nhận.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {urgentPendingItems.map((item, index) => (
              <div
                key={`${item.id}-${index}`}
                className="bg-rose-50/40 border border-rose-200/80 rounded-xl p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between font-bold text-rose-900">
                  <span className="font-mono bg-rose-100 px-2 py-0.5 rounded text-2xs">
                    {item.id}
                  </span>
                  <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400 font-normal text-2xs">
                    <MapPin className="w-3 h-3 text-rose-600" /> {item.khuPho}
                  </span>
                </div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  🏷️ {item.danhMuc}{item.danhMuc === COMMUNITY_CATEGORY && ` - Người gửi: ${maskName(item.nguoiGui)} (${maskPhone(item.soDienThoai)})`}
                </div>
                <p className="text-slate-600 dark:text-slate-400 line-clamp-2 italic">"{item.noiDung}"</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
