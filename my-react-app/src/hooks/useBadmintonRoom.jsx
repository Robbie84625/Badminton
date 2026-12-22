import { useState, useEffect, useMemo } from 'react';
import { pickFourPlayers, generateUpcomingMatch } from '../utils/matchmaker';
import {
  createEmptyState,
  subscribeToRoom,
  commitStateChange,
} from '../services/firebaseService';

export function useBadmintonRoom(roomId) {
  const AUTO_CLEAR_MS = 60 * 30 * 1000;
  const [state, setState] = useState(createEmptyState());
  const [isSynced, setIsSynced] = useState(false);

  // 主題切換狀態（預設為深色模式，並記憶於瀏覽器 localStorage）
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('badminton-theme');
    return saved !== null ? saved === 'dark' : true;
  });

  // 同步 html 與 body 底色，避免手機版視窗底部露出白色背景
  useEffect(() => {
    const bgColor = isDark ? '#111827' : '#f3f4f6';
    document.documentElement.style.backgroundColor = bgColor;
    document.body.style.backgroundColor = bgColor;
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      localStorage.setItem('badminton-theme', next ? 'dark' : 'light');
      return next;
    });
  };

  // 訂閱 Firebase 即時房間狀態
  useEffect(() => {
    const unsubscribe = subscribeToRoom(roomId, (newData) => {
      setState(newData);
      setIsSynced(true);
    });
    return () => unsubscribe();
  }, [roomId]);

  // 衍生狀態計算
  const players = state.players || [];
  const activePlayers = players.filter((p) => p.status === 'active');
  const getName = (id) =>
    (players.find((p) => p.id === id) || {}).name || '未知';

  const isPlaying = Boolean(state.currentMatch);
  const currentCourtIds = isPlaying
    ? [...state.currentMatch.teamA, ...state.currentMatch.teamB]
    : [];
  const restingPlayers = activePlayers.filter(
    (p) => !currentCourtIds.includes(p.id)
  );
  const sortedHistory = useMemo(
    () =>
      [...(state.history || [])].sort(
        (a, b) => (a.matchNumber || 0) - (b.matchNumber || 0)
      ),
    [state.history]
  );

  // 計算每位球員的實際已出賽 / 連打 / 連休場次
  const playerStatsMap = useMemo(() => {
    const map = {};
    for (const p of players) {
      const isActive = p.status === 'active';
      let realPlayed = 0;
      let realCPlay = 0;
      let realCRest = 0;

      for (const h of sortedHistory) {
        const ids = [...(h.teamAIds || []), ...(h.teamBIds || [])];
        if (ids.includes(p.id)) realPlayed++;
      }

      for (let i = sortedHistory.length - 1; i >= 0; i--) {
        const ids = [
          ...(sortedHistory[i].teamAIds || []),
          ...(sortedHistory[i].teamBIds || []),
        ];
        if (ids.includes(p.id)) realCPlay++;
        else break;
      }

      if (isActive && realCPlay === 0) {
        for (let i = sortedHistory.length - 1; i >= 0; i--) {
          const ids = [
            ...(sortedHistory[i].teamAIds || []),
            ...(sortedHistory[i].teamBIds || []),
          ];
          if (!ids.includes(p.id)) realCRest++;
          else break;
        }
        realCRest = Math.min(realCRest, p.consecutiveRest ?? realCRest);
      }

      map[p.id] = { realPlayed, realCPlay, realCRest };
    }
    return map;
  }, [players, sortedHistory]);

  // 業務指令 1：批次新增球員
  const batchAddPlayers = (rawText, onSuccess) => {
    const lines = rawText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (lines.length === 0) {
      alert('請至少輸入一位球員名字！');
      return;
    }

    const uniqueNewNames = [...new Set(lines)];
    let duplicateNames = [];

    commitStateChange(
      roomId,
      (remoteState) => {
        const existingPlayers = remoteState.players || [];
        const existingNameSet = new Set(existingPlayers.map((p) => p.name));

        const toAdd = [];
        for (const name of uniqueNewNames) {
          if (existingNameSet.has(name)) {
            duplicateNames.push(name);
          } else {
            toAdd.push({
              id: '_' + Math.random().toString(36).substr(2, 9),
              name,
              status: 'active',
              played: 0,
              consecutivePlay: 0,
              consecutiveRest: 0,
            });
          }
        }

        if (toAdd.length === 0) {
          return `⚠️ 輸入的球員（${duplicateNames.join('、')}）皆已在名冊中，未重複新增！`;
        }

        remoteState.players = [...existingPlayers, ...toAdd];
        remoteState.isRosterLocked = true;

        if (remoteState.currentMatch) {
          remoteState.upcomingMatch = generateUpcomingMatch(
            remoteState.currentMatch,
            remoteState.players,
            remoteState.history
          );
        }

        return remoteState;
      },
      () => {
        if (onSuccess) onSuccess();
        if (duplicateNames.length > 0) {
          alert(
            `已新增其餘球員！以下名字因已存在名冊中已自動略過：${duplicateNames.join('、')}`
          );
        }
      }
    );
  };

  // 業務指令 2：修改球員姓名並同步歷史紀錄
  const updatePlayerName = (id, rawName, onSuccess, onInvalid) => {
    const trimmed = rawName.trim();
    const currentPlayer = players.find((x) => x.id === id);

    if (!trimmed) {
      alert('球員名稱不能為空白！');
      if (onInvalid) onInvalid();
      return;
    }

    if (currentPlayer && currentPlayer.name === trimmed) {
      if (onSuccess) onSuccess();
      return;
    }

    commitStateChange(
      roomId,
      (remoteState) => {
        const p = remoteState.players.find((x) => x.id === id);
        if (!p) return null;

        if (
          remoteState.players.some((x) => x.id !== id && x.name === trimmed)
        ) {
          return `⚠️ 名冊中已經有「${trimmed}」了，請使用不同的名字區分！`;
        }

        p.name = trimmed;

        if (remoteState.history) {
          remoteState.history = remoteState.history.map((h) => ({
            ...h,
            teamANames: (h.teamAIds || []).map(
              (pid) =>
                (remoteState.players.find((x) => x.id === pid) || {}).name ||
                '未知'
            ),
            teamBNames: (h.teamBIds || []).map(
              (pid) =>
                (remoteState.players.find((x) => x.id === pid) || {}).name ||
                '未知'
            ),
          }));
        }
        remoteState.lastActivityAt = Date.now();
        return remoteState;
      },
      () => {
        if (onSuccess) onSuccess();
      }
    );
  };

  // 業務指令 3：切換在場 / 不在場狀態（場上球員離開自動遞補）
  const changePlayerStatus = (id, newStatus) => {
    let postAlert = null;

    commitStateChange(
      roomId,
      (remoteState) => {
        const p = remoteState.players.find((x) => x.id === id);
        if (!p) return null;
        p.status = newStatus;
        if (newStatus === 'active') {
          p.consecutiveRest = 0;
        }

        if (remoteState.currentMatch) {
          let { teamA, teamB } = remoteState.currentMatch;
          const currentIds = [...teamA, ...teamB];

          if (newStatus === 'absent' && currentIds.includes(id)) {
            const remoteActive = remoteState.players.filter(
              (x) => x.status === 'active'
            );

            if (remoteActive.length < 4) {
              remoteState.currentMatch = null;
              remoteState.upcomingMatch = null;
              postAlert = `⚠️ 「${p.name}」已設為不在場，目前在場人數不足 4 人，已暫停本場比賽！`;
              return remoteState;
            }

            const benchPlayers = remoteActive
              .filter((x) => !currentIds.includes(x.id))
              .sort(
                (a, b) =>
                  (b.consecutiveRest || 0) - (a.consecutiveRest || 0) ||
                  Math.random() - 0.5
              );

            const substitute = benchPlayers[0];
            if (substitute) {
              teamA = teamA.map((pid) => (pid === id ? substitute.id : pid));
              teamB = teamB.map((pid) => (pid === id ? substitute.id : pid));
              remoteState.currentMatch.teamA = teamA;
              remoteState.currentMatch.teamB = teamB;
            }
          }

          remoteState.upcomingMatch = generateUpcomingMatch(
            remoteState.currentMatch,
            remoteState.players,
            remoteState.history
          );
        }

        return remoteState;
      },
      () => {
        if (postAlert) alert(postAlert);
      }
    );
  };

  // 業務指令 4：開始第一場或完成本場進入下一場
  const finishAndNextMatch = () => {
    const wasPlayingLocally = Boolean(state.currentMatch);
    let postMessage = null;

    commitStateChange(
      roomId,
      (remoteState) => {
        if (wasPlayingLocally && !remoteState.currentMatch) {
          return '⚠️ 賽況剛剛已被其他管理員清空重置，本次「下一場」操作已自動取消！';
        }

        const remoteActive = remoteState.players.filter(
          (p) => p.status === 'active'
        );
        const getRemoteName = (id) =>
          (remoteState.players.find((p) => p.id === id) || {}).name || '未知';

        if (!remoteState.currentMatch) {
          if (remoteActive.length < 4) {
            return '在場人數不足 4 人，請先點擊下方「+ 新增球員」加入至少 4 位在場球員！';
          }
          const firstMatch = pickFourPlayers(remoteActive, remoteState.history);
          remoteState.currentMatch = { ...firstMatch, matchNumber: 1 };
          remoteState.upcomingMatch = generateUpcomingMatch(
            remoteState.currentMatch,
            remoteState.players,
            remoteState.history
          );
          return remoteState;
        }

        const currentIds = [
          ...remoteState.currentMatch.teamA,
          ...remoteState.currentMatch.teamB,
        ];
        remoteState.players.forEach((p) => {
          if (currentIds.includes(p.id)) {
            p.played = (p.played || 0) + 1;
            p.consecutivePlay = (p.consecutivePlay || 0) + 1;
            p.consecutiveRest = 0;
          } else if (p.status === 'active') {
            p.consecutivePlay = 0;
            p.consecutiveRest = (p.consecutiveRest || 0) + 1;
          }
        });

        remoteState.history.push({
          matchNumber:
            remoteState.currentMatch.matchNumber ||
            remoteState.history.length + 1,
          teamAIds: [...remoteState.currentMatch.teamA],
          teamBIds: [...remoteState.currentMatch.teamB],
          teamANames: [
            getRemoteName(remoteState.currentMatch.teamA[0]),
            getRemoteName(remoteState.currentMatch.teamA[1]),
          ],
          teamBNames: [
            getRemoteName(remoteState.currentMatch.teamB[0]),
            getRemoteName(remoteState.currentMatch.teamB[1]),
          ],
          time: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });

        if (remoteActive.length < 4) {
          remoteState.currentMatch = null;
          remoteState.upcomingMatch = null;
          postMessage =
            '本場已結算並寫入紀錄！但目前在場人數不足 4 人，已暫停自動排賽。';
          return remoteState;
        }

        let nextMatch = remoteState.upcomingMatch;
        const validNext =
          nextMatch &&
          [...nextMatch.teamA, ...nextMatch.teamB].every((id) =>
            remoteActive.some((p) => p.id === id)
          );

        if (!validNext) {
          nextMatch = pickFourPlayers(remoteActive, remoteState.history);
        }

        remoteState.currentMatch = {
          ...nextMatch,
          matchNumber: (remoteState.history.length || 0) + 1,
        };
        remoteState.upcomingMatch = generateUpcomingMatch(
          remoteState.currentMatch,
          remoteState.players,
          remoteState.history
        );

        return remoteState;
      },
      () => {
        if (postMessage) alert(postMessage);
      }
    );
  };

  // 業務指令 5：替換場上球員或與對面拆夥重組
  const swapPlayer = (swapOutId, targetInId, onSuccess) => {
    if (!swapOutId || !targetInId || swapOutId === targetInId) return;

    commitStateChange(
      roomId,
      (remoteState) => {
        if (!remoteState.currentMatch) {
          return '目前場上已無進行中的比賽，無法替換！';
        }

        let { teamA, teamB } = remoteState.currentMatch;
        const isInOnCourt =
          teamA.includes(targetInId) || teamB.includes(targetInId);

        if (isInOnCourt) {
          const swapTwoIds = (arr) =>
            arr.map((id) => {
              if (id === swapOutId) return targetInId;
              if (id === targetInId) return swapOutId;
              return id;
            });
          teamA = swapTwoIds(teamA);
          teamB = swapTwoIds(teamB);
        } else {
          if (teamA.includes(swapOutId)) {
            teamA = teamA.map((id) => (id === swapOutId ? targetInId : id));
          } else {
            teamB = teamB.map((id) => (id === swapOutId ? targetInId : id));
          }
        }

        remoteState.currentMatch.teamA = teamA;
        remoteState.currentMatch.teamB = teamB;
        remoteState.upcomingMatch = generateUpcomingMatch(
          remoteState.currentMatch,
          remoteState.players,
          remoteState.history
        );
        return remoteState;
      },
      () => {
        if (onSuccess) onSuccess();
      }
    );
  };

  // 業務指令 6：清空結算所有比賽
  const endAllMatches = (onSuccess) => {
    commitStateChange(
      roomId,
      (remoteState) => {
        const empty = createEmptyState();
        empty.version = remoteState.version;
        return empty;
      },
      () => {
        if (onSuccess) onSuccess();
      }
    );
  };

  // 業務指令 7：30 分鐘沒人操作自動清空
  useEffect(() => {

    // 還沒載入時間戳記，或房間本來就是空的，就不做事
    if (!state?.updatedAt) return;

    const isEmpty =
      (!state.players || state.players.length === 0) &&
      (!state.history || state.history.length === 0);
    if (isEmpty) return;

    const checkAndAutoClear = () => {
      const elapsed = Date.now() - state.updatedAt;
      
      if (elapsed >= AUTO_CLEAR_MS) {
        endAllMatches();
      }
    };

    // 1. 收到最新狀態或剛打開網頁時，立刻檢查一次
    checkAndAutoClear();

    // 2. 網頁開著時，每 60 秒檢查一次
    const timer = setInterval(checkAndAutoClear,60 * 1000);
    return () => clearInterval(timer);
  }, [state?.updatedAt, state?.players?.length, state?.history?.length, roomId]);

  // 複製分享連結
  const copyShareLink = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      alert('已複製此看板網址！直接貼到 LINE 群組，大家點開就能看到即時排程。');
    });
  };

  return {
    state,
    isSynced,
    isDark,
    toggleTheme,
    players,
    activePlayers,
    getName,
    isPlaying,
    currentCourtIds,
    restingPlayers,
    sortedHistory,
    playerStatsMap,
    batchAddPlayers,
    updatePlayerName,
    changePlayerStatus,
    finishAndNextMatch,
    swapPlayer,
    endAllMatches,
    copyShareLink,
  };
}
