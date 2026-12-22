import { initializeApp, cert } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';

const DB_URL = 'https://badminton-e0324-default-rtdb.asia-southeast1.firebasedatabase.app';
const MAX_IDLE_MS = 30 * 60 * 1000; // 30 分鐘

const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccountRaw) {
  console.error('❌ 缺少 FIREBASE_SERVICE_ACCOUNT 環境變數');
  process.exit(1);
}

const serviceAccount = JSON.parse(serviceAccountRaw);

initializeApp({
  credential: cert(serviceAccount),
  databaseURL: DB_URL,
});

const db = getDatabase();

async function runCleanup() {
  const roomsRef = db.ref('rooms');
  const snapshot = await roomsRef.once('value');
  const rooms = snapshot.val();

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
      await db.ref(`rooms/${roomId}`).remove();
      console.log(`🗑️ 已刪除閒置房間: ${roomId}`);
      deletedCount++;
    } else {
      const idleMin = Math.floor((now - updatedAt) / 60000);
      console.log(`⏳ 保留進行中房間: ${roomId}（已閒置 ${idleMin} 分鐘）`);
    }
  }

  console.log(`✅ 清理完成，本次共刪除 ${deletedCount} 個過期房間。`);
}

runCleanup()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ 清理過程發生錯誤:', err);
    process.exit(1);
  });