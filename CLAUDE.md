# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Tổng quan

Dashboard tiếp nhận góp ý, phản ánh, kiến nghị của **Ủy ban MTTQ Việt Nam xã An Thới Đông** (TP. Hồ Chí Minh). Đây là SPA React được sinh từ Google AI Studio. Dữ liệu nằm trên **Google Sheet** (tab `DuLieuPhanAnh`), đọc/ghi qua một **Google Apps Script Web App**. Không có server riêng và không có cơ sở dữ liệu nào khác.

Giao diện, nội dung và comment đều bằng **tiếng Việt**; giữ nguyên ngôn ngữ này khi sửa.

## Lệnh

```bash
npm install
npm run dev       # Vite dev server, cổng 3000, host 0.0.0.0
npm run build     # build ra dist/
npm run preview   # chạy thử bản build, cổng 3000
npm run lint      # = tsc --noEmit (dự án chỉ có kiểm tra kiểu này)
```

- **Không có test** và không có ESLint/Prettier. Muốn kiểm tra thì dùng `npm run lint` và chạy thử bằng `npm run dev`.
- `npm run lint` phải sạch lỗi trước khi commit. Lưu ý `vite build` **không** kiểm tra kiểu, nên build thành công chưa có nghĩa là hết lỗi kiểu.
- Nút "⚡ Mẫu nhập thử" trong form chỉ hiện ở `npm run dev` (`import.meta.env.DEV`); bản build không có.
- Repo có cả `package-lock.json` lẫn `bun.lock`. Dùng npm.

## Kiến trúc

- **Toàn bộ state và lời gọi API nằm trong `src/App.tsx`.** Các component chỉ nhận props, không tự gọi mạng. Mặc định mở tab `dashboard`. Điều hướng chỉ là state `activeTab` (`TabType` trong `src/types.ts`), không có router.
- **API Apps Script:** chỉ một endpoint `GAS_URL` (viết cứng trong `App.tsx`). Mọi lời gọi đều đi qua `postToGas()` trong `App.tsx`: `POST` body JSON, header `Content-Type: text/plain;charset=utf-8`. Header này **cố ý** dùng để tránh CORS preflight, vì Apps Script không trả lời được `OPTIONS`; đừng đổi sang `application/json`. Các action:
  - `getAll` → `PhanAnhItem[]` **bản công khai đã che ở server**: không có SĐT, không có `viTri`, họ tên để trống với phản ánh, góp ý (theo yêu cầu của xã) và dạng `N*** V***` với tin "Chia sẻ cộng đồng ấp", vị trí GPS kiểu cũ bị cắt khỏi `noiDung`.
  - `create` (`data`) → `{ success, id }`. ID do server sinh.
  - `login` (`pin`) → `{ success, token }`. Token lưu trong `CacheService` 6 giờ; sai 10 lần thì khóa đăng nhập 10 phút.
  - `getAdmin` (`token`) → `{ success, items }` dữ liệu đầy đủ. `updateAdmin` (`token, id, trangThai, phanHoiAdmin, canBoXuLy, hinhAnhXuLy`) → `{ success, hinhAnhXuLy }`. Token sai hoặc hết hạn thì trả `{ authError: true }`. `logout` (`token`).
  - Frontend giữ token trong `sessionStorage` (`mttq_admin_token`). Có token thì `fetchItems` gọi `getAdmin`, không thì gọi `getAll`.
- **Mã backend nằm ở `apps-script/Code.gs`** (bản gốc trên Apps Script là `Mã.gs`). Repo chỉ giữ bản sao; muốn có hiệu lực thì phải dán vào trình chỉnh sửa Apps Script rồi **Deploy → Manage deployments → New version**. Hàm nội bộ phải có dấu `_` ở cuối tên, vì hàm không có `_` gọi được từ bên ngoài bằng `google.script.run`. Bí mật (`ADMIN_PIN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_EMAIL`, các khóa `ZALO_*`) nằm trong **Script Properties**, không được viết vào code. `google-apps-script-api.js` là đoạn mẫu cũ, đã lỗi thời.
- Khi tạo phản ánh, server còn gửi thông báo Telegram, Gmail và Zalo cho cán bộ (kèm SĐT và vị trí). Mỗi kênh chỉ chạy khi đã khai báo Script Properties tương ứng; lỗi thông báo chỉ ghi `Logger`, không làm hỏng việc lưu phản ánh.
  - **Zalo** dùng **Zalo Bot** (`bot-api.zaloplatforms.com/bot{ZALO_BOT_TOKEN}/sendMessage`, cách dùng giống bot Telegram), **không phải Zalo OA**. Tin văn bản thuần, tối đa 2000 ký tự. Hai đích (mỗi đích nhận nhiều id cách nhau dấu phẩy), theo yêu cầu của xã: `ZALO_GROUP_ID` là nhóm Zalo **chỉ gồm cán bộ phụ trách xử lý**, nhận tin **đầy đủ** (họ tên, SĐT, vị trí) để liên hệ người dân mà không cần đăng nhập; `ZALO_CHAT_ID` là chat riêng, nhận tin **đã che** (`maskName_`, không SĐT, không vị trí, cắt GPS kiểu cũ khỏi nội dung). Không thêm người ngoài nhóm xử lý vào nhóm nhận tin đầy đủ. Mỗi tin tính vào hạn mức tháng của bot.
  - Hàm `thuGuiZalo` (gửi thử) và `layChatIdZalo` (đọc `getUpdates`, in chat_id kèm loại `PRIVATE`/`GROUP`) cố ý **không** có dấu `_` để chọn được trong trình chỉnh sửa. Web app không phục vụ trang HTML nên `google.script.run` không gọi được chúng.
- **Mô hình dữ liệu:** `PhanAnhItem` trong `src/types.ts` ánh xạ theo thứ tự cột A–N của Sheet (`HEADERS` trong `Code.gs`: …, `CanBoXuLy`, `HinhAnhXuLy`, `ViTri`). Đổi tên trường là phải đổi cả Sheet lẫn Apps Script.
- **Danh mục "Chia sẻ cộng đồng ấp"** là nội dung đóng góp, không phải phản ánh. Nó bị loại khỏi tổng số, tỉ lệ giải quyết và biểu đồ điểm nóng (`App.tsx`, `DashboardView.tsx`). Khi thêm thống kê mới, phải giữ đúng cách tách này.
- **Ảnh:** trình duyệt nén ảnh thành data URL JPEG (`src/utils/image.ts`, tối đa 1600px). Apps Script tải ảnh lên Google Drive (chia sẻ "bất kỳ ai có link") và chỉ ghi link `lh3.googleusercontent.com/d/…` vào ô Sheet. Server chỉ nhận data URL hoặc link `https://`. `viTri` chỉ nhận đúng định dạng `https://www.google.com/maps?q=lat,lng`.
- **Xác thực quản trị ở phía server** (action `login`, xem trên). `AdminPanel` không tự kiểm tra mật khẩu.
- Theme (xanh/đỏ "hành chính") và chế độ tối là state trong `App`, không lưu lại. Chế độ tối dùng class `.dark` (`@custom-variant dark` trong `src/index.css`).

## Quy ước code hiện có

- React function component + `React.FC<Props>`, export có tên (`export const X`); riêng `App` là export default. Interface props đặt ngay trên component.
- Định danh nghiệp vụ dùng **tiếng Việt không dấu, camelCase**: `nguoiGui`, `soDienThoai`, `khuPho`, `danhMuc`, `trangThai`, `phanHoiAdmin`, `canBoXuLy`. Giá trị enum là **chuỗi tiếng Việt có dấu** (`'Mới tiếp nhận' | 'Đang xử lý' | 'Đã hoàn thành'`), được so sánh trực tiếp ở nhiều nơi. Đổi chuỗi là phải đổi đồng bộ cả dữ liệu trong Sheet.
- Danh sách 8 ấp (`KHU_PHO_LIST`) và 6 danh mục (`DANH_MUC_LIST`) nằm trong `src/types.ts`. Trường vẫn tên `khuPho` (di sản từ bản "khu phố" cũ) nhưng giá trị là tên ấp.
- Chỉ dùng class Tailwind v4 viết thẳng trong JSX, không có file CSS riêng cho component. Thêm biến thể `dark:` khi tạo giao diện mới. Icon lấy từ `lucide-react`, biểu đồ dùng `recharts`.
- Thời gian là **chuỗi** định dạng `vi-VN` (`dd/MM/yyyy HH:mm:ss`), tạo ở client; không dùng `Date`/ISO trong dữ liệu.
- ID phản ánh có dạng `PA{yyyyMMdd}-{3 số ngẫu nhiên}`, sinh ở client làm dự phòng; nếu server trả về `id` thì dùng `id` đó.
- Hiển thị công khai (tab Tra cứu, Dashboard) phải **ẩn hẳn** họ tên và SĐT ở phản ánh, góp ý; tin "Chia sẻ cộng đồng ấp" thì che bằng `maskName`/`maskPhone`. Hai hàm này hiện bị lặp ở `PublicList.tsx` và `DashboardView.tsx`.
- Alias `@/` trỏ về thư mục gốc repo, nhưng code hiện đang dùng import tương đối.

## Người dùng cuối

- **Người dân, đoàn viên, hội viên** ở 8 ấp của xã An Thới Đông: dùng chủ yếu trên **điện thoại**, nhiều người lớn tuổi, ít kinh nghiệm công nghệ. Họ gửi phản ánh (có thể kèm ảnh chụp và vị trí GPS) và tra cứu tiến độ.
- **Cán bộ xã / MTTQ** (hiện có 2 cán bộ xử lý, tên viết cứng trong `AdminPanel.tsx`): đăng nhập bằng mật khẩu chung (`ADMIN_PIN`), cập nhật trạng thái, ghi phản hồi, đính kèm ảnh kết quả.
- **Lãnh đạo / người xem chung:** chỉ xem tab Dashboard thống kê.

## Dữ liệu cá nhân (phải bảo vệ)

Tham chiếu: Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.

| Trường | Loại | Ghi chú |
|---|---|---|
| `nguoiGui` | Họ tên | Chỉ hiển thị dạng đã che ở phía công khai |
| `soDienThoai` | Số điện thoại | Chỉ hiển thị dạng đã che ở phía công khai; không được trở thành khóa tra cứu công khai |
| `viTri` | Link Google Maps tọa độ GPS người gửi (cột N) | Chỉ cán bộ xem được. Bản cũ từng nối vị trí vào cuối `noiDung` ("📍 Vị trí định vị: …"); server cắt phần này khi trả dữ liệu công khai |
| `noiDung` | Có thể chứa địa chỉ nhà, số nhà, tên người khác | |
| `hinhAnh`, `hinhAnhXuLy` | Ảnh có thể chứa khuôn mặt, biển số, nhà riêng | |
| `canBoXuLy` | Tên cán bộ | Cố ý hiển thị công khai |

Nguyên tắc: **che ở server** (`toPublicItem_` trong `Code.gs`). Dữ liệu đầy đủ chỉ trả về qua `getAdmin` có token. Tìm kiếm công khai (`PublicList`) **không** so khớp theo họ tên hay SĐT. Che ở giao diện (`maskName`/`maskPhone`) chỉ là lớp phụ. Không thêm chỗ nào hiển thị, ghi log hay xuất (export) các trường trên mà chưa che. Không đưa dữ liệu thật vào code, commit hay prompt gửi cho dịch vụ bên ngoài.

## Giới hạn chi phí

- Mục tiêu là **0 đồng**: Google Sheets + Apps Script (tài khoản Google miễn phí) và hosting tĩnh.
- Nếu thêm AI: **ưu tiên Gemini API free tier** (model Flash/Flash-Lite). Gọi từ **phía Apps Script** (`UrlFetchApp`), lưu key trong **Script Properties**; không bao giờ để key trong bundle frontend hay trong biến `VITE_*`. Phải xử lý khi hết quota (HTTP 429) hoặc timeout: tính năng AI chỉ là phụ, lỗi AI không được làm hỏng việc gửi phản ánh. Hãy cache kết quả, tránh gọi lại cho cùng một nội dung.
- Hiện tại **chưa có lời gọi Gemini nào**. `@google/genai`, `express`, `dotenv` trong `package.json` và `GEMINI_API_KEY` trong README/`.env.example` là phần thừa của template AI Studio.
- Lưu ý quota Apps Script bản miễn phí: tối đa 6 phút cho mỗi lần chạy, tối đa 30 lần chạy đồng thời. Không thiết kế tính năng nào cần đọc toàn bộ Sheet nhiều lần hoặc gọi API ngoài trong vòng lặp.

## File khác trong repo

- `raw.html`: bản lưu trang Apps Script của phiên bản cũ "Phản ánh hạ tầng Bình Tiên", chỉ để tham khảo; không phải mã nguồn.
- `test.js`: script Node thử gọi một URL Apps Script **khác** bằng `GET`. `scripts.js` là file rỗng. `src/data/initialData.ts` là dữ liệu mẫu, được import vào `App.tsx` nhưng không dùng đến. `LOCAL_STORAGE_KEY` trong `App.tsx` khai báo nhưng không dùng.
- `metadata.json`: cấu hình của AI Studio (tên app, quyền `geolocation`).
