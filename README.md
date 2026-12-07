# Karaoke Box

Web app karaoke chạy trên điện thoại: tìm bài trên YouTube, xếp hàng đợi, qua bài, chế độ toàn màn hình. Phát qua loa Bluetooth đang nối với điện thoại.

## Chạy thử trên máy tính

```bash
python -m http.server 8000
```

Mở `http://<IP-máy-tính>:8000` trên điện thoại (dùng chung Wi-Fi). Không mở file `index.html` trực tiếp, vì YouTube sẽ báo lỗi 153.

## Đưa lên mạng bằng GitHub Pages

Vào repo trên GitHub, chọn Settings, rồi Pages. Ở mục Source chọn "Deploy from a branch", chọn nhánh `main` và thư mục `/ (root)`, rồi lưu. Sau khoảng 1 phút trang sẽ chạy ở `https://<tên-github>.github.io/karaoke-box/`.

## Tìm bài

Để tìm bài ngay trong app, nhập YouTube Data API v3 key ở mục Cài đặt. Key chỉ được lưu trên điện thoại. Nếu chưa có key, bạn vẫn có thể dán link YouTube để thêm bài.
