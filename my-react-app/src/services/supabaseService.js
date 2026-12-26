// src/services/supabaseService.js
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// 預設共用房號（未來接後端 API 後，可改為從後端取得當天場次的 room_id）
export const DEFAULT_ROOM_ID = "ROOM_1226_1";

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
  const teamA = (m.team_a_player_ids || []).map(Number);
  const teamB = (m.team_b_player_ids || []).map(Number);
  const getName = (id) => (players.find((p) => Number(p.id) === Number(id)) || {}).name || "未知";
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
    time: new Date(createdMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    }),
    createdAt: createdMs
  };
}

function mapFrontendMatchToDb(roomId, matchObj, status) {
  return {
    room_id: roomId,
    court_no: matchObj.courtNo ?? 1,
    round_no: matchObj.matchNumber ?? matchObj.roundNo ?? null,
    status,
    team_a_player_ids: (matchObj.teamA || matchObj.teamAIds || matchObj.team_a_player_ids || []).map(Number),
    team_b_player_ids: (matchObj.teamB || matchObj.teamBIds || matchObj.team_b_player_ids || []).map(Number),
    updated_at: new Date().toISOString()
  };
}

async function fetchRoomState(roomId) {
  const [sessionRes, playersRes, matchesRes] = await Promise.all([
    supabase.from("sessions").select("*").eq("room_id", roomId).maybeSingle(),
    supabase
      .from("session_players")
      .select("*")
      .eq("room_id", roomId)
      .order("id", { ascending: true }),
    supabase
      .from("matches")
      .select("*")
      .eq("room_id", roomId)
      .order("id", { ascending: true })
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
    lineUserId: p.line_user_id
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

const roomListeners = new Map(); // roomId -> Set of callback
let lastLocalWriteTime = 0;

export function subscribeToRoom(roomId, onDataChange) {
  let syncTimer = null;

  if (!roomListeners.has(roomId)) {
    roomListeners.set(roomId, new Set());
  }
  roomListeners.get(roomId).add(onDataChange);

  const scheduleSync = () => {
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
      { event: "*", schema: "public", table: "sessions", filter: `room_id=eq.${roomId}` },
      scheduleSync
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "session_players", filter: `room_id=eq.${roomId}` },
      scheduleSync
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "matches", filter: `room_id=eq.${roomId}` },
      scheduleSync
    )
    .subscribe();

  return () => {
    if (syncTimer) clearTimeout(syncTimer);
    roomListeners.get(roomId)?.delete(onDataChange);
    supabase.removeChannel(channel);
  };
}

function notifyLocalListeners(roomId, newState) {
  const listeners = roomListeners.get(roomId);
  if (listeners) {
    listeners.forEach((fn) => fn(newState));
  }
}

// 判斷是否為資料庫的合法正整數 ID
function isValidDbId(id) {
  return typeof id === "number" && Number.isInteger(id) && id > 0;
}

export function commitStateChange(roomId, mutatorFn, onDone, currentState) {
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

  // 立刻更新畫面（0ms 秒反應）
  lastLocalWriteTime = now;
  notifyLocalListeners(roomId, result);
  if (onDone) onDone(result);

  // 背景非同步寫入 Supabase
  (async () => {
    const parallelTasks = [
      supabase
        .from("sessions")
        .update({
          status: result.isRosterLocked ? "in_progress" : "open",
          updated_at: nowIso
        })
        .eq("room_id", roomId)
    ];

    if (Array.isArray(result.players) && result.players.length > 0) {
      const existingPlayers = result.players.filter((p) => isValidDbId(p.id));
      const newPlayers = result.players.filter((p) => !isValidDbId(p.id));

      if (existingPlayers.length > 0) {
        const updatePayload = existingPlayers.map((p) => ({
          id: p.id,
          room_id: roomId,
          name: p.name,
          status: p.status || "active",
          played: p.played ?? 0,
          consecutive_play: p.consecutivePlay ?? 0,
          consecutive_rest: p.consecutiveRest ?? 0,
          line_user_id: p.lineUserId ?? null,
          updated_at: nowIso
        }));
        parallelTasks.push(
          supabase.from("session_players").upsert(updatePayload, { onConflict: "id" })
        );
      }

      if (newPlayers.length > 0) {
        const insertPayload = newPlayers.map((p) => ({
          room_id: roomId,
          name: p.name,
          status: p.status || "active",
          played: p.played ?? 0,
          consecutive_play: p.consecutivePlay ?? 0,
          consecutive_rest: p.consecutiveRest ?? 0,
          line_user_id: p.lineUserId ?? null,
          updated_at: nowIso
        }));
        parallelTasks.push(supabase.from("session_players").insert(insertPayload));
      }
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
        .eq("room_id", roomId);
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

    // 若這次有新增球員，背景寫入完後重新拉一次取得資料庫配發的真實整數 ID
    if (result.players?.some((p) => !isValidDbId(p.id))) {
      const serverState = await fetchRoomState(roomId);
      if (serverState) notifyLocalListeners(roomId, serverState);
    }
  })().catch((error) => {
    console.error("Supabase 背景同步失敗:", error);
    fetchRoomState(roomId).then((serverState) => {
      if (serverState) notifyLocalListeners(roomId, serverState);
    });
  });
}

// 打完收工：用程式一次清空整場資料（取代外部鍵 CASCADE）
export async function deleteSessionCompletely(roomId) {
  await Promise.all([
    supabase.from("session_players").delete().eq("room_id", roomId),
    supabase.from("matches").delete().eq("room_id", roomId)
  ]);

  const { error } = await supabase.from("sessions").delete().eq("room_id", roomId);
  if (error) {
    console.error("刪除場次失敗:", error);
    throw error;
  }
}

// 確保房間存在：直接用 room_id 查詢，不存在就自動建立
export async function ensureDefaultSession(roomId = DEFAULT_ROOM_ID) {
  const targetRoomId = roomId || DEFAULT_ROOM_ID;

  const { data } = await supabase
    .from("sessions")
    .select("room_id")
    .eq("room_id", targetRoomId)
    .maybeSingle();

  if (data?.room_id) return data.room_id;

  const today = new Date().toISOString().split("T")[0];
  const { data: created, error } = await supabase
    .from("sessions")
    .insert({ room_id: targetRoomId, location: "預設場地", event_date: today, status: "open" })
    .select("room_id")
    .single();

  if (error) {
    console.error("自動建立預設場次失敗:", error);
    throw error;
  }

  return created.room_id;
}