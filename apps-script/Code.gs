/**
 * ==============================================================================
 * BACKEND GOOGLE APPS SCRIPT — DASHBOARD UB MTTQ XÃ AN THỚI ĐÔNG
 * File: Code.gs (dán vào file Mã.gs trong trình chỉnh sửa Apps Script)
 * ------------------------------------------------------------------------------
 * - Lưu ảnh vào Google Drive, thông báo Telegram + Email khi có phản ánh mới.
 * - Dữ liệu công khai (action "getAll") đã được CHE ở server: không có SĐT,
 *   họ tên chỉ còn chữ cái đầu, không có vị trí GPS.
 * - Thao tác của cán bộ ("getAdmin", "updateAdmin") bắt buộc có token đăng nhập.
 *
 * CẤU HÌNH BẮT BUỘC (Project Settings ⚙️ → Script Properties → Add script property):
 *   ADMIN_PIN           Mật khẩu cán bộ (nên ≥ 8 ký tự, không dùng 123456 / admin)
 *   TELEGRAM_BOT_TOKEN  Token bot Telegram (để trống nếu không dùng)
 *   TELEGRAM_CHAT_ID    Chat ID nhận thông báo
 *   ADMIN_EMAIL         Email nhận thông báo (để trống nếu không dùng)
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
    nguoiGui: maskName_(item.nguoiGui),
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
    formData.viTri = newRow[13]; // để thông báo Telegram/Email dùng giá trị đã kiểm tra

    sheet.appendRow(newRow);
    SpreadsheetApp.flush();

    guiEmailThongBao_(newId, formData, hinhAnhUrl);
    guiThongBaoTelegram_(newId, formData, hinhAnhUrl);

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
