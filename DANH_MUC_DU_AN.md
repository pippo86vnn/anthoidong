# Danh mục dự án — thư mục `mttqbinhtien`

> Lập ngày 2026-12-06. Chỉ khảo sát, không sửa file nào.
> "Lần sửa gần nhất" lấy theo commit git cuối cùng chạm vào file. Nếu file không nằm trong git thì lấy theo ngày sửa file trên đĩa.
> Thư mục là **một repo git duy nhất** (nhánh `main`, 8 commit, từ 2026-09-21 đến 2026-12-02). Trong đó có 1 ứng dụng chính và 3 thành phần/di sản liên quan. **Không có** dự án Python, n8n hay workflow tự động nào.

## Bảng tổng hợp

| # | Dự án | Mục đích | Công nghệ | File chính | Mức độ hoàn thiện | Lần sửa gần nhất |
|---|---|---|---|---|---|---|
| 1 | **Dashboard UB MTTQ xã An Thới Đông** (ứng dụng chính) | Kênh để người dân, đoàn viên, hội viên gửi góp ý, phản ánh, kiến nghị. Có danh sách tra cứu công khai, trang cán bộ xử lý (PIN) và dashboard thống kê theo 8 ấp và 6 danh mục | React 19 + TypeScript, Vite 6, Tailwind 4, Recharts, lucide-react, motion. Tạo từ Google AI Studio. Đã có bản build trong `dist/` | `src/App.tsx`, `src/components/*.tsx` (Dashboard, CitizenForm, PublicList, AdminPanel, Header, ImageModal), `src/types.ts`, `vite.config.ts`, `metadata.json` | **~80% – đang chạy được.** Đủ 4 tab, đã chỉnh để deploy sau Traefik. Còn tồn tại: PIN admin viết cứng ở frontend (`123456`/`admin`/`tanthuan`); API không xác thực; SĐT người gửi bị trả về công khai; ảnh base64 lưu thẳng vào ô Sheet (giới hạn ~50k ký tự); README và `.env.example` vẫn là mẫu Gemini, không dùng | **2026-12-02** — commit `7e0348a` "Hide default admin PIN, separate community sharing stats…" (bản build `dist/` cùng thời điểm) |
| 2 | **Backend Google Apps Script (API cho #1)** | Đọc/ghi Google Sheet thông qua `doPost` với các action `getAll`, `create`, `updateAdmin` | Google Apps Script (Web App) + Google Sheets | `google-apps-script-api.js` (chỉ là **đoạn mẫu** để dán vào `Code.gs`). Mã `Code.gs` thật **không có** trong thư mục; app gọi URL deployment `AKfycbwfwGys…` | **~40% – mới là khung.** `create` dùng biến `newId` chưa khai báo; `updateAdmin` không truyền `canBoXuLy` và `hinhAnhXuLy` mà frontend gửi lên; không kiểm tra quyền | 2026-09-21 — commit đầu `8be30e1` (file trên đĩa: 2026-08-22) |
| 3 | **Phản ánh hạ tầng Bình Tiên / Tân Thuận** (phiên bản cũ) | Tiền thân của #1: tiếp nhận phản ánh hạ tầng đô thị (đường xá, cấp thoát nước, điện, cây xanh, lòng lề đường) cho phường Bình Tiên | Google Apps Script HtmlService, Tailwind CDN, Chart.js, Font Awesome | `raw.html`: bản **lưu lại trang đã render** (không phải mã nguồn). Hàm server ghi nhận trong trang: `doGet`, `generateId`, `saveImageToDrive`, `getHeaders`, `addPhanAnh`, `updateTrangThaiAdmin`, `getAllData` (chưa có `doPost`) | **Ngừng phát triển – chỉ để tham khảo.** Mã nguồn `.gs` không có ở đây. Trong bản lưu, dòng `<?!= include('javascript') ?>` không được render, tức phần JS của trang không được nạp lúc chụp | 2026-09-21 — commit đầu `8be30e1` (file trên đĩa: 2026-08-22) |
| 4 | **Script thử kết nối API** | Kiểm tra nhanh xem Web App Apps Script có trả về dữ liệu không | Node.js (`fetch`) | `test.js` (5 dòng); `scripts.js` **rỗng** | **Nháp / bỏ dở.** Gọi `GET ?action=getAll` tới một URL deployment **khác** (`AKfycbye3X…`), trong khi backend #2 chỉ xử lý `POST` | 2026-09-21 — commit đầu `8be30e1` (file trên đĩa: 2026-08-22) |

## Ghi chú thêm

- **Quan hệ giữa các dự án:** #3 (Apps Script thuần, phường Bình Tiên) → được viết lại thành #1 (React, xã An Thới Đông). #1 dùng #2 làm backend; #4 là công cụ thử #2.
- **Có 3 URL Apps Script khác nhau** trong thư mục: `AKfycbwfwGys…` (app đang dùng), `AKfycbye3X…` (test.js), `AKfycbwQq1Rs…` (raw.html). Nên xác nhận URL nào còn hoạt động.
- **Dấu vết bản cũ còn trong #1:** localStorage key `phan_anh_tan_thuan_items_v1`, PIN `tanthuan`, `src/data/initialData.ts` (dữ liệu mẫu, không được dùng).
- **Thư mục không theo dõi bởi git:** `dist/` (bản build 2026-12-02), `node_modules/`, `assets/.aistudio/` (chỉ có `.gitignore`).
- **Lịch sử commit:** 7 commit ngày 2026-09-21 (khởi tạo, sửa footer, cấu hình Traefik, đổi tên ấp, tiêu đề, tên cán bộ) và 1 commit ngày 2026-12-02.
