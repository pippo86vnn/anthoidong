# Rà soát toàn diện — Dashboard MTTQ xã An Thới Đông

> Ngày rà soát: 2026-12-06 · Commit `7e0348a` (nhánh `main`) · Chỉ đọc, không sửa mã nguồn.
> Phạm vi: `src/**`, `google-apps-script-api.js`, `vite.config.ts`, `index.html`, `package.json`, `README.md`, `.env.example`, `test.js`, `raw.html`, `dist/`.
> Có chạy `npx tsc --noEmit` (chỉ kiểm tra, không ghi file) và quét chuỗi khóa API (`AIza…`) trong `src/`, `dist/` và các file gốc.
>
> **Giới hạn:** mã Apps Script thật (`Code.gs`) **không có trong repo**. Các nhận định về backend dựa trên đoạn mẫu `google-apps-script-api.js` và hành vi frontend mong đợi, nên cần đối chiếu lại với `Code.gs` thật.

**Mức độ:** 🔴 Nghiêm trọng (mất dữ liệu, lộ dữ liệu cá nhân, ai cũng sửa được dữ liệu) · 🟠 Nên sửa (lỗi có thật hoặc rủi ro rõ ràng) · ⚪ Tùy chọn (cải thiện).

## Tóm tắt

| Nhóm | 🔴 | 🟠 | ⚪ |
|---|---|---|---|
| 1. Lỗi & logic sai | 3 | 6 | 2 |
| 2. Bảo mật & dữ liệu cá nhân | 4 | 3 | 2 |
| 3. Gemini quota/timeout | 0 | 2 | 1 |
| 4. Hiệu năng & giới hạn Apps Script | 2 | 3 | 2 |
| 5. Trải nghiệm trên điện thoại | 1 | 6 | 3 |
| 6. Khả năng bảo trì | 0 | 5 | 5 |

**5 việc nên làm trước:**
1. Báo lỗi đúng khi gửi phản ánh thất bại (1.1).
2. Nén và giảm kích thước ảnh, hoặc lưu ảnh lên Drive (1.2 / 4.1).
3. Chuyển việc xác thực cán bộ sang Apps Script (2.1, 2.2).
4. `getAll` chỉ trả về dữ liệu đã che cho phía công khai (2.3).
5. Bỏ tọa độ GPS và tìm kiếm theo SĐT khỏi danh sách công khai (2.4).

---

## 1. Lỗi và logic sai

| # | Mức | Vị trí | Vấn đề | Hậu quả / Hướng sửa |
|---|---|---|---|---|
| 1.1 | 🔴 | `src/App.tsx:53-71`, `src/components/CitizenForm.tsx:116-124` | `handleCreateItem` **không ném lỗi** khi thất bại (`success:false`, lỗi mạng, JSON hỏng) mà chỉ `console.error` rồi `return undefined`. `CitizenForm` coi `undefined` là thành công: `setSubmittedId(realId \|\| fallbackId)`. Nhánh `catch` cũng hiện màn hình thành công. | Người dân thấy "GỬI PHẢN ÁNH THÀNH CÔNG!" kèm một mã **không tồn tại trên Sheet**, nên phản ánh mất mà không ai biết. **Sửa:** ném lỗi hoặc trả `{ok:false}`, hiện thông báo lỗi và **giữ nguyên dữ liệu đã nhập** để người dân gửi lại. |
| 1.2 | 🔴 | `CitizenForm.tsx:55-71`, `AdminPanel.tsx:47-63` | Ảnh được đọc nguyên file thành base64, **không giới hạn kích thước, không nén**. Ảnh chụp điện thoại 2–5 MB thành 2,7–7 triệu ký tự, trong khi một ô Google Sheets tối đa ~50.000 ký tự. | `setValue`/`appendRow` báo lỗi (cả phản ánh không lưu được, cộng thêm lỗi 1.1 nên không ai biết) hoặc ảnh bị cắt. **Sửa:** resize bằng canvas về khoảng 1280px, JPEG q≈0,7 (thường < 200 KB). Tốt nhất là lưu ảnh lên Drive và chỉ ghi URL vào Sheet, như bản cũ `saveImageToDrive` trong `raw.html` đã làm. |
| 1.3 | 🔴 | `google-apps-script-api.js:20` | Nếu dán nguyên đoạn mẫu: `newId` **chưa khai báo** (dòng `var newId = …` nằm trong comment), nên phát sinh `ReferenceError`, rơi vào `catch` và trả `success:false`. Hơn nữa, nhánh `create` **không gọi hàm ghi dữ liệu nào**. | Mọi lần gửi đều thất bại (và bị lỗi 1.1 che đi). Cần đối chiếu với `Code.gs` thật. |
| 1.4 | 🟠 | `google-apps-script-api.js:26` | `updateAdmin` chỉ truyền `id, trangThai, phanHoiAdmin`; bỏ qua `canBoXuLy` và `hinhAnhXuLy` mà `App.tsx:100` gửi lên. | Tên cán bộ và ảnh xử lý chỉ hiện nhờ cập nhật lạc quan, **tải lại trang là mất**. Kiểm tra lại `Code.gs` và thêm 2 cột tương ứng. |
| 1.5 | 🟠 | `App.tsx:102-111` | Cập nhật của cán bộ thất bại thì chỉ âm thầm gọi `fetchItems()` để hoàn tác, **không thông báo**. Modal đã đóng ngay từ trước (`AdminPanel.tsx:68`). | Cán bộ tưởng đã lưu. **Sửa:** chờ kết quả rồi mới đóng modal, hoặc hiện thông báo lỗi. |
| 1.6 | 🟠 | `App.tsx:34`, `:59`, `:102` | Không kiểm tra `response.ok`. Apps Script lỗi thường trả về **trang HTML**, khiến `response.json()` ném lỗi `SyntaxError`, và người dùng chỉ thấy thông báo chung chung. | Phân biệt lỗi mạng / lỗi server / lỗi dữ liệu để thông báo đúng. |
| 1.7 | 🟠 | `components/Header.tsx:79` | Hiển thị `Tổng số sự việc: {totalCount}/8`: con số "/8" (số ấp) không liên quan đến tổng số sự việc. | Gây hiểu lầm (ví dụ "37/8"). Bỏ "/8". |
| 1.8 | 🟠 | `Header.tsx:81-83` (props từ `App.tsx:131-140`) | Đèn trạng thái chỉ dựa vào `isLoading`, nên khi `fetchError` có giá trị vẫn hiện **"Đã kết nối"** màu xanh. | Truyền thêm `fetchError` vào và hiện "Mất kết nối". |
| 1.9 | 🟠 | `CitizenForm.tsx:94-98` | ID dự phòng `PA{ngày}-{100..999}`: mỗi ngày chỉ có 900 giá trị, có thể trùng. Repo dùng `key={`${item.id}-${index}`}` (`PublicList.tsx:146`, `AdminPanel.tsx:224`, `DashboardView.tsx:403,445`), dấu hiệu là **ID trùng đã từng xảy ra**. `updateAdmin` theo `id` sẽ sửa nhầm dòng. | Sinh ID ở Apps Script, dùng `LockService` + bộ đếm, hoặc `Utilities.getUuid()`. |
| 1.10 | ⚪ | `CitizenForm.tsx:127-135` | `handleResetForm` không xóa `viTri`, nên lần gửi sau vẫn **dính vị trí GPS của lần trước**. | Thêm `setViTri('')`. |
| 1.11 | ⚪ | `App.tsx:62`, `DashboardView.tsx:91,129,134` | Code giả định dữ liệu đã sắp **mới nhất trước** (`[newItem, ...prev]`, `slice(0,4)` để lấy "mới nhất"), nhưng thứ tự `getAll` phụ thuộc vào Sheet (thường cũ nhất trước). | Sắp xếp rõ ràng theo thời gian, hoặc để server trả về đã đảo thứ tự. |

## 2. Bảo mật: API key, phân quyền Sheet/webapp, dữ liệu cá nhân

| # | Mức | Vị trí | Vấn đề | Hậu quả / Hướng sửa |
|---|---|---|---|---|
| 2.1 | 🔴 | `components/AdminPanel.tsx:31` | PIN **viết cứng ở client**: `'123456'`, `'admin'`, `'tanthuan'`. Ai mở DevTools hoặc xem `dist/assets/index-*.js` cũng thấy. Commit `7e0348a` chỉ ẩn dòng gợi ý PIN, không thay đổi bản chất. `123456` và `admin` là mật khẩu dễ đoán hàng đầu. | Bất kỳ ai cũng vào được trang cán bộ. **Sửa:** kiểm tra PIN/mật khẩu ở Apps Script (lưu hash trong Script Properties) và cấp token ngắn hạn. |
| 2.2 | 🔴 | `App.tsx:97-101`, `google-apps-script-api.js:24-29` | Action `updateAdmin` **không xác thực gì**. Web App phải được deploy "Anyone" để frontend gọi được, nên ai biết URL (có sẵn ở `App.tsx:14` và trong bundle) cũng gửi `POST` đổi trạng thái hay ghi phản hồi giả được. | Dữ liệu chính thức của MTTQ có thể bị giả mạo. **Sửa:** `doPost` kiểm tra token (xem 2.1) trước mọi action ghi; ghi log `id`, thời gian và người sửa vào một tab nhật ký. |
| 2.3 | 🔴 | `App.tsx:29-36` + `getAll` phía Apps Script | `getAll` trả **toàn bộ dữ liệu thô** (họ tên, SĐT đầy đủ, ảnh, nội dung) cho **mọi khách truy cập**. `maskName`/`maskPhone` chỉ che trên giao diện (`PublicList.tsx:56-64`), mở tab Network là thấy hết. | Lộ dữ liệu cá nhân hàng loạt (Nghị định 13/2023/NĐ-CP). **Sửa:** tách 2 action: `getPublic` (đã che/cắt bớt ở server, không kèm SĐT) và `getAdmin` (yêu cầu token). |
| 2.4 | 🔴 | `CitizenForm.tsx:100` → `PublicList.tsx:183-185` | Tọa độ GPS (`https://www.google.com/maps?q=lat,lng`) được **nối vào `noiDung`**, và `noiDung` hiển thị nguyên văn ở danh sách công khai. | Lộ **vị trí nhà riêng** của người gửi cho bất kỳ ai. **Sửa:** lưu vị trí vào cột riêng, chỉ cán bộ xem được. |
| 2.5 | 🟠 | `PublicList.tsx:18-24` | Ô tìm kiếm công khai so khớp trên **SĐT và họ tên thật** (chưa che). Nhập một SĐT bất kỳ là biết người đó có gửi phản ánh không và đã gửi gì. | Dò tìm danh tính người phản ánh. **Sửa:** phía công khai chỉ tra cứu theo **mã ID** (người dân giữ mã); hoặc yêu cầu đúng cả SĐT lẫn mã. |
| 2.6 | 🟠 | `DashboardView.tsx:136-144`, `PublicList.tsx:56-64` | Che SĐT bằng cách giữ nguyên **độ dài** và số từ trong tên (`*** ****`). Không nghiêm trọng nhưng vẫn để lộ cấu trúc tên. | Hiển thị cố định kiểu `N*** A.` / `09******56`, hoặc bỏ hẳn. |
| 2.7 | 🟠 | `Header.tsx:52`, `ImageModal.tsx:200` | Logo tải từ `i.postimg.cc`, ảnh lỗi thay bằng `placehold.co`: phụ thuộc dịch vụ bên thứ ba miễn phí (có thể bị xóa, và lộ IP người xem cho bên thứ ba). | Đặt logo trong `public/`. |
| 2.8 | ⚪ | Quét `src/`, `dist/`, các file gốc | **Không tìm thấy khóa API** (`AIza…`). `vite.config.ts` không `define` `process.env.GEMINI_API_KEY` nên khóa sẽ không bị đóng gói vào bundle. `.gitignore` đã loại `.env*`. | Đạt. Giữ nguyên như vậy (xem nhóm 3). |
| 2.9 | ⚪ | `App.tsx:14`, `test.js:1`, `raw.html` | Có 3 URL deployment Apps Script khác nhau nằm trong repo. URL Web App không phải bí mật, nhưng các deployment cũ có thể **vẫn đang chạy** với code cũ chưa vá. | Vào Apps Script → Manage deployments, **gỡ (archive) các deployment không dùng**. |

## 3. Xử lý lỗi khi Gemini hết quota / timeout

> **Hiện trạng:** dự án **chưa gọi Gemini ở bất kỳ đâu**. Không có import `@google/genai` trong `src/`, và cũng không có trong đoạn mẫu Apps Script. Vì vậy chưa có lỗi quota thực tế, nhưng có các vấn đề liên quan:

| # | Mức | Vị trí | Vấn đề | Hậu quả / Hướng sửa |
|---|---|---|---|---|
| 3.1 | 🟠 | `App.tsx:29`, `:54`, `:97` | Mọi lời gọi `fetch` tới Apps Script **không có timeout** (`AbortController`) và **không thử lại**. Apps Script khởi động nguội mất 3–10 giây; nếu sau này `create` còn gọi Gemini bên trong (Gemini có thể mất hàng chục giây hoặc trả 429), nút "Đang lưu…" có thể treo vô hạn trên mạng 3G. | Thêm timeout khoảng 20–30 giây, thử lại có lùi dần (backoff) cho `getAll`, **không tự thử lại `create`** (tránh tạo bản trùng); hiện thông báo rõ ràng. |
| 3.2 | 🟠 | `package.json` (`@google/genai`), `README.md:16-18`, `.env.example:1-4`, `metadata.json` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`) | Tài liệu yêu cầu `GEMINI_API_KEY` và có sẵn SDK. Người bảo trì sau dễ gọi Gemini **thẳng từ frontend**, làm lộ key và đốt quota. | Khi thêm AI: gọi từ Apps Script (`UrlFetchApp`, `muteHttpExceptions: true`), key lưu trong Script Properties, bắt mã 429/503 và **bỏ qua phần AI** (phản ánh vẫn phải lưu được). Dùng model Flash-Lite free tier, cache theo hash nội dung. Nếu chưa dùng thì gỡ SDK và sửa README. |
| 3.3 | ⚪ | — | Chưa có cơ chế đo hoặc giới hạn lượt dùng. | Nếu thêm AI: đếm số lượt gọi mỗi ngày trong `PropertiesService`, dừng gọi khi gần chạm hạn mức free tier. |

## 4. Hiệu năng và giới hạn Apps Script

| # | Mức | Vị trí | Vấn đề | Hậu quả / Hướng sửa |
|---|---|---|---|---|
| 4.1 | 🔴 | `App.tsx:25-46` + base64 trong Sheet | Mỗi lần mở trang (kể cả chỉ xem Dashboard) đều tải **toàn bộ Sheet kèm mọi ảnh base64**. Chỉ cần vài trăm phản ánh có ảnh là phản hồi lên **hàng chục MB**: tốn dung lượng 4G của người dân; Apps Script đọc chậm (`getValues` với ô lớn), dễ chạm **giới hạn 6 phút** hoặc giới hạn kích thước phản hồi của `ContentService` (~50 MB). | Không trả ảnh trong `getAll` (chỉ trả URL Drive hoặc cờ `coAnh`); thêm phân trang (`offset/limit`) và action thống kê riêng (`getStats`) đã tính sẵn ở server. |
| 4.2 | 🔴 | Apps Script `create` / `generateId` (theo `raw.html`) | Không thấy `LockService` khi ghi. Hai người gửi cùng lúc có thể ghi đè dòng hoặc sinh trùng ID (khớp với dấu hiệu ở 1.9). | Bọc phần ghi trong `LockService.getScriptLock().waitLock(10000)`, dùng `appendRow` (nguyên tử) thay cho `getLastRow()+1`. |
| 4.3 | 🟠 | `App.tsx:48-50` | Không có cache: chuyển tab hay bấm "Tải lại" đều gọi lại toàn bộ. Mỗi lần gọi tốn 1 lần chạy Apps Script; tài khoản miễn phí giới hạn **30 lần chạy đồng thời** và tổng thời gian chạy/ngày. Lúc cao điểm (họp dân, chia sẻ link trên Zalo) dễ bị "Service invoked too many times". | Dùng `CacheService` phía Apps Script (TTL 1–5 phút cho dữ liệu công khai); phía client lưu bản gần nhất vào `localStorage` (key `LOCAL_STORAGE_KEY` đã khai báo sẵn nhưng chưa dùng). |
| 4.4 | 🟠 | `dist/assets/index-*.js` (706 KB chưa nén) | Bundle một khối: `recharts` và toàn bộ app tải ngay từ đầu, không tách chunk. | Dùng `React.lazy` cho `DashboardView`/`AdminPanel`; trên điện thoại cấu hình thấp, thời gian tải giảm rõ rệt. |
| 4.5 | 🟠 | `DashboardView.tsx:34`, `:153-208` | `AnimatedNumber` chạy **4 giây** × 6 thẻ, mỗi khung hình đều `setState` nên toàn bộ Dashboard (gồm cả biểu đồ) render lại khoảng 240 lần. | Tách component để biểu đồ không render lại, rút ngắn còn khoảng 800 ms, tôn trọng `prefers-reduced-motion`. |
| 4.6 | ⚪ | `DashboardView.tsx:74-134`, `PublicList.tsx:16-31`, `AdminPanel.tsx:71-86` | Mọi phép lọc/đếm chạy lại ở mỗi lần render (mỗi phím gõ, mỗi khung hình animation). | `useMemo` theo `items` và các bộ lọc. |
| 4.7 | ⚪ | `PublicList.tsx:143-243` | Hiển thị **toàn bộ** danh sách, không phân trang. | Phân trang hoặc "Xem thêm" khoảng 20 mục. |

## 5. Trải nghiệm người dùng trên điện thoại

| # | Mức | Vị trí | Vấn đề | Hậu quả / Hướng sửa |
|---|---|---|---|---|
| 5.1 | 🔴 | `AdminPanel.tsx:298-299` | Modal "Cập nhật phản ánh" là `fixed … flex items-center` nhưng **không có `max-h` hay `overflow-y-auto`**. Trên điện thoại, nội dung (thông tin, trạng thái, phản hồi, cán bộ, ảnh, nút) cao hơn màn hình, mở bàn phím ra thì **không cuộn được tới nút "Lưu"**. | Cán bộ không cập nhật được trên điện thoại. Thêm `max-h-[90dvh] overflow-y-auto`. |
| 5.2 | 🟠 | `CitizenForm.tsx:231,245,258,279`; `AdminPanel.tsx:111,160,328,346`; `PublicList.tsx:89-125` | Ô nhập dùng `text-sm` (14px) hoặc `text-xs` (12px). **iOS Safari tự phóng to khi chạm vào ô có cỡ chữ < 16px**, làm lệch bố cục. | Dùng `text-base` (16px) cho input/select/textarea trên mobile. |
| 5.3 | 🟠 | `AdminPanel.tsx:200-294` | Bảng 8 cột chỉ cuộn ngang trên điện thoại; nút "Xử lý" nằm ở cột cuối, phải vuốt ngang mới thấy. | Trên `< md`, hiển thị dạng thẻ (card) như `PublicList`. |
| 5.4 | 🟠 | `CitizenForm.tsx:40-52` | `getCurrentPosition` không truyền `{ timeout, enableHighAccuracy, maximumAge }`, nên trên một số máy Android có thể **treo "Đang lấy vị trí…" vô hạn**. Lỗi chỉ báo bằng `alert()` chung chung. | Truyền `timeout: 15000`, thông báo cụ thể theo `error.code` (từ chối quyền / hết thời gian chờ). |
| 5.5 | 🟠 | `CitizenForm.tsx:209-215` | Nút **"⚡ Mẫu nhập thử"** vẫn hiện trên bản chạy thật, đặt ngay cạnh tiêu đề form. | Người dân lớn tuổi bấm nhầm là gửi phản ánh giả (tên "Trần Hoàng Nam", SĐT 0909888777). Ẩn nút khi `import.meta.env.PROD`. |
| 5.6 | 🟠 | `ImageModal.tsx:177-184`, `:168-205` | Link "Mở link gốc" với ảnh base64 (`data:` URL) **bị trình duyệt chặn** khi mở tab mới, nên bấm vào không có gì xảy ra. Modal cũng không đóng được bằng cách chạm ra ngoài hay nút Back/Esc. | Ẩn link khi là `data:`; thêm `onClick` cho nền mờ và lắng nghe phím Esc. |
| 5.7 | 🟠 | `CitizenForm.tsx:85`, `:140-167` | Thiếu kiểm tra định dạng SĐT (chỉ cần không rỗng) và không giữ lại dữ liệu đã nhập nếu lỡ chuyển tab: state nằm trong component, chuyển tab là component bị gỡ nên mất sạch. | Kiểm tra theo `^0\d{9}$`, lưu bản nháp vào `sessionStorage`. |
| 5.8 | ⚪ | `index.html:2` | `<html lang="en">` cho nội dung tiếng Việt: trình đọc màn hình đọc sai, trình duyệt gợi ý dịch. | Đổi thành `lang="vi"`. |
| 5.9 | ⚪ | `Header.tsx:48-113` | Header trên điện thoại chiếm gần nửa màn hình (logo + 3 dòng tiêu đề + 2 cụm badge), nút "Quản trị" chỉ còn biểu tượng. Theme và chế độ tối không được lưu lại. | Thu gọn header trên `< sm`, lưu tùy chọn vào `localStorage`. |
| 5.10 | ⚪ | `DashboardView.tsx:311` | Trục X biểu đồ cột hiển thị tên ấp dài ("Ấp Lý Thái Bửu") với 5 cột trên màn 360px, nhãn chồng lên nhau. | Dùng biểu đồ cột ngang trên mobile, hoặc rút gọn nhãn. |

## 6. Khả năng bảo trì

| # | Mức | Vị trí | Vấn đề | Hướng sửa |
|---|---|---|---|---|
| 6.1 | 🟠 | (ngoài repo) | **Mã backend `Code.gs` không được quản lý phiên bản.** Frontend phụ thuộc chặt vào nó nhưng không thể đối chiếu hay rollback. | Dùng `clasp` để kéo `Code.gs` về thư mục `apps-script/` trong repo. |
| 6.2 | 🟠 | `vite.config.ts:20,26` | `npm run lint` (`tsc --noEmit`) **báo lỗi**: `allowedHosts: true` bị suy kiểu thành `boolean`. Script lint đỏ sẵn thì sẽ không ai để ý lỗi mới. | `allowedHosts: true as const`, hoặc bỏ `defineConfig(() => …)` để dùng dạng object. |
| 6.3 | 🟠 | `PublicList.tsx:56-64` ≡ `DashboardView.tsx:136-144`; badge trạng thái ở `PublicList.tsx:33-54` ≈ `AdminPanel.tsx:252-266`; bộ lọc ở `PublicList.tsx:16-31` ≈ `AdminPanel.tsx:71-86`; upload ảnh ở `CitizenForm.tsx:55-71` ≡ `AdminPanel.tsx:47-63` | Lặp code: sửa một chỗ (ví dụ thêm nén ảnh, đổi cách che SĐT) dễ quên chỗ còn lại. | Gom vào `src/utils/` (mask, lọc, đọc/nén ảnh) và `src/components/StatusBadge.tsx`. |
| 6.4 | 🟠 | `App.tsx:27-118` | Ba lời gọi `fetch` lặp gần như nguyên khối (URL, header, `JSON.stringify`, `json()`). | Viết hàm `callGas(action, payload)` dùng chung, xử lý timeout, `ok` và lỗi ở một chỗ (giải quyết luôn 1.6, 3.1). |
| 6.5 | 🟠 | `AdminPanel.tsx:361-362`, `App.tsx:14`, `App.tsx:202` | Tên cán bộ, URL Apps Script, hotline và địa chỉ viết cứng trong JSX. Đổi cán bộ là phải build lại. | Đưa vào `src/config.ts` hoặc biến `VITE_*` (không bí mật); tốt hơn là đọc danh sách cán bộ từ một tab cấu hình trong Sheet. |
| 6.6 | ⚪ | `App.tsx:3,12`, `src/data/initialData.ts`, `scripts.js`, `test.js`, `raw.html` | Code chết / file thừa: import `INITIAL_PHAN_ANH_DATA` và `LOCAL_STORAGE_KEY` không dùng; `scripts.js` rỗng; `test.js` trỏ URL khác; `raw.html` là bản chụp của app cũ. | Xóa, hoặc chuyển vào `docs/legacy/`. |
| 6.7 | ⚪ | `package.json` | Phụ thuộc thừa: `@google/genai`, `express`, `dotenv`, `motion`, `tsx`, `@types/express` (không có trong `src/`). `vite` khai báo cả ở `dependencies` lẫn `devDependencies`. Có 2 lockfile (`package-lock.json`, `bun.lock`). Tên gói vẫn là `"react-example"`. | Dọn lại, giữ một lockfile. |
| 6.8 | ⚪ | `README.md` | README vẫn là mẫu AI Studio (hướng dẫn đặt `GEMINI_API_KEY`), không nói gì về Apps Script, cấu trúc Sheet hay cách deploy (Traefik). | Viết lại theo nội dung `CLAUDE.md`. |
| 6.9 | ⚪ | `src/types.ts:18,40-49`; `App.tsx:12` | Tên trường `khuPho` nhưng giá trị là ấp; key `phan_anh_tan_thuan…`, PIN `tanthuan`, tiêu đề modal "Cập nhật phản ánh hạ tầng" (`AdminPanel.tsx:302`) là di sản của các bản Tân Thuận / Bình Tiên. | Đổi tên dần (nhớ đồng bộ với Sheet). |
| 6.10 | ⚪ | toàn repo | Không có test, ESLint hay CI. `CATEGORY_CARDS` dùng `icon: any` (`CitizenForm.tsx:10`). | Ít nhất nên có test cho các hàm thuần (mask, thống kê, tách "Chia sẻ cộng đồng ấp") sau khi gom vào `utils`. |

---

*Đã xác minh:* tất cả số dòng đều đối chiếu với commit `7e0348a`. Lỗi `tsc` có output thật. Kết quả quét khóa API: không tìm thấy.
*Chưa xác minh được:* hành vi thật của `Code.gs` (1.3, 1.4, 4.2 dựa trên đoạn mẫu và `raw.html`); chưa chạy app thực tế trên thiết bị di động (nhóm 5 dựa trên đọc mã và hành vi đã biết của trình duyệt).
