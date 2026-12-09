import { loadConfig } from './config.js';
import { createServer } from './app.js';
import { createYoutubeClient } from './youtube/youtubeApi.js';

const config = loadConfig();
const youtube = createYoutubeClient({ apiKey: config.ytApiKey });
const { server, close } = createServer({ config, youtube });

server.listen(config.port, () => {
  console.log(`Musicbox đang chạy ở http://localhost:${config.port}`);
  console.log(`Tìm bài: ${youtube.hasKey ? 'BẬT' : 'TẮT (chưa đặt YT_API_KEY, chỉ thêm bài bằng link)'}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await close();
    process.exit(0);
  });
}
