import { createRoom, roomFromSnapshot } from './roomLogic.js';
import { newRoomCode } from '../utils/ids.js';

// Lưu các phòng trong bộ nhớ. Thông tin kết nối (ai đang trong phòng, ai là máy phát)
// để riêng ở runtime vì không gửi cho máy khách và không lưu vào bản sao.
export class RoomStore {
  constructor({ limits, now = () => Date.now() }) {
    this.limits = limits;
    this.now = now;
    this.rooms = new Map();   // code -> room
    this.runtime = new Map(); // code -> { members: Map(socketId -> {name, role}), playerSocketId }
  }

  create() {
    let code;
    do code = newRoomCode(); while (this.rooms.has(code));
    const room = createRoom({ code, now: this.now() });
    this.rooms.set(code, room);
    this.runtime.set(code, { members: new Map(), playerSocketId: null });
    return room;
  }

  get(code) {
    return this.rooms.get(code) ?? null;
  }

  rt(code) {
    return this.runtime.get(code);
  }

  // Dựng lại phòng từ bản sao của máy phát (sau khi server khởi động lại).
  restore(code, snapshot) {
    const existing = this.rooms.get(code);
    if (existing) return existing;
    const room = roomFromSnapshot({ code, snapshot, now: this.now(), limits: this.limits });
    this.rooms.set(code, room);
    this.runtime.set(code, { members: new Map(), playerSocketId: null });
    return room;
  }

  touch(room) {
    room.lastActive = this.now();
  }

  // Xóa phòng không còn ai kết nối và lâu không hoạt động.
  sweep() {
    const cutoff = this.now() - this.limits.roomIdleMs;
    let removed = 0;
    for (const [code, room] of this.rooms) {
      const rt = this.runtime.get(code);
      if (room.lastActive < cutoff && (!rt || rt.members.size === 0)) {
        this.rooms.delete(code);
        this.runtime.delete(code);
        removed++;
      }
    }
    return removed;
  }

  get size() {
    return this.rooms.size;
  }
}
