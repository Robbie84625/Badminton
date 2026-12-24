// src/services/supabaseService.js
import { createClient } from "@supabase/supabase-js";

// 換成你亞洲區新專案的 URL 與 Publishable / anon key
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createEmptyState() {
  return {
    players: [],
    currentMatch: null,
    upcomingMatch: null,
    history: [],
    isRosterLocked: false,
    version: 1,
    updatedAt: Date.now()
  };
}

function mapDbMatchToFrontend(m, players = []) {
  if (!m) return null;
  const teamA = m.team_a_player_ids || [];
  const teamB = m.team_b_player_ids || [];
  const getName = (id) => (players.find((p) => p.id === id) || {}).name || "未知";
  const createdMs = new Date(m.created_at).getTime();

  return {
    id: m.id,
    courtNo: m.court_no ?? 1,
    roundNo: m.round_no ?? null,
    matchNumber: m.round_no ?? 1,
    status: m.status,
    teamA,
    teamB,
    teamAIds: teamA,
    teamBIds: teamB,
    teamANames: teamA.map(getName),
    teamBNames: teamB.map(getName),
    scoreA: m.score_a ?? 0,
    scoreB: m.score_b ?? 0,
    groupName: m.group_name ?? null,
    time: new Date(createdMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    }),
    createdAt: createdMs
  };
}

function mapFrontendMatchToDb(sessionId, matchObj, status) {
  return {
    // 關鍵修正：若無合法 UUID 則直接產生，避免批次 insert 被補成 null 報 400
    id: matchObj.id && UUID_REGEX.test(matchObj.id) ? matchObj.id : crypto.randomUUID(),
    session_id: sessionId,
    court_no: matchObj.courtNo ?? 1,
    round_no: matchObj.matchNumber ?? matchObj.roundNo ?? null,
    status,
    team_a_player_ids: matchObj.teamA || matchObj.teamAIds || matchObj.team_a_player_ids || [],
    team_b_player_ids: matchObj.teamB || matchObj.teamBIds || matchObj.team_b_player_ids || [],
    score_a: matchObj.scoreA ?? matchObj.score_a ?? 0,
    score_b: matchObj.scoreB ?? matchObj.score_b ?? 0,
    group_name: matchObj.groupName ?? matchObj.group_name ?? null,
    updated_at: new Date().toISOString()
  };
}

async function fetchRoomState(sessionId) {
  const [sessionRes, playersRes, matchesRes] = await Promise.all([
    supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle(),
    supabase
      .from("session_players")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true }),
    supabase
      .from("matches")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true })
  ]);

  if (sessionRes.error || !sessionRes.data) {
    return null;
  }

  const session = sessionRes.data;
  const players = (playersRes.data || []).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    played: p.played,
    consecutivePlay: p.consecutive_play,
    consecutiveRest: p.consecutive_rest,
    lineUserId: p.line_user_id,
    isGuest: p.is_guest
  }));

  const matches = matchesRes.data || [];
  const currentMatchRow = matches.find((m) => m.status === "current") || null;
  const upcomingMatchRow = matches.find((m) => m.status === "upcoming") || null;
  const historyRows = matches.filter((m) => m.status === "finished");

  return {
    players,
    currentMatch: mapDbMatchToFrontend(currentMatchRow, players),
    upcomingMatch: mapDbMatchToFrontend(upcomingMatchRow, players),
    history: historyRows.map((h) => mapDbMatchToFrontend(h, players)),
    isRosterLocked: session.status !== "open",
    version: 1,
    updatedAt: new Date(session.updated_at).getTime()
  };
}

export function getRoomRef(roomId) {
  return roomId;
}

// 在 supabaseService.js 最上方加一個變數，用來記住本地最新狀態 & 寫入時間
const roomListeners = new Map(); // roomId -> Set of callback
let lastLocalWriteTime = 0;

// 1. 修改 subscribeToRoom：記住 listener，且剛自己寫完 500ms 內忽略自己的 Realtime 回彈
export function subscribeToRoom(roomId, onDataChange) {
  let syncTimer = null;

  if (!roomListeners.has(roomId)) {
    roomListeners.set(roomId, new Set());
  }
  roomListeners.get(roomId).add(onDataChange);

  const scheduleSync = () => {
    // 關鍵：如果是自己剛按按鈕觸發的寫入（500ms 內），畫面早就更新過了，不用再重拉一次
    if (Date.now() - lastLocalWriteTime < 500) return;

    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      const state = await fetchRoomState(roomId);
      onDataChange(state || createEmptyState());
    }, 120);
  };

  fetchRoomState(roomId).then((state) => {
    onDataChange(state || createEmptyState());
  });

  const channel = supabase
    .channel(`room-${roomId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "sessions", filter: `id=eq.${roomId}` },
      scheduleSync
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "session_players", filter: `session_id=eq.${roomId}` },
      scheduleSync
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "matches", filter: `session_id=eq.${roomId}` },
      scheduleSync
    )
    .subscribe();

  return () => {
    if (syncTimer) clearTimeout(syncTimer);
    roomListeners.get(roomId)?.delete(onDataChange);
    supabase.removeChannel(channel);
  };
}

// 輔助函式：立刻通知前端畫面更新（0ms 體感）
function notifyLocalListeners(roomId, newState) {
  const listeners = roomListeners.get(roomId);
  if (listeners) {
    listeners.forEach((fn) => fn(newState));
  }
}

export function commitStateChange(roomId, mutatorFn, onDone, currentState) {
  // 1. 直接用本地最新狀態（若有傳入），不用等網路查完才算
  const baseState = currentState ? structuredClone(currentState) : createEmptyState();
  const result = mutatorFn(baseState);

  if (typeof result === "string") {
    alert(result);
    return;
  }
  if (!result) return;

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  result.updatedAt = now;

  // 2. 【關鍵】立刻更新畫面（0ms 秒反應）並標記本地寫入時間
  lastLocalWriteTime = now;
  notifyLocalListeners(roomId, result);
  if (onDone) onDone(result);

  // 3. 背景非同步寫入 Supabase（完全不卡住使用者操作）
  (async () => {
    const parallelTasks = [
      supabase
        .from("sessions")
        .update({
          status: result.isRosterLocked ? "in_progress" : "open",
          updated_at: nowIso
        })
        .eq("id", roomId)
    ];

    if (Array.isArray(result.players) && result.players.length > 0) {
      const playersPayload = result.players.map((p) => ({
        id: p.id && UUID_REGEX.test(p.id) ? p.id : crypto.randomUUID(),
        session_id: roomId,
        name: p.name,
        status: p.status || "active",
        played: p.played ?? 0,
        consecutive_play: p.consecutivePlay ?? 0,
        consecutive_rest: p.consecutiveRest ?? 0,
        line_user_id: p.lineUserId ?? null,
        is_guest: p.isGuest ?? false,
        updated_at: nowIso
      }));

      parallelTasks.push(
        supabase.from("session_players").upsert(playersPayload, { onConflict: "id" })
      );
    }

    const matchesToInsert = [];
    if (result.currentMatch) {
      matchesToInsert.push(mapFrontendMatchToDb(roomId, result.currentMatch, "current"));
    }
    if (result.upcomingMatch) {
      matchesToInsert.push(mapFrontendMatchToDb(roomId, result.upcomingMatch, "upcoming"));
    }
    if (Array.isArray(result.history)) {
      result.history.forEach((h) => {
        matchesToInsert.push(mapFrontendMatchToDb(roomId, h, "finished"));
      });
    }

    const syncMatchesTask = (async () => {
      const { error: delErr } = await supabase
        .from("matches")
        .delete()
        .eq("session_id", roomId);
      if (delErr) return { error: delErr };

      if (matchesToInsert.length > 0) {
        return supabase.from("matches").insert(matchesToInsert);
      }
      return { error: null };
    })();

    parallelTasks.push(syncMatchesTask);

    const results = await Promise.all(parallelTasks);
    const firstError = results.find((r) => r?.error)?.error;
    if (firstError) throw firstError;
  })().catch((error) => {
    console.error("Supabase 背景同步失敗:", error);
    // 真的失敗時，才重新向伺服器拉回正確狀態校正
    fetchRoomState(roomId).then((serverState) => {
      if (serverState) notifyLocalListeners(roomId, serverState);
    });
  });
}

// 打完收工：用程式一次清空整場資料（取代外部鍵 CASCADE）
export async function deleteSessionCompletely(sessionId) {
  await Promise.all([
    supabase.from("session_players").delete().eq("session_id", sessionId),
    supabase.from("matches").delete().eq("session_id", sessionId)
  ]);

  const { error } = await supabase.from("sessions").delete().eq("id", sessionId);
  if (error) {
    console.error("刪除場次失敗:", error);
    throw error;
  }
}

// 清空該場次的所有球員與對戰紀錄（保留 sessions 場次本身）
export async function clearRoomData(sessionId) {
  const [{ error: pErr }, { error: mErr }] = await Promise.all([
    supabase.from("session_players").delete().eq("session_id", sessionId),
    supabase.from("matches").delete().eq("session_id", sessionId)
  ]);

  if (pErr || mErr) throw pErr || mErr;

  const { error: sErr } = await supabase
    .from("sessions")
    .update({ status: "open", updated_at: new Date().toISOString() })
    .eq("id", sessionId);

  if (sErr) throw sErr;
}

// 確保房間存在：若沒有傳入有效 UUID，則自動在 sessions 建立一筆新場次並回傳 id
export async function ensureDefaultSession(existingId) {
  if (existingId && UUID_REGEX.test(existingId)) {
    const { data } = await supabase
      .from("sessions")
      .select("id")
      .eq("id", existingId)
      .maybeSingle();

    if (data?.id) return data.id;
  }

  const today = new Date().toISOString().split("T")[0];
  const { data: created, error } = await supabase
    .from("sessions")
    .insert({ location: "預設場地", event_date: today, status: "open" })
    .select("id")
    .single();

  if (error) {
    console.error("自動建立預設場次失敗:", error);
    throw error;
  }

  return created.id;
}