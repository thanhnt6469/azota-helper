# 🤖 À Zố Tà 

Extension tích hợp Gemini để hỗ trợ làm bài trắc nghiệm

## ✨ Tính năng

- 📸 **Xử lý ảnh và chữ**: Tự động phân tích câu hỏi và đáp án dạng ảnh, chữ
- 🤖 **AI phân tích**: Sử dụng Gemini 2.5 Pro để tìm đáp án đúng
- ✅ **Đánh dấu tự động**: Highlight đáp án đúng (mặc định tắt thông báo)
- ⌨️ **Phím tắt**:`Alt+1` xoá giám sát, `Alt+2` tạm dừng, `Alt+3` tiếp tục

## 🚀 Cài đặt

### 1. Clone repository
```bash
git clone https://github.com/thanhnt6469/azota-helper.git
cd azota-helper
```

### 2. Tạo file API Key
1. Tạo file `api-keys.txt` từ template:
   ```bash
   copy api-keys.txt.example api-keys.txt
   ```
2. Lấy API key tại [Google AI Studio](https://aistudio.google.com/api-keys)
3. Thêm API key vào file `api-keys.txt` (mỗi dòng một key)

### 3. Cài đặt Extension
1. Mở Chrome, vào `chrome://extensions/`
2. Bật **Developer mode**
3. Nhấn **Load unpacked** và chọn thư mục extension
4. Extension sẵn sàng sử dụng

## 📖 Cách sử dụng

1. Mở trang trắc nghiệm trên À Zố Tà
2. Click vào đáp án bất kỳ vào câu muốn phân tích (chờ 5-10s để api xử lý)
3. Extension tự động:
   - Phát hiện chữ hoặc ảnh câu hỏi và đáp án
   - Gửi đến Gemini phân tích
   - Đánh dấu đáp án đúng

### Hình ảnh minh họa

**Xóa giám sát khi hiển thị dialog** (phím tắt `Alt+1`):

![Dialog giám sát](dialog.png)

**Chưa có đáp án và có đáp án trả về (!border-radius)**:

![Chưa có đáp án](answer1.png) ![Có đáp án A trả về](answer2.png)


### Phím tắt
- `Alt+1`: Xóa giám sát (khi hiện ra dialog giám sát)
- `Alt+2`: Tạm dừng extension (để chọn lại đáp án không bị hàng chờ cho câu sau)
- `Alt+3`: Tiếp tục extension


## 📁 Cấu trúc project

```
├── manifest.json          # Cấu hình extension
├── content.js             # Script xử lý trang web
├── background.js          # Background service worker
├── popup.html/js          # Giao diện popup
├── gemini-api.js          # Xử lý API Gemini
├── api-key-manager.js     # Quản lý API keys
├── styles.css             # CSS styling
└── api-keys.txt.example   # Template API keys
```

## 🎓 Hỗ trợ Elearning 2 VKU

Extension cũng hỗ trợ làm bài trắc nghiệm trên **elearning2.vku.udn.vn**

### Cách sử dụng
1. Bật **EL2 Mode** trong popup extension
2. Click vào bất kỳ đáp án nào trong câu hỏi (chờ 5-10s)
3. Extension sẽ phân tích và đánh dấu đáp án đúng

### Cách nhận biết đáp án đúng

| Chế độ | Cách hiển thị |
|--------|---------------|
| **Thông báo TẮT** (mặc định) | Hover chuột vào đáp án → radio button của đáp án đúng sẽ có **ruột lõi màu xám** |
| **Thông báo BẬT** | Đáp án đúng có **viền xanh lá** bao quanh |

> 💡 **Mẹo**: Ở chế độ mặc định, chỉ cần di chuột qua các đáp án để xem đáp án nào có dấu hiệu đặc biệt trong radio button!

---

## ⚠️ Lưu ý

- Extension hoạt động trên `À Zố Tà` và `Elearning 2 VKU`
- Cần kết nối internet để sử dụng Gemini API
- API keys được lưu trữ cục bộ trên máy
- Nếu gặp lỗi 503 và Request Timeout nhấn tiếp đáp án 1 lần nữa (chờ 5-10s, còn lỗi spam tiếp)