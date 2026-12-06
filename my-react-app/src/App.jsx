import { useState, useEffect, useRef } from 'react';
import './App.css';
import { pickFourPlayers, generateUpcomingMatch } from './utils/matchmaker';
import { createEmptyState, subscribeToRoom, commitStateChange } from './services/firebaseService';

function App() {
  const roomId = window.location.hash.replace('#', '') || 'main-court';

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
    setIsDark(prev => {
      const next = !prev;
      localStorage.setItem('badminton-theme', next ? 'dark' : 'light');
      return next;
    });
  };

  const [showAddBox, setShowAddBox] = useState(false);
  const [batchAddText, setBatchAddText] = useState('');

  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const [showSwapModal, setShowSwapModal] = useState(false);
  const [swapOutId, setSwapOutId] = useState('');
  const [showEndModal, setShowEndModal] = useState(false);

  const editInputRef = useRef(null);
  const batchTextareaRef = useRef(null);

  useEffect(() => {
    const unsubscribe = subscribeToRoom(roomId, (newData) => {
      setState(newData);
      setIsSynced(true);
    });
    return () => unsubscribe();
  }, [roomId]);

  const players = state.players || [];
  const activePlayers = players.filter(p => p.status === 'active');
  const getName = (id) => (players.find(p => p.id === id) || {}).name || '未知';

  const openBatchAddBox = () => {
    setShowAddBox(true);
    setTimeout(() => {
      batchTextareaRef.current?.focus();
    }, 50);
  };

  const handleBatchAddPlayers = () => {
    const lines = batchAddText
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    if (lines.length === 0) {
      alert('請至少輸入一位球員名字！');
      return;
    }

    const uniqueNewNames = [...new Set(lines)];
    let duplicateNames = [];

    commitStateChange(roomId, (remoteState) => {
      const existingPlayers = remoteState.players || [];
      const existingNameSet = new Set(existingPlayers.map(p => p.name));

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
            consecutiveRest: 0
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
    }, () => {
      setBatchAddText('');
      setShowAddBox(false);
      if (duplicateNames.length > 0) {
        alert(`已新增其餘球員！以下名字因已存在名冊中已自動略過：${duplicateNames.join('、')}`);
      }
    });
  };

  const startEditingPlayer = (player) => {
    setEditingPlayerId(player.id);
    setEditingName(player.name);
    setTimeout(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }, 30);
  };

  const cancelEditingPlayer = () => {
    setEditingPlayerId(null);
    setEditingName('');
  };

  const confirmUpdatePlayerName = (id) => {
    const trimmed = editingName.trim();
    const currentPlayer = players.find(x => x.id === id);

    if (!trimmed) {
      alert('球員名稱不能為空白！');
      editInputRef.current?.focus();
      return;
    }

    if (currentPlayer && currentPlayer.name === trimmed) {
      setEditingPlayerId(null);
      setEditingName('');
      return;
    }

    commitStateChange(roomId, (remoteState) => {
      const p = remoteState.players.find(x => x.id === id);
      if (!p) return null;

      if (remoteState.players.some(x => x.id !== id && x.name === trimmed)) {
        return `⚠️ 名冊中已經有「${trimmed}」了，請使用不同的名字區分！`;
      }

      p.name = trimmed;

      if (remoteState.history) {
        remoteState.history = remoteState.history.map(h => ({
          ...h,
          teamANames: (h.teamAIds || []).map(pid => (remoteState.players.find(x => x.id === pid) || {}).name || '未知'),
          teamBNames: (h.teamBIds || []).map(pid => (remoteState.players.find(x => x.id === pid) || {}).name || '未知')
        }));
      }
      return remoteState;
    }, () => {
      setEditingPlayerId(null);
      setEditingName('');
    });
  };

  const changePlayerStatus = (id, newStatus) => {
    let postAlert = null;

    commitStateChange(roomId, (remoteState) => {
      const p = remoteState.players.find(x => x.id === id);
      if (!p) return null;
      p.status = newStatus;
      if (newStatus === 'active') {
        p.consecutiveRest = 0;
      }

      if (remoteState.currentMatch) {
        let { teamA, teamB } = remoteState.currentMatch;
        const currentIds = [...teamA, ...teamB];

        if (newStatus === 'absent' && currentIds.includes(id)) {
          const remoteActive = remoteState.players.filter(x => x.status === 'active');

          if (remoteActive.length < 4) {
            remoteState.currentMatch = null;
            remoteState.upcomingMatch = null;
            postAlert = `⚠️ 「${p.name}」已設為不在場，目前在場人數不足 4 人，已暫停本場比賽！`;
            return remoteState;
          }

          const benchPlayers = remoteActive
            .filter(x => !currentIds.includes(x.id))
            .sort((a, b) => ((b.consecutiveRest || 0) - (a.consecutiveRest || 0)) || (Math.random() - 0.5));

          const substitute = benchPlayers[0];
          if (substitute) {
            teamA = teamA.map(pid => (pid === id ? substitute.id : pid));
            teamB = teamB.map(pid => (pid === id ? substitute.id : pid));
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
    }, () => {
      if (postAlert) alert(postAlert);
    });
  };

  const handleFinishAndNext = () => {
    const wasPlayingLocally = Boolean(state.currentMatch);
    let postMessage = null;

    commitStateChange(roomId, (remoteState) => {
      if (wasPlayingLocally && !remoteState.currentMatch) {
        return '⚠️ 賽況剛剛已被其他管理員清空重置，本次「下一場」操作已自動取消！';
      }

      const remoteActive = remoteState.players.filter(p => p.status === 'active');
      const getRemoteName = id => (remoteState.players.find(p => p.id === id) || {}).name || '未知';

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

      const currentIds = [...remoteState.currentMatch.teamA, ...remoteState.currentMatch.teamB];
      remoteState.players.forEach(p => {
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
        matchNumber: remoteState.currentMatch.matchNumber || (remoteState.history.length + 1),
        teamAIds: [...remoteState.currentMatch.teamA],
        teamBIds: [...remoteState.currentMatch.teamB],
        teamANames: [getRemoteName(remoteState.currentMatch.teamA[0]), getRemoteName(remoteState.currentMatch.teamA[1])],
        teamBNames: [getRemoteName(remoteState.currentMatch.teamB[0]), getRemoteName(remoteState.currentMatch.teamB[1])],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });

      if (remoteActive.length < 4) {
        remoteState.currentMatch = null;
        remoteState.upcomingMatch = null;
        postMessage = '本場已結算並寫入紀錄！但目前在場人數不足 4 人，已暫停自動排賽。';
        return remoteState;
      }

      let nextMatch = remoteState.upcomingMatch;
      const validNext = nextMatch && [...nextMatch.teamA, ...nextMatch.teamB].every(id =>
        remoteActive.some(p => p.id === id)
      );

      if (!validNext) {
        nextMatch = pickFourPlayers(remoteActive, remoteState.history);
      }

      remoteState.currentMatch = {
        ...nextMatch,
        matchNumber: (remoteState.history.length || 0) + 1
      };
      remoteState.upcomingMatch = generateUpcomingMatch(
        remoteState.currentMatch,
        remoteState.players,
        remoteState.history
      );

      return remoteState;
    }, () => {
      if (postMessage) alert(postMessage);
    });
  };

  const openSwapModal = (targetPlayerId) => {
    if (!state.currentMatch || !targetPlayerId) return;
    if (activePlayers.length <= 1) {
      alert('目前沒有其他在場球員可供替換或調整！');
      return;
    }

    setSwapOutId(targetPlayerId);
    setShowSwapModal(true);
  };

  const executeDirectSwap = (targetInId) => {
    if (!swapOutId || !targetInId || swapOutId === targetInId) return;

    commitStateChange(roomId, (remoteState) => {
      if (!remoteState.currentMatch) {
        return '目前場上已無進行中的比賽，無法替換！';
      }

      let { teamA, teamB } = remoteState.currentMatch;
      const isInOnCourt = teamA.includes(targetInId) || teamB.includes(targetInId);

      if (isInOnCourt) {
        const swapTwoIds = arr => arr.map(id => {
          if (id === swapOutId) return targetInId;
          if (id === targetInId) return swapOutId;
          return id;
        });
        teamA = swapTwoIds(teamA);
        teamB = swapTwoIds(teamB);
      } else {
        if (teamA.includes(swapOutId)) {
          teamA = teamA.map(id => id === swapOutId ? targetInId : id);
        } else {
          teamB = teamB.map(id => id === swapOutId ? targetInId : id);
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
    }, () => {
      setShowSwapModal(false);
    });
  };

  const openEndSessionModal = () => {
    setShowEndModal(true);
  };

  const executeEndAllMatches = () => {
    commitStateChange(roomId, (remoteState) => {
      const empty = createEmptyState();
      empty.version = remoteState.version;
      return empty;
    }, () => {
      setBatchAddText('');
      setShowAddBox(false);
      setEditingPlayerId(null);
      setEditingName('');
      setShowEndModal(false);
    });
  };

  const copyShareLink = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      alert('已複製此看板網址！直接貼到 LINE 群組，大家點開就能看到即時排程。');
    });
  };

  const isPlaying = Boolean(state.currentMatch);
  const currentCourtIds = isPlaying ? [...state.currentMatch.teamA, ...state.currentMatch.teamB] : [];
  const restingPlayers = activePlayers.filter(p => !currentCourtIds.includes(p.id));
  const sortedHistory = [...(state.history || [])].sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  const benchCandidates = activePlayers.filter(p => !currentCourtIds.includes(p.id));

  const isSwapOutTeamA = isPlaying && state.currentMatch.teamA.includes(swapOutId);
  const oppositeTeamIds = isPlaying
    ? (isSwapOutTeamA ? state.currentMatch.teamB : state.currentMatch.teamA)
    : [];
  const courtCandidates = activePlayers.filter(p => oppositeTeamIds.includes(p.id));

  return (
    <div className={`min-h-screen w-full pb-6 relative transition-colors duration-200 ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>
      {/* 固定鋪滿全螢幕的背景底層，杜絕手機版底部露白 */}
      <div
        style={{ zIndex: -1 }}
        className={`fixed inset-0 transition-colors duration-200 ${isDark ? 'bg-gray-900' : 'bg-gray-100'}`}
      ></div>

      {/* 頂部導覽列 */}
      <header className={`sticky top-0 z-40 shadow-md transition-colors duration-200 ${isDark ? 'bg-gray-800 text-white border-b border-gray-700' : 'bg-white text-gray-800 border-b border-gray-200'}`}>
        <div className="max-w-4xl mx-auto px-4 py-3 flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <i className={`fa-solid fa-feather text-xl ${isDark ? 'text-green-400' : 'text-green-600'}`}></i>
            <h1 className="font-bold text-lg tracking-wide">羽球對戰即時看板</h1>
          </div>
          <div className="flex items-center space-x-2">
            <span className={`text-xs px-2.5 py-1 rounded-full border flex items-center space-x-1.5 ${
              isDark
                ? 'bg-gray-900 text-green-400 border-green-500'
                : 'bg-green-50 text-green-700 border-green-300'
            }`}>
              <span className={`w-2 h-2 rounded-full animate-pulse ${isDark ? 'bg-green-400' : 'bg-green-500'}`}></span>
              <span className="hidden sm:inline">{isSynced ? '即時同步中' : '連線中'}</span>
            </span>

            {/* 深色 / 淺色背景切換按鈕 */}
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? '切換為淺色白底模式' : '切換為深色暗黑模式'}
              className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center space-x-1 font-medium border shadow-sm transition ${
                isDark
                  ? 'bg-gray-700 hover:bg-gray-600 text-yellow-300 border-gray-600'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-300'
              }`}
            >
              <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
              <span>{isDark ? '白底' : '黑底'}</span>
            </button>

            <button
              type="button"
              onClick={copyShareLink}
              className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center space-x-1 font-medium border shadow-sm transition ${
                isDark
                  ? 'bg-gray-700 hover:bg-gray-600 text-gray-100 border-gray-600'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-300'
              }`}
            >
              <i className={`fa-solid fa-share-nodes ${isDark ? 'text-blue-400' : 'text-blue-600'}`}></i>
              <span>分享</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl w-full mx-auto px-4 mt-4 space-y-5">
        {/* 目前賽況卡片 */}
        <section className={`rounded-2xl overflow-hidden transition-colors duration-200 ${
          isDark ? 'bg-gray-800 shadow-lg border border-gray-700' : 'bg-white shadow-sm border border-gray-200'
        }`}>
          <div className={`px-4 py-3 flex justify-between items-center border-b ${
            isDark ? 'bg-gray-900 bg-opacity-50 border-gray-700' : 'bg-gray-50 border-gray-200'
          }`}>
            <div className="flex items-center space-x-2">
              <span className={`w-2.5 h-2.5 rounded-full ${isDark ? 'bg-green-400' : 'bg-green-500'}`}></span>
              <h2 className={`font-bold text-base ${isDark ? 'text-gray-100' : 'text-gray-700'}`}>目前賽況</h2>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                  isPlaying
                    ? isDark
                      ? 'bg-green-900 text-green-300 border border-green-600 font-bold'
                      : 'bg-green-100 text-green-700 font-bold'
                    : isDark
                      ? 'bg-gray-700 text-gray-400'
                      : 'bg-gray-100 text-gray-500'
                }`}
              >
                {isPlaying ? `第 ${state.currentMatch.matchNumber} 場進行中` : '準備就緒'}
              </span>
            </div>
          </div>

          <div className="p-5">
            {isPlaying ? (
              <div>
                {/* 賽場主視覺：電競藍 vs 輝煌金黃（扁平化現代質感） */}
                <div className={`rounded-2xl p-3.5 sm:p-4 relative border transition-colors duration-200 ${
                  isDark ? 'bg-gray-900 text-white shadow-inner border-gray-700' : 'bg-gray-100 text-gray-800 border-gray-200'
                }`}>
                  <div className="grid grid-cols-2 gap-3 sm:gap-4 relative">
                    <div className={isDark ? 'court-net' : 'court-net-sub'}></div>

                    {/* 組合 A：電競藍 */}
                    <div className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                      isDark ? 'bg-gray-800 border-blue-800' : 'bg-white border-blue-200 shadow-sm'
                    }`}>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2.5 ${
                        isDark
                          ? 'bg-blue-900 text-blue-300 border border-blue-600'
                          : 'bg-blue-100 text-blue-700'
                      }`}>
                        組合 A
                      </span>
                      <div className="w-full space-y-2.5">
                        {state.currentMatch.teamA.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => openSwapModal(pid)}
                            className="w-full py-3 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white border border-blue-500 shadow-sm flex items-center justify-center transition-colors duration-150"
                          >
                            <span className="text-base sm:text-lg font-extrabold tracking-wide truncate">
                              {getName(pid)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 組合 B：電競輝煌金黃 */}
                    <div className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                      isDark ? 'bg-gray-800 border-yellow-700' : 'bg-white border-yellow-300 shadow-sm'
                    }`}>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2.5 ${
                        isDark
                          ? 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        組合 B
                      </span>
                      <div className="w-full space-y-2.5">
                        {state.currentMatch.teamB.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => openSwapModal(pid)}
                            className="w-full py-3 px-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 active:bg-yellow-500 text-gray-900 border border-yellow-300 shadow-sm flex items-center justify-center transition-colors duration-150"
                          >
                            <span className="text-base sm:text-lg font-extrabold tracking-wide truncate">
                              {getName(pid)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className={`mt-3 text-center text-[11px] flex items-center justify-center space-x-1 ${
                    isDark ? 'text-gray-400' : 'text-gray-500'
                  }`}>
                    <i className={`fa-regular fa-hand-pointer ${isDark ? 'text-gray-300' : 'text-gray-600'}`}></i>
                    <span>點擊球員按鈕即可替換或與對面換搭檔</span>
                  </div>
                </div>

                {/* 本場輪休列 */}
                <div className={`mt-3 flex items-center space-x-2 text-xs p-2.5 rounded-lg border ${
                  isDark ? 'text-gray-400 bg-gray-900 border-gray-700' : 'text-gray-600 bg-gray-50 border-gray-200'
                }`}>
                  <i className={`fa-solid fa-mug-hot ${isDark ? 'text-yellow-400' : 'text-yellow-500'}`}></i>
                  <span className={`font-bold ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>本場輪休：</span>
                  <span className={`font-medium ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>
                    {restingPlayers.length > 0 ? restingPlayers.map(p => p.name).join('、') : '無人輪休'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center">
                <i className={`fa-solid fa-people-arrows text-3xl mb-2 ${isDark ? 'text-gray-600' : 'text-gray-300'}`}></i>
                <p className={`text-sm font-medium ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                  尚未開賽，請點擊下方按鈕開始第一場
                </p>
              </div>
            )}

            {/* 下一場預排陣容（雙欄分上下排列，與上方賽況視覺對齊） */}
            {state.upcomingMatch && (
              <div className={`mt-4 p-3.5 sm:p-4 rounded-2xl border ${
                isDark ? 'border-indigo-800 bg-gray-900' : 'border-blue-200 bg-blue-50 bg-opacity-60'
              }`}>
                <div className="flex items-center space-x-2 mb-2.5">
                  <i className={`fa-solid fa-forward text-sm ${isDark ? 'text-indigo-400' : 'text-blue-600'}`}></i>
                  <h3 className={`text-sm font-bold ${isDark ? 'text-indigo-300' : 'text-blue-900'}`}>下一場預排陣容</h3>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium border ${
                    isDark
                      ? 'bg-indigo-900 text-indigo-200 border-indigo-700'
                      : 'bg-blue-100 text-blue-700 border-blue-200'
                  }`}>
                    即時聯動
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 relative">
                  <div className={isDark ? 'court-net' : 'court-net-sub'}></div>

                  {/* 預定 A 組 */}
                  <div className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                    isDark ? 'bg-gray-800 border-blue-900' : 'bg-white border-blue-200 shadow-sm'
                  }`}>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2 ${
                      isDark
                        ? 'bg-blue-900 bg-opacity-60 text-blue-300 border border-blue-700'
                        : 'bg-blue-100 text-blue-700'
                    }`}>
                      預定 A 組
                    </span>
                    <div className="w-full space-y-1.5">
                      {state.upcomingMatch.teamA.map((pid) => (
                        <div
                          key={pid}
                          className={`w-full py-2 px-2.5 rounded-lg text-center border ${
                            isDark
                              ? 'bg-gray-900 text-blue-300 border-blue-800'
                              : 'bg-blue-50 text-blue-900 border-blue-200'
                          }`}
                        >
                          <span className="text-sm sm:text-base font-bold tracking-wide truncate block">
                            {getName(pid)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 預定 B 組 */}
                  <div className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                    isDark ? 'bg-gray-800 border-yellow-800' : 'bg-white border-yellow-300 shadow-sm'
                  }`}>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2 ${
                      isDark
                        ? 'bg-yellow-900 bg-opacity-60 text-yellow-300 border border-yellow-700'
                        : 'bg-yellow-100 text-yellow-800'
                    }`}>
                      預定 B 組
                    </span>
                    <div className="w-full space-y-1.5">
                      {state.upcomingMatch.teamB.map((pid) => (
                        <div
                          key={pid}
                          className={`w-full py-2 px-2.5 rounded-lg text-center border ${
                            isDark
                              ? 'bg-gray-900 text-yellow-300 border-yellow-800'
                              : 'bg-yellow-50 text-yellow-900 border-yellow-200'
                          }`}
                        >
                          <span className="text-sm sm:text-base font-bold tracking-wide truncate block">
                            {getName(pid)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 主行動按鈕 */}
            <button
              onClick={handleFinishAndNext}
              className={`mt-4 w-full py-3.5 rounded-xl font-bold flex items-center justify-center space-x-2 shadow-lg transition ${
                isPlaying
                  ? 'bg-green-500 hover:bg-green-400 text-gray-900'
                  : 'bg-green-600 hover:bg-green-500 text-white'
              }`}
            >
              <i className={`fa-solid ${isPlaying ? 'fa-forward-step' : 'fa-play'}`}></i>
              <span>{isPlaying ? '完成本場並進入下一場' : '開始第一場賽事'}</span>
            </button>
          </div>
        </section>

        {/* 球員名冊與出勤管理 */}
        <section className={`rounded-2xl p-4 sm:p-5 transition-colors duration-200 ${
          isDark ? 'bg-gray-800 shadow-lg border border-gray-700' : 'bg-white shadow-sm border border-gray-200'
        }`}>
          <div className="mb-3">
            <h2 className={`font-bold text-base ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>球員名冊與出勤管理</h2>
            <p className="text-xs text-gray-400">點擊左側鉛筆圖示可修改名字；點擊下方「+ 新增球員」可批次加入新成員</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={`text-xs text-gray-400 border-b pb-2 ${isDark ? 'border-gray-700' : 'border-gray-100'}`}>
                  <th className="py-2 font-medium pl-1">球員名稱</th>
                  <th className="py-2 font-medium text-center px-1">已出賽</th>
                  <th className="py-2 font-medium text-center px-1">連打</th>
                  <th className="py-2 font-medium text-center px-1">連休</th>
                  <th className="py-2 font-medium text-right pr-1">出勤狀態</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-gray-700' : 'divide-gray-100'}`}>
                {players.length === 0 ? (
                  <tr>
                    <td colSpan="5" className={`py-6 text-center text-xs ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                      尚無球員，請點擊下方「+ 新增球員」批次輸入今日名單。
                    </td>
                  </tr>
                ) : (
                  players.map((p) => {
                    const isActive = p.status === 'active';
                    const isEditing = editingPlayerId === p.id;

                    let realPlayed = 0;
                    let realCPlay = 0;
                    let realCRest = 0;

                    for (const h of sortedHistory) {
                      const ids = [...(h.teamAIds || []), ...(h.teamBIds || [])];
                      if (ids.includes(p.id)) realPlayed++;
                    }

                    for (let i = sortedHistory.length - 1; i >= 0; i--) {
                      const ids = [...(sortedHistory[i].teamAIds || []), ...(sortedHistory[i].teamBIds || [])];
                      if (ids.includes(p.id)) realCPlay++;
                      else break;
                    }

                    if (isActive && realCPlay === 0) {
                      for (let i = sortedHistory.length - 1; i >= 0; i--) {
                        const ids = [...(sortedHistory[i].teamAIds || []), ...(sortedHistory[i].teamBIds || [])];
                        if (!ids.includes(p.id)) realCRest++;
                        else break;
                      }
                      realCRest = Math.min(realCRest, p.consecutiveRest ?? realCRest);
                    }

                    return (
                      <tr key={p.id} className={`transition ${isDark ? 'hover:bg-gray-700 hover:bg-opacity-50' : 'hover:bg-gray-50'}`}>
                        <td className="py-2">
                          <div className="flex items-center space-x-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  title="確認改名"
                                  onClick={() => confirmUpdatePlayerName(p.id)}
                                  className="w-7 h-7 shrink-0 bg-green-500 hover:bg-green-400 text-gray-900 rounded-md transition shadow-sm flex items-center justify-center"
                                >
                                  <i className="fa-solid fa-check text-xs"></i>
                                </button>
                                <input
                                  ref={editInputRef}
                                  type="text"
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      confirmUpdatePlayerName(p.id);
                                    } else if (e.key === 'Escape') {
                                      cancelEditingPlayer();
                                    }
                                  }}
                                  className={`w-24 sm:w-32 font-bold px-2 py-1 rounded-md border border-green-500 focus:outline-none transition ${
                                    isDark ? 'text-white bg-gray-900' : 'text-gray-800 bg-white'
                                  }`}
                                />
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  title="修改名字"
                                  onClick={() => startEditingPlayer(p)}
                                  className={`w-7 h-7 shrink-0 rounded-md transition flex items-center justify-center ${
                                    isDark
                                      ? 'text-gray-500 hover:text-green-400 active:bg-gray-700'
                                      : 'text-gray-300 hover:text-green-600 active:bg-green-50'
                                  }`}
                                >
                                  <i className="fa-solid fa-pen text-[11px]"></i>
                                </button>
                                <span className={`font-bold py-1 max-w-[96px] sm:max-w-[140px] truncate select-none ${
                                  isDark ? 'text-gray-100' : 'text-gray-800'
                                }`}>
                                  {p.name}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className={`py-2 text-center font-bold px-1 ${isDark ? 'text-green-400' : 'text-green-600'}`}>
                          {realPlayed}
                        </td>
                        <td className="py-2 text-center px-1">
                          {realCPlay > 0 ? (
                            <span className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                              isDark
                                ? 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                                : 'bg-yellow-100 text-yellow-800'
                            }`}>
                              {realCPlay}
                            </span>
                          ) : (
                            <span className={isDark ? 'text-gray-600' : 'text-gray-300'}>0</span>
                          )}
                        </td>
                        <td className="py-2 text-center px-1">
                          {realCRest > 0 ? (
                            <span className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                              isDark
                                ? 'bg-blue-900 text-blue-300 border border-blue-600'
                                : 'bg-blue-100 text-blue-800'
                            }`}>
                              {realCRest}
                            </span>
                          ) : (
                            <span className={isDark ? 'text-gray-600' : 'text-gray-300'}>0</span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <select
                            value={p.status}
                            onChange={(e) => changePlayerStatus(p.id, e.target.value)}
                            className={`text-xs font-bold px-2 py-1 rounded-lg border focus:outline-none ${
                              isDark
                                ? isActive
                                  ? 'bg-gray-900 text-green-400 border-green-600'
                                  : 'bg-gray-900 text-gray-400 border-gray-600'
                                : isActive
                                  ? 'bg-green-50 text-green-700 border-green-200'
                                  : 'bg-gray-100 text-gray-600 border-gray-300'
                            }`}
                          >
                            <option value="active">🟢 在場</option>
                            <option value="absent">⚪ 不在場</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 批次新增球員 */}
          <div className={`mt-3 pt-3 border-t border-dashed ${isDark ? 'border-gray-700' : 'border-gray-200'}`}>
            {!showAddBox ? (
              <button
                type="button"
                onClick={openBatchAddBox}
                className={`w-full py-2.5 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center space-x-1.5 transition ${
                  isDark
                    ? 'border-gray-600 hover:border-green-500 hover:bg-gray-700 text-green-400'
                    : 'border-green-300 hover:border-green-500 hover:bg-green-50 text-green-700'
                }`}
              >
                <i className="fa-solid fa-plus"></i>
                <span>新增球員（批次輸入）</span>
              </button>
            ) : (
              <div className={`p-3 rounded-xl border ${
                isDark ? 'bg-gray-900 border-gray-700' : 'bg-gray-50 border-green-200'
              }`}>
                <div className="flex justify-between items-center mb-1.5">
                  <label className={`text-xs font-bold ${isDark ? 'text-gray-200' : 'text-gray-700'}`}>
                    批次新增球員（一行一位）：
                  </label>
                  <span className="text-[11px] text-gray-400">將接續加在現有名單後方</span>
                </div>
                <textarea
                  ref={batchTextareaRef}
                  rows="4"
                  value={batchAddText}
                  onChange={(e) => setBatchAddText(e.target.value)}
                  placeholder={"請輸入要加入的球員名字，一行一人\n王小明\n李小美\n陳大華\n張志豪"}
                  className={`w-full text-sm font-medium p-2.5 border rounded-lg focus:outline-none transition border-green-500 ${
                    isDark ? 'bg-gray-800 text-white' : 'bg-white text-gray-800'
                  }`}
                ></textarea>
                <div className="mt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddBox(false);
                      setBatchAddText('');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                      isDark ? 'text-gray-300 bg-gray-700 hover:bg-gray-600' : 'text-gray-600 bg-gray-200 hover:bg-gray-300'
                    }`}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchAddPlayers}
                    className="px-4 py-1.5 text-xs font-bold text-gray-900 bg-green-500 hover:bg-green-400 rounded-lg shadow-sm flex items-center space-x-1 transition"
                  >
                    <i className="fa-solid fa-check"></i>
                    <span>確認新增</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className={`mt-4 pt-3 border-t flex justify-between items-center text-xs ${isDark ? 'border-gray-700' : 'border-gray-100'}`}>
            <span className="text-gray-400">{`在場球員: ${activePlayers.length} 人 / 總球員: ${players.length} 人`}</span>
          </div>
        </section>

        {/* 清空結算按鈕 */}
        <div className="pt-1 pb-1">
          <button
            onClick={openEndSessionModal}
            className="w-full bg-red-600 hover:bg-red-500 active:bg-red-700 text-white py-3.5 rounded-2xl font-bold flex items-center justify-center space-x-2 shadow-lg transition active:scale-[0.99]"
          >
            <i className="fa-solid fa-circle-stop text-lg text-white"></i>
            <span className="text-base tracking-wide">完成所有比賽 (清空結算)</span>
          </button>
        </div>

        {/* 已對戰組合紀錄 */}
        <section className={`rounded-2xl p-5 transition-colors duration-200 ${
          isDark ? 'bg-gray-800 shadow-lg border border-gray-700' : 'bg-white shadow-sm border border-gray-200'
        }`}>
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center space-x-2">
              <i className={`fa-solid fa-clock-rotate-left ${isDark ? 'text-green-400' : 'text-green-600'}`}></i>
              <h2 className={`font-bold text-base ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>已對戰組合紀錄</h2>
            </div>
            <span className="text-xs text-gray-400">{`共 ${sortedHistory.length} 場`}</span>
          </div>

          <div className="space-y-2">
            {sortedHistory.length === 0 ? (
              <div className={`py-6 text-center text-xs ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                尚無任何已完成的對戰紀錄
              </div>
            ) : (
              sortedHistory.map((h, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    isDark ? 'bg-gray-900 border-gray-700' : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <span className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                      isDark ? 'bg-gray-700 text-gray-200' : 'bg-gray-200 text-gray-700'
                    }`}>
                      第 {h.matchNumber} 場
                    </span>
                    <span className="text-gray-400 text-[11px]">{h.time}</span>
                  </div>
                  <div className={`font-bold ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>
                    <span className={isDark ? 'text-blue-400' : 'text-blue-600'}>{h.teamANames.join(' & ')}</span>
                    <span className={`mx-2 font-normal ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>VS</span>
                    <span className={isDark ? 'text-yellow-400' : 'text-yellow-600'}>{h.teamBNames.join(' & ')}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      {/* 替換球員彈窗（手機與網頁版皆置中顯示） */}
      {showSwapModal && isPlaying && (
        <div className={`fixed inset-0 bg-black z-50 flex items-center justify-center p-4 ${
          isDark ? 'bg-opacity-70' : 'bg-opacity-40'
        }`}>
          <div className={`border w-full max-w-sm rounded-2xl p-5 shadow-2xl max-h-[85vh] overflow-y-auto ${
            isDark ? 'bg-gray-800 border-gray-700 text-gray-100' : 'bg-white border-gray-200 text-gray-800'
          }`}>
            <div className="flex justify-between items-center mb-3 pb-3 border-b border-gray-700 border-opacity-50">
              <div className="flex items-center space-x-2 min-w-0">
                <span className={`text-xs font-semibold shrink-0 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                  替換球員：
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-md shrink-0 ${
                  isDark
                    ? isSwapOutTeamA
                      ? 'bg-blue-900 text-blue-300 border border-blue-600'
                      : 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                    : isSwapOutTeamA
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-yellow-100 text-yellow-800'
                }`}>
                  {isSwapOutTeamA ? '組合 A' : '組合 B'}
                </span>
                <span className={`text-base font-black truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  {getName(swapOutId)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSwapModal(false)}
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ml-2 ${
                  isDark ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                <i className="fa-solid fa-xmark text-xs"></i>
              </button>
            </div>

            <div>
              <label className={`text-xs font-semibold block mb-2 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                點擊一位對象立即替換（自動連動預排）：
              </label>

              {benchCandidates.length > 0 && (
                <div className="mb-3">
                  <div className={`text-[11px] font-bold mb-1.5 ${isDark ? 'text-green-400' : 'text-green-700'}`}>
                    場下休息球員（換上場）：
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {benchCandidates.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => executeDirectSwap(p.id)}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition ${
                          isDark
                            ? 'border-green-700 bg-gray-900 hover:bg-green-900 hover:bg-opacity-40'
                            : 'border-green-200 bg-green-50 hover:bg-green-100'
                        }`}
                      >
                        <span className={`text-sm font-bold truncate ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>
                          {p.name}
                        </span>
                        <span className={`text-[10px] font-semibold shrink-0 ml-1 ${isDark ? 'text-green-400' : 'text-green-700'}`}>
                          上場 ⇄
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {courtCandidates.length > 0 && (
                <div>
                  <div className={`text-[11px] font-bold mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                    對面隊伍球員（拆夥重組搭檔）：
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {courtCandidates.map((p) => {
                      const isTeamA = state.currentMatch.teamA.includes(p.id);
                      const teamLabel = isTeamA ? 'A組' : 'B組';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => executeDirectSwap(p.id)}
                          className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition ${
                            isDark
                              ? isTeamA
                                ? 'bg-gray-900 border-blue-700 hover:bg-blue-900 hover:bg-opacity-40'
                                : 'bg-gray-900 border-yellow-700 hover:bg-yellow-900 hover:bg-opacity-40'
                              : isTeamA
                                ? 'bg-blue-50 border-blue-200 hover:bg-blue-100'
                                : 'bg-yellow-50 border-yellow-200 hover:bg-yellow-100'
                          }`}
                        >
                          <span className={`text-sm font-bold truncate ${isDark ? 'text-gray-100' : 'text-gray-800'}`}>
                            {p.name}
                          </span>
                          <span className={`text-[10px] font-semibold shrink-0 ml-1 ${
                            isDark
                              ? isTeamA ? 'text-blue-400' : 'text-yellow-400'
                              : isTeamA ? 'text-blue-700' : 'text-yellow-800'
                          }`}>
                            {teamLabel} ⇄
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 清空結算確認彈窗 */}
      {showEndModal && (
        <div className={`fixed inset-0 bg-black z-50 flex items-center justify-center p-4 ${
          isDark ? 'bg-opacity-70' : 'bg-opacity-40'
        }`}>
          <div className={`border w-full max-w-xs rounded-2xl p-5 shadow-2xl text-center ${
            isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
          }`}>
            <i className={`fa-solid fa-flag-checkered text-3xl mb-2 ${isDark ? 'text-red-400' : 'text-red-500'}`}></i>
            <h3 className={`text-base font-bold ${isDark ? 'text-white' : 'text-gray-800'}`}>結束並完成所有比賽？</h3>
            <p className={`text-xs mt-2 mb-4 leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
              確認後將代表今日打球活動結束，<br />
              <span className={`font-bold ${isDark ? 'text-red-400' : 'text-red-600'}`}>球員名冊、場上賽況與對戰紀錄</span>將全數清空。
            </p>
            <div className="flex justify-center space-x-2">
              <button
                onClick={executeEndAllMatches}
                className="px-4 py-1.5 text-xs font-bold text-gray-900 bg-green-500 hover:bg-green-400 rounded-lg shadow-sm transition"
              >
                確認全部清空
              </button>
              <button
                onClick={() => setShowEndModal(false)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition ${
                  isDark ? 'text-gray-300 bg-gray-700 hover:bg-gray-600' : 'text-gray-600 bg-gray-100 hover:bg-gray-200'
                }`}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;