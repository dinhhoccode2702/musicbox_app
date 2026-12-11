# Musicbox Karaoke

Hát karaoke cùng nhau: một **máy phát** (TV, laptop hoặc điện thoại nối loa) hiện video và mã QR. Mọi người **quét mã QR** để tìm bài, thêm vào **hàng đợi chung**, đổi thứ tự, qua bài. Bài đang hát không bị ngắt khi có người thêm hoặc xóa bài.

Không cần cài app: mở bằng trình duyệt. Muốn có biểu tượng như app thì chọn "Thêm vào màn hình chính".

## Kiến trúc

```
Điện thoại khách ──WebSocket──┐
                              ├── Server Node.js (Express + Socket.IO) ── YouTube Data API (tìm bài)
Máy phát (TV/điện thoại) ─────┘        giữ hàng đợi gốc của từng phòng
        │
        └── Trình phát YouTube nhúng: video tải thẳng từ YouTube, không qua server
```

- **Server là nơi giữ hàng đợi gốc.** Mọi thao tác đi qua server, server gửi toàn bộ trạng thái mới cho mọi máy trong phòng.
- **Chỉ máy phát phát video.** Máy phát chỉ nạp video mới khi bài đang hát đổi sang bài khác, nên thêm, xóa, đổi thứ tự không làm ngắt bài.
- **Mỗi bài có một `uid` riêng.** Lệnh "qua bài" và "hết bài" phải kèm `uid` của bài đang hát, nên hai người bấm cùng lúc chỉ nhảy đúng một bài.
- **Máy phát giữ bản sao trạng thái phòng.** Nếu server khởi động lại, máy phát dựng lại phòng (giữ nguyên mã phòng, hàng đợi và vị trí đang hát).
- **API key YouTube chỉ nằm trên server.** Kết quả tìm kiếm được lưu cache 7 ngày; mỗi phòng tìm tối đa 30 lượt/giờ.

## Chạy trên máy (để phát triển)

Cần Node.js 22.9 trở lên.

```bash
npm install
npm run build        # build giao diện vào thư mục dist/
npm start            # mở http://localhost:3000
```

Bật tìm kiếm bằng cách tạo file `.env` ở thư mục gốc (đã có trong `.gitignore`, không bị commit). `npm start` và `npm run dev` tự đọc file này:

```bash
YT_API_KEY=AIza...
SESSION_SECRET=mot-chuoi-bi-mat-dai
```

Khi sửa giao diện, chạy song song `npm run dev` (server, tự khởi động lại) và `npm run dev:client` (Vite, mở http://localhost:5173).

Chạy test: `npm test` (30 test: logic hàng đợi, tìm kiếm, nhiều máy kết nối cùng lúc, khôi phục sau khi server khởi động lại).

## Đưa lên mạng (Render, miễn phí)

1. Đăng nhập https://render.com bằng tài khoản GitHub.
2. Chọn **New → Blueprint**, chọn repo `musicbox_app`. Render đọc file `render.yaml`.
3. Khi được hỏi `YT_API_KEY`, dán YouTube API key (có thể để trống, app vẫn chạy và thêm bài bằng link). `SESSION_SECRET` Render tự sinh.
4. Bấm **Apply**. Vài phút sau app chạy ở địa chỉ dạng `https://musicbox-app-xxxx.onrender.com`.

Gói miễn phí của Render cho server ngủ sau 15 phút không có ai dùng; lần mở đầu tiên sau đó phải chờ khoảng 30–60 giây.

## Lấy YouTube API key (miễn phí)

1. Vào https://console.cloud.google.com, tạo một project.
2. Vào **APIs & Services → Library**, tìm **YouTube Data API v3**, bấm **Enable**.
3. Vào **APIs & Services → Credentials → Create credentials → API key**.
4. Nên bấm vào key vừa tạo, ở **API restrictions** chọn chỉ cho dùng **YouTube Data API v3**.

Quota miễn phí 10.000 đơn vị/ngày; mỗi lượt tìm mới tốn 100 đơn vị (khoảng 100 lượt/ngày). Tìm lại từ khóa cũ lấy từ cache, không tốn thêm.

## Cách dùng

1. Trên thiết bị sẽ phát nhạc: mở app, bấm **Tạo phòng**, rồi bấm **Bấm để bắt đầu** (trình duyệt cần một lần chạm để cho phát có tiếng).
2. Mọi người quét mã QR trên màn hình, nhập tên, tìm bài và bấm **＋ Thêm** (hoặc **Ưu tiên** để hát ngay sau bài đang hát).
3. Muốn chuyển máy phát sang TV: bấm **Chuyển máy phát**, mở link hiện ra trên TV.

## Cấu trúc thư mục

```
server/
  index.js              khởi động server
  app.js                Express + Socket.IO, phục vụ giao diện đã build
  api.js                /api/rooms, /api/search, /api/config
  config.js             cấu hình và giới hạn
  rooms/roomLogic.js    logic hàng đợi (hàm thuần, dễ test)
  rooms/roomStore.js    lưu phòng trong bộ nhớ, dọn phòng cũ
  socket/handlers.js    sự kiện realtime: vào phòng, thêm bài, qua bài…
  youtube/              gọi YouTube, cache, giới hạn lượt tìm
  test/                 test bằng node:test
src/
  pages/Home.jsx        trang chủ: tạo phòng, vào phòng
  pages/Guest.jsx       trang khách: tìm bài, hàng đợi
  pages/Player.jsx      trang máy phát: video, QR, điều khiển
  components/           phần dùng chung
  lib/useRoom.js        kết nối realtime tới phòng
public/                 icon, manifest (cài như app)
```

## Giới hạn đã biết

- Quảng cáo YouTube vẫn hiện (điều khoản YouTube không cho chặn).
- Một số video bị chủ kênh cấm phát ngoài YouTube; app tự bỏ qua và báo cho cả phòng.
- Loa Bluetooth trễ tiếng một chút so với hình; đây là giới hạn phần cứng.
- Màn hình máy phát phải luôn sáng (app tự giữ sáng nếu trình duyệt hỗ trợ).
