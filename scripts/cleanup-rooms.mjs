const DB_URL = 'https://badminton-e0324-default-rtdb.asia-southeast1.firebasedatabase.app';
const SECRET = process.env.FIREBASE_DB_SECRET;
const MAX_IDLE_MS = 30 * 60 * 1000; // 30 分鐘

if (!SECRET) {
  console.error('❌ 缺少 FIREBASE_DB_SECRET 環境變數');
  process.exit(1);
}

async function runCleanup() {
  const res = await fetch(`${DB_URL}/rooms.json?auth=${SECRET}`);
  if (!res.ok) {
    throw new Error(`讀取房間失敗: ${res.status} ${res.statusText}`);
  }

  const rooms = await res.json();
  if (!rooms) {
    console.log('✅ 目前沒有任何房間資料。');
    return;
  }

  const now = Date.now();
  let deletedCount = 0;

  for (const [roomId, roomData] of Object.entries(rooms)) {
    const updatedAt = roomData?.updatedAt || 0;
    const isExpired = now - updatedAt >= MAX_IDLE_MS;

    if (isExpired) {
      const delRes = await fetch(
        `${DB_URL}/rooms/${encodeURIComponent(roomId)}.json?auth=${SECRET}`,
        { method: 'DELETE' }
      );
      if (delRes.ok) {
        console.log(`🗑️ 已刪除閒置房間: ${roomId}`);
        deletedCount++;
      } else {
        console.error(`⚠️ 刪除失敗: ${roomId} (${delRes.status})`);
      }
    } else {
      const idleMin = Math.floor((now - updatedAt) / 60000);
      console.log(`⏳ 保留進行中房間: ${roomId}（已閒置 ${idleMin} 分鐘）`);
    }
  }

  console.log(`✅ 清理完成，本次共刪除 ${deletedCount} 個過期房間。`);
}

runCleanup().catch((err) => {
  console.error(err);
  process.exit(1);
});