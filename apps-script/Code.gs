/**
 * ==============================================================================
 * BACKEND GOOGLE APPS SCRIPT — DASHBOARD UB MTTQ XÃ AN THỚI ĐÔNG
 * File: Code.gs (dán vào file Mã.gs trong trình chỉnh sửa Apps Script)
 * ------------------------------------------------------------------------------
 * - Lưu ảnh vào Google Drive, thông báo Telegram + Email + Zalo khi có phản ánh mới.
 * - Dữ liệu công khai (action "getAll") đã được CHE ở server: không có SĐT,
 *   họ tên chỉ còn chữ cái đầu, không có vị trí GPS.
 * - Thao tác của cán bộ ("getAdmin", "updateAdmin") bắt buộc có token đăng nhập.
 *
 * CẤU HÌNH BẮT BUỘC (Project Settings ⚙️ → Script Properties → Add script property):
 *   ADMIN_PIN           Mật khẩu cán bộ (nên ≥ 8 ký tự, không dùng 123456 / admin)
 *   TELEGRAM_BOT_TOKEN  Token bot Telegram (để trống nếu không dùng)
 *   TELEGRAM_CHAT_ID    Chat ID nhận thông báo
 *   ADMIN_EMAIL         Email nhận thông báo (để trống nếu không dùng)
 *   ZALO_BOT_TOKEN      Token Zalo Bot (để trống nếu không dùng)
 *   ZALO_GROUP_ID       id nhóm Zalo cán bộ xử lý: nhận tin ĐẦY ĐỦ (có SĐT, vị trí)
 *   ZALO_CHAT_ID        chat_id riêng: nhận tin ĐÃ CHE (không SĐT, không vị trí)
 *                       (nhiều id cách nhau dấu phẩy; cách lấy: xem phần "THÔNG BÁO ZALO")
 *
 * Mọi hàm nội bộ đều có dấu "_" ở cuối tên để KHÔNG gọi được bằng google.script.run.
 * Sau khi sửa: Deploy → Manage deployments → ✏️ → Version: New version → Deploy.
 * ==============================================================================
 */

var SHEET_NAME = "DuLieuPhanAnh";
var DRIVE_FOLDER_NAME = "AnhPhanAnh_TanThuan";
var DRIVE_FOLDER_ID = "1h3oGVCzW_JzK5RPrwaKwLvL0lG4VFAIj";

var HEADERS = [
  "ID", "ThoiGian", "NguoiGui", "SoDienThoai", "KhuPho",
  "DanhMuc", "NoiDung", "HinhAnh", "TrangThai", "PhanHoiAdmin",
  "NgayCapNhat", "CanBoXuLy", "HinhAnhXuLy", "ViTri"
];
var NUM_COLS = HEADERS.length; // 14

var TOKEN_TTL_SECONDS = 6 * 60 * 60;   // 6 giờ (tối đa của CacheService)
var MAX_LOGIN_FAILS = 10;               // sai quá số lần này ...
var LOGIN_LOCK_SECONDS = 10 * 60;       // ... thì khóa đăng nhập 10 phút

// Bản cũ nối vị trí vào cuối nội dung; cắt đi khi trả dữ liệu công khai.
var LEGACY_GPS_PATTERN = /\s*📍 Vị trí định vị:[\s\S]*$/;

// ============================== ĐIỂM VÀO WEB APP ==============================

function doGet() {
  return ContentService.createTextOutput("API phản ánh xã An Thới Đông đang hoạt động.");
}

function doPost(e) {
  var result;
  try {
    var params = JSON.parse(e.postData.contents);
    switch (params.action) {
      case "getAll":
        result = getAllData_().map(toPublicItem_);
        break;
      case "create":
        result = addPhanAnh_(params.data || {});
        break;
      case "login":
        result = login_(params.pin);
        break;
      case "getAdmin":
        result = requireAdmin_(params.token) || { success: true, items: getAllData_() };
        break;
      case "updateAdmin":
        result = requireAdmin_(params.token) ||
          updateTrangThaiAdmin_(params.id, params.trangThai, params.phanHoiAdmin, params.canBoXuLy, params.hinhAnhXuLy);
        break;
      case "logout":
        if (params.token) CacheService.getScriptCache().remove("admin_token_" + params.token);
        result = { success: true };
        break;
      default:
        result = { success: false, message: "Action không hợp lệ" };
    }
  } catch (err) {
    result = { success: false, message: err.toString() };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// ============================== CẤU HÌNH & SHEET ==============================

function getConfig_(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || "";
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  ensureHeaders_(sheet);
  return sheet;
}

/** Tạo/bổ sung dòng tiêu đề (thêm cột còn thiếu như CanBoXuLy, HinhAnhXuLy, ViTri). */
function ensureHeaders_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (sheet.getLastRow() > 0 && lastCol >= NUM_COLS) return;
  var current = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  for (var c = 0; c < NUM_COLS; c++) {
    if (!current[c]) sheet.getRange(1, c + 1).setValue(HEADERS[c]);
  }
  sheet.getRange(1, 1, 1, NUM_COLS)
    .setFontWeight("bold").setBackground("#0284c7").setFontColor("#ffffff");
  sheet.setFrozenRows(1);
}

// ============================== ĐĂNG NHẬP CÁN BỘ ==============================

function login_(pin) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get("login_fails") || 0);
  if (fails >= MAX_LOGIN_FAILS) {
    return { success: false, message: "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 10 phút." };
  }

  var adminPin = getConfig_("ADMIN_PIN");
  if (!adminPin) {
    return { success: false, message: "Máy chủ chưa cấu hình ADMIN_PIN trong Script Properties." };
  }

  if (String(pin || "") !== adminPin) {
    cache.put("login_fails", String(fails + 1), LOGIN_LOCK_SECONDS);
    return { success: false, message: "Mật khẩu không đúng." };
  }

  cache.remove("login_fails");
  var token = Utilities.getUuid();
  cache.put("admin_token_" + token, "1", TOKEN_TTL_SECONDS);
  return { success: true, token: token, expiresIn: TOKEN_TTL_SECONDS };
}

/** Trả về null nếu token hợp lệ; ngược lại trả về đối tượng lỗi để gửi cho client. */
function requireAdmin_(token) {
  if (token && CacheService.getScriptCache().get("admin_token_" + token)) return null;
  return { success: false, authError: true, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
}

// ============================== ĐỌC DỮ LIỆU ==============================

/** Dữ liệu ĐẦY ĐỦ (chỉ dùng cho cán bộ đã đăng nhập). Mới nhất đứng trước. */
function getAllData_() {
  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var data = sheet.getRange(2, 1, lastRow - 1, NUM_COLS).getValues();
  var result = [];
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (!row[0]) continue;
    result.push({
      id: String(row[0]),
      thoiGian: formatDate_(row[1]),
      nguoiGui: String(row[2] || ""),
      soDienThoai: String(row[3] || ""),
      khuPho: String(row[4] || ""),
      danhMuc: String(row[5] || ""),
      noiDung: String(row[6] || ""),
      hinhAnh: String(row[7] || ""),
      trangThai: String(row[8] || "Mới tiếp nhận"),
      phanHoiAdmin: String(row[9] || ""),
      ngayCapNhat: formatDate_(row[10]),
      canBoXuLy: String(row[11] || ""),
      hinhAnhXuLy: String(row[12] || ""),
      viTri: String(row[13] || "")
    });
  }
  return result.reverse();
}

/** Bản công khai: bỏ SĐT và vị trí, che họ tên, cắt vị trí GPS cũ khỏi nội dung. */
function toPublicItem_(item) {
  return {
    id: item.id,
    thoiGian: item.thoiGian,
    // Phản ánh, góp ý: không trả tên người gửi ra ngoài. Tin chia sẻ: tên đã che.
    nguoiGui: item.danhMuc === "Chia sẻ cộng đồng ấp" ? maskName_(item.nguoiGui) : "",
    soDienThoai: "",
    khuPho: item.khuPho,
    danhMuc: item.danhMuc,
    noiDung: item.noiDung.replace(LEGACY_GPS_PATTERN, ""),
    hinhAnh: item.hinhAnh,
    trangThai: item.trangThai,
    phanHoiAdmin: item.phanHoiAdmin,
    ngayCapNhat: item.ngayCapNhat,
    canBoXuLy: item.canBoXuLy,
    hinhAnhXuLy: item.hinhAnhXuLy
  };
}

/** "Nguyễn Văn An" → "N*** V*** A***" */
function maskName_(name) {
  var parts = String(name || "").trim().split(/\s+/).filter(String);
  if (!parts.length) return "***";
  return parts.map(function (p) { return p.charAt(0) + "***"; }).join(" ");
}

// ============================== GHI DỮ LIỆU ==============================

function addPhanAnh_(formData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var sheet = getSheet_();
    var now = new Date();
    var timeStr = formatDate_(now);
    var datePrefix = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyyMMdd");
    var seq = sheet.getLastRow();
    var randomNum = Math.floor(100 + Math.random() * 900);
    var newId = "PA" + datePrefix + "-" + seq + "-" + randomNum;

    var hinhAnhUrl = uploadBase64ToDrive_(formData.hinhAnh, newId + "_goc");
    var newRow = [
      newId, timeStr, formData.nguoiGui || "Vô danh", formData.soDienThoai || "",
      formData.khuPho || "", formData.danhMuc || "Khác",
      formData.noiDung || "", hinhAnhUrl, "Mới tiếp nhận", "", timeStr, "", "",
      sanitizeMapUrl_(formData.viTri)
    ];
    formData.viTri = newRow[13]; // để thông báo Telegram/Email/Zalo dùng giá trị đã kiểm tra

    sheet.appendRow(newRow);
    SpreadsheetApp.flush();

    guiEmailThongBao_(newId, formData, hinhAnhUrl);
    guiThongBaoTelegram_(newId, formData, hinhAnhUrl);
    guiThongBaoZalo_(newId, formData, hinhAnhUrl);

    return { success: true, message: "Gửi phản ánh thành công!", id: newId };
  } catch (error) {
    return { success: false, message: "Lỗi lưu dữ liệu: " + error.toString() };
  } finally {
    lock.releaseLock();
  }
}

function updateTrangThaiAdmin_(id, trangThai, phanHoiAdmin, canBoXuLy, hinhAnhXuLy) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var sheet = getSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { success: false, message: "Không tìm thấy dữ liệu" };

    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    var rowIndex = -1;
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(id).trim()) {
        rowIndex = i + 2;
        break;
      }
    }
    if (rowIndex === -1) return { success: false, message: "Không tìm thấy mã: " + id };

    var hinhAnhUrl = uploadBase64ToDrive_(hinhAnhXuLy, id + "_xuly");

    // Cột I..M: TrangThai, PhanHoiAdmin, NgayCapNhat, CanBoXuLy, HinhAnhXuLy
    sheet.getRange(rowIndex, 9, 1, 5).setValues([[
      trangThai, phanHoiAdmin, formatDate_(new Date()), canBoXuLy || "", hinhAnhUrl
    ]]);

    return { success: true, message: "Cập nhật thành công!", hinhAnhXuLy: hinhAnhUrl };
  } catch (error) {
    return { success: false, message: "Lỗi cập nhật: " + error.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ============================== ẢNH (GOOGLE DRIVE) ==============================

function getUploadFolder_() {
  if (DRIVE_FOLDER_ID) return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty("DRIVE_FOLDER_ID");
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (e) {}
  }
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
  props.setProperty("DRIVE_FOLDER_ID", folder.getId());
  return folder;
}

/** Chỉ nhận link Google Maps do frontend tạo (https://www.google.com/maps?q=lat,lng); còn lại bỏ. */
function sanitizeMapUrl_(url) {
  url = String(url || "").trim();
  return /^https:\/\/www\.google\.com\/maps\?q=-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(url) ? url : "";
}

/**
 * Data URL base64 → tải lên Drive, trả link. Link https sẵn có (ảnh cũ) → giữ nguyên.
 * Mọi giá trị khác (ví dụ "javascript:...") → bỏ, vì ảnh được hiển thị dưới dạng link.
 */
function uploadBase64ToDrive_(base64String, fileNamePrefix) {
  base64String = String(base64String || "");
  if (base64String.indexOf("base64,") === -1) return /^https:\/\//.test(base64String) ? base64String : "";
  try {
    var matches = base64String.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
    if (!matches) return "";
    var mimeType = matches[1];
    var extension = mimeType.split("/")[1] || "jpg";
    var blob = Utilities.newBlob(Utilities.base64Decode(matches[2]), mimeType, fileNamePrefix + "." + extension);
    var file = getUploadFolder_().createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return "https://lh3.googleusercontent.com/d/" + file.getId();
  } catch (error) {
    Logger.log("Lỗi upload ảnh: " + error.toString());
    return "";
  }
}

// ============================== THÔNG BÁO (chỉ gửi cho cán bộ) ==============================

function guiEmailThongBao_(id, formData, hinhAnhUrl) {
  var adminEmail = getConfig_("ADMIN_EMAIL");
  if (!adminEmail) return;
  try {
    var subject = "📢 Phản ánh mới: " + (formData.danhMuc || "Không rõ") + " - " + (formData.khuPho || "");
    var body =
      "Hệ thống tiếp nhận phản ánh mới từ người dân:\n\n" +
      "- Mã phản ánh: " + id + "\n" +
      "- Người gửi: " + (formData.nguoiGui || "Vô danh") + "\n" +
      "- Số điện thoại: " + (formData.soDienThoai || "Không cung cấp") + "\n" +
      "- Ấp: " + (formData.khuPho || "") + "\n" +
      "- Danh mục: " + (formData.danhMuc || "") + "\n" +
      "- Nội dung: " + (formData.noiDung || "") + "\n" +
      (formData.viTri ? "- Vị trí: " + formData.viTri + "\n" : "") +
      (hinhAnhUrl ? "- Hình ảnh: " + hinhAnhUrl + "\n" : "") +
      "\nVui lòng kiểm tra và xử lý kịp thời.";
    GmailApp.sendEmail(adminEmail, subject, body);
  } catch (error) {
    Logger.log("Lỗi gửi email: " + error.toString());
  }
}

function escapeHtml_(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function guiThongBaoTelegram_(id, formData, hinhAnhUrl) {
  var botToken = getConfig_("TELEGRAM_BOT_TOKEN");
  var chatId = getConfig_("TELEGRAM_CHAT_ID");
  if (!botToken || !chatId) return;
  try {
    // Nội dung người dân nhập phải được escape, nếu không ký tự "<" làm Telegram từ chối tin nhắn.
    var text =
      "📢 <b>PHẢN ÁNH MỚI</b>\n" +
      "Mã: <b>" + escapeHtml_(id) + "</b>\n" +
      "Người gửi: " + escapeHtml_(formData.nguoiGui || "Vô danh") + "\n" +
      "SĐT: " + escapeHtml_(formData.soDienThoai || "Không cung cấp") + "\n" +
      "Ấp: " + escapeHtml_(formData.khuPho) + "\n" +
      "Danh mục: " + escapeHtml_(formData.danhMuc) + "\n" +
      "Nội dung: " + escapeHtml_(formData.noiDung) +
      (formData.viTri ? "\n<a href=\"" + escapeHtml_(formData.viTri) + "\">📍 Vị trí</a>" : "") +
      (hinhAnhUrl ? "\n<a href=\"" + escapeHtml_(hinhAnhUrl) + "\">📷 Xem ảnh đính kèm</a>" : "");

    UrlFetchApp.fetch("https://api.telegram.org/bot" + botToken + "/sendMessage", {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ chat_id: chatId, text: text, parse_mode: "HTML" }),
      muteHttpExceptions: true
    });
  } catch (error) {
    Logger.log("Lỗi gửi Telegram: " + error.toString());
  }
}

// ============================== THÔNG BÁO ZALO (ZALO BOT) ==============================
/*
 * Gửi tin qua Zalo Bot (bot.zaloplatforms.com), cách dùng giống bot Telegram.
 *   ZALO_GROUP_ID  nhóm Zalo của cán bộ phụ trách xử lý → tin ĐẦY ĐỦ (họ tên, SĐT, vị trí GPS),
 *                  để cán bộ liên hệ người dân mà không phải đăng nhập. Nhóm này CHỈ được có
 *                  cán bộ xử lý (Nghị định 13/2023/NĐ-CP): ai trong nhóm cũng đọc được SĐT, vị trí.
 *   ZALO_CHAT_ID   chat riêng → tin ĐÃ CHE: họ tên dạng "N*** V***", không SĐT, không vị trí.
 *   Mỗi mục nhận được nhiều id, cách nhau bằng dấu phẩy. Khai báo một hoặc cả hai.
 *
 * Cách cài:
 *   1. Tạo bot trên bot.zaloplatforms.com, chép token vào ZALO_BOT_TOKEN.
 *   2. Nhắn cho bot một tin (chat riêng), hoặc thêm bot vào nhóm rồi nhắn "@TênBot ..." trong nhóm.
 *   3. Chọn hàm layChatIdZalo trên thanh công cụ, bấm ▶ Chạy. Trong Nhật ký thực thi,
 *      id có "(PRIVATE)" chép vào ZALO_CHAT_ID, id có "(GROUP)" chép vào ZALO_GROUP_ID.
 *   4. Chạy thuGuiZalo: gửi một phản ánh mẫu (bản đầy đủ vào nhóm, bản đã che vào chat riêng).
 * Mỗi tin gửi đi được tính vào hạn mức tin nhắn hằng tháng của bot.
 * Lỗi Zalo chỉ được ghi vào nhật ký, không bao giờ làm hỏng việc lưu phản ánh.
 */

var ZALO_BOT_API = "https://bot-api.zaloplatforms.com/bot";
var ZALO_MAX_TEXT = 2000; // giới hạn độ dài tin văn bản của Zalo Bot

/** Đọc một Script Property chứa danh sách id cách nhau bằng dấu phẩy. */
function layDanhSachIdZalo_(key) {
  return getConfig_(key).split(",")
    .map(function (s) { return s.trim(); })
    .filter(String);
}

/** Ghép tin; nội dung phản ánh bị cắt bớt để cả tin không vượt quá ZALO_MAX_TEXT. */
function ghepTinZalo_(head, noiDung, tail) {
  noiDung = String(noiDung || "");
  var budget = ZALO_MAX_TEXT - head.length - tail.length;
  if (noiDung.length > budget) noiDung = noiDung.slice(0, Math.max(0, budget - 1)) + "…";
  return head + noiDung + tail;
}

/** Trả về { sent, total, errors } để hàm gửi thử ghi kết quả; addPhanAnh_ không dùng giá trị này. */
function guiThongBaoZalo_(id, formData, hinhAnhUrl) {
  var kq = { sent: 0, total: 0, errors: [] };
  if (!getConfig_("ZALO_BOT_TOKEN")) return kq;
  var caNhan = layDanhSachIdZalo_("ZALO_CHAT_ID");
  var nhom = layDanhSachIdZalo_("ZALO_GROUP_ID");
  if (!caNhan.length && !nhom.length) return kq;
  var cong = function (r, nhan) {
    kq.sent += r.sent;
    kq.total += r.total;
    kq.errors = kq.errors.concat(r.errors.map(function (e) { return nhan + " " + e; }));
  };
  try {
    var linkAnh = hinhAnhUrl ? "\n📷 Ảnh: " + hinhAnhUrl : "";

    if (nhom.length) {
      // Nhóm chỉ gồm cán bộ phụ trách xử lý, nên nhận đủ thông tin để liên hệ người dân.
      var tinDayDu = ghepTinZalo_(
        "📢 PHẢN ÁNH MỚI\n" +
        "Mã: " + id + "\n" +
        "Người gửi: " + (formData.nguoiGui || "Vô danh") + "\n" +
        "SĐT: " + (formData.soDienThoai || "Không cung cấp") + "\n" +
        "Ấp: " + (formData.khuPho || "") + "\n" +
        "Danh mục: " + (formData.danhMuc || "") + "\n" +
        "Nội dung: ",
        formData.noiDung,
        (formData.viTri ? "\n📍 Vị trí: " + formData.viTri : "") + linkAnh
      );
      cong(guiTinZalo_(tinDayDu, nhom), "[nhóm]");
    }

    if (caNhan.length) {
      // Chỉ gồm những gì trang Tra cứu công khai đã hiển thị.
      var tinDaChe = ghepTinZalo_(
        "📢 PHẢN ÁNH MỚI\n" +
        "Mã: " + id + "\n" +
        "Người gửi: " + maskName_(formData.nguoiGui || "Vô danh") + "\n" +
        "Ấp: " + (formData.khuPho || "") + "\n" +
        "Danh mục: " + (formData.danhMuc || "") + "\n" +
        "Nội dung: ",
        String(formData.noiDung || "").replace(LEGACY_GPS_PATTERN, ""),
        linkAnh + "\n👉 Cán bộ đăng nhập trang quản trị để xem số điện thoại và vị trí."
      );
      cong(guiTinZalo_(tinDaChe, caNhan), "[riêng]");
    }

    if (kq.errors.length) Logger.log("Zalo: " + kq.errors.join("; "));
  } catch (error) {
    kq.errors.push(error.toString());
    Logger.log("Lỗi gửi Zalo: " + error.toString());
  }
  return kq;
}

/** Gửi tin văn bản thuần (không parse_mode) đến từng chat_id. Trả về { sent, total, errors }. */
function guiTinZalo_(text, chatIds) {
  var token = getConfig_("ZALO_BOT_TOKEN");
  if (!token) throw new Error("Chưa khai báo ZALO_BOT_TOKEN trong Script Properties.");

  var result = { sent: 0, total: chatIds.length, errors: [] };
  for (var i = 0; i < chatIds.length; i++) {
    var body = goiZaloBot_(token, "sendMessage", { chat_id: chatIds[i], text: text });
    if (body.ok) {
      result.sent++;
    } else {
      result.errors.push("chat_id …" + chatIds[i].slice(-4) + ": " + moTaLoiZalo_(body));
    }
  }
  return result;
}

function goiZaloBot_(token, method, payload) {
  var res = UrlFetchApp.fetch(ZALO_BOT_API + token + "/" + method, {
    method: "post",
    contentType: "application/json; charset=utf-8",
    payload: JSON.stringify(payload || {}),
    muteHttpExceptions: true
  });
  try {
    return JSON.parse(res.getContentText());
  } catch (e) {
    return { ok: false, description: "HTTP " + res.getResponseCode() + ", phản hồi không phải JSON" };
  }
}

function moTaLoiZalo_(body) {
  return (body.description || body.message || "không rõ lỗi") +
    (body.error_code !== undefined ? " (mã " + body.error_code + ")" : "");
}

// ---- Hai hàm dưới đây KHÔNG có dấu "_" để chọn được trong trình chỉnh sửa Apps Script. ----
// Web app này không phục vụ trang HTML nào, nên google.script.run không gọi được chúng từ bên ngoài.

/**
 * Gửi một PHẢN ÁNH MẪU (dữ liệu giả, không ghi vào Sheet) đúng như khi có phản ánh thật:
 * ZALO_GROUP_ID nhận bản đầy đủ, ZALO_CHAT_ID nhận bản đã che. Kết quả ghi vào nhật ký.
 */
function thuGuiZalo() {
  if (!getConfig_("ZALO_BOT_TOKEN")) throw new Error("Chưa khai báo ZALO_BOT_TOKEN trong Script Properties.");
  var soRieng = layDanhSachIdZalo_("ZALO_CHAT_ID").length;
  var soNhom = layDanhSachIdZalo_("ZALO_GROUP_ID").length;
  if (!soRieng && !soNhom) throw new Error("Chưa khai báo ZALO_CHAT_ID hoặc ZALO_GROUP_ID trong Script Properties.");

  var kq = guiThongBaoZalo_("PA-TIN-THU", {
    nguoiGui: "Nguyễn Văn Thử",
    soDienThoai: "0900000000",
    khuPho: "Ấp An Bình",
    danhMuc: "Khác",
    noiDung: "✅ Đây là tin THỬ của hệ thống phản ánh UB MTTQ xã An Thới Đông (" +
      formatDate_(new Date()) + "). Không cần xử lý.",
    viTri: "https://www.google.com/maps?q=10.7,106.7"
  }, "");
  Logger.log("Chat riêng: " + soRieng + " id, nhóm: " + soNhom + " id. Gửi thành công " + kq.sent + "/" + kq.total + "." +
    (kq.errors.length ? " Lỗi: " + kq.errors.join("; ") : " Mở Zalo để xem tin."));
}

/**
 * Lấy chat_id: nhắn cho bot một tin trước (trong nhóm thì nhắc tên bot), rồi chạy hàm này ngay.
 * Mỗi lần chạy đọc được một tin mới. Không dùng được nếu bot đã đặt Webhook.
 */
function layChatIdZalo() {
  var token = getConfig_("ZALO_BOT_TOKEN");
  if (!token) throw new Error("Chưa khai báo ZALO_BOT_TOKEN trong Script Properties.");
  var body = goiZaloBot_(token, "getUpdates", { timeout: "10" });
  if (!body.ok) {
    Logger.log("Không lấy được tin nhắn mới: " + moTaLoiZalo_(body) +
      ". Hãy nhắn cho bot một tin rồi chạy lại. Nếu bot đã đặt Webhook thì phải xóa Webhook trước.");
    return;
  }
  var updates = [].concat(body.result || []);
  var found = 0;
  updates.forEach(function (u) {
    var msg = u && u.message;
    if (!msg || !msg.chat) return;
    found++;
    Logger.log("chat_id: " + msg.chat.id + "  (" + (msg.chat.chat_type || "") + ")  từ: " +
      ((msg.from && msg.from.display_name) || "") + "  —  tin: " + String(msg.text || "").slice(0, 30));
  });
  Logger.log(found
    ? "Id có (PRIVATE) chép vào ZALO_CHAT_ID, id có (GROUP) chép vào ZALO_GROUP_ID."
    : "Chưa thấy tin nhắn mới. Hãy nhắn cho bot một tin rồi chạy lại ngay.");
}

// ============================== TIỆN ÍCH ==============================

function formatDate_(dateObj) {
  if (!dateObj) return "";
  if (typeof dateObj === "string") return dateObj;
  try {
    return Utilities.formatDate(dateObj, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss");
  } catch (e) {
    return String(dateObj);
  }
}
