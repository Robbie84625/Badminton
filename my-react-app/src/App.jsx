import { useState, useEffect, useRef } from 'react';
import './App.css';
import { pickFourPlayers, generateUpcomingMatch } from './utils/matchmaker';
import { createEmptyState, subscribeToRoom, commitStateChange } from './services/firebaseService';

function App() {
  const roomId = window.location.hash.replace('#', '') || 'main-court';

  const [state, setState] = useState(createEmptyState());
  const [isSynced, setIsSynced] = useState(false);

  const [showAddBox, setShowAddBox] = useState(false);
  const [batchAddText, setBatchAddText] = useState('');

  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const [showSwapModal, setShowSwapModal] = useState(false);
  const [swapOutId, setSwapOutId] = useState('');
  const [swapInId, setSwapInId] = useState('');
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

  const openSwapModal = () => {
    if (!state.currentMatch) return;
    if (activePlayers.length <= 1) {
      alert('目前沒有其他在場球員可供替換或調整！');
      return;
    }

    const currentIds = [...state.currentMatch.teamA, ...state.currentMatch.teamB];
    const defaultOut = currentIds[0];
    const candidates = activePlayers.filter(p => p.id !== defaultOut);

    setSwapOutId(defaultOut);
    setSwapInId(candidates[0]?.id || '');
    setShowSwapModal(true);
  };

  const handleSwapOutChange = (newOutId) => {
    setSwapOutId(newOutId);
    const candidates = activePlayers.filter(p => p.id !== newOutId);
    setSwapInId(candidates[0]?.id || '');
  };

  const confirmSwap = () => {
    if (!swapOutId || !swapInId || swapOutId === swapInId) return;

    commitStateChange(roomId, (remoteState) => {
      if (!remoteState.currentMatch) {
        return '目前場上已無進行中的比賽，無法替換！';
      }

      let { teamA, teamB } = remoteState.currentMatch;
      const isInOnCourt = teamA.includes(swapInId) || teamB.includes(swapInId);

      if (isInOnCourt) {
        const swapTwoIds = arr => arr.map(id => {
          if (id === swapOutId) return swapInId;
          if (id === swapInId) return swapOutId;
          return id;
        });
        teamA = swapTwoIds(teamA);
        teamB = swapTwoIds(teamB);
      } else {
        if (teamA.includes(swapOutId)) {
          teamA = teamA.map(id => id === swapOutId ? swapInId : id);
        } else {
          teamB = teamB.map(id => id === swapOutId ? swapInId : id);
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

  const swapOutOptions = currentCourtIds.map(id => players.find(p => p.id === id)).filter(Boolean);
  const swapInCandidates = activePlayers.filter(p => p.id !== swapOutId);
  const benchCandidates = swapInCandidates.filter(p => !currentCourtIds.includes(p.id));
  const courtCandidates = swapInCandidates.filter(p => currentCourtIds.includes(p.id));

  return (
    <div>
      <header className="bg-green-600 text-white shadow-md sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 py-3 flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <i className="fa-solid fa-feather text-xl"></i>
            <h1 className="font-bold text-lg tracking-wide">羽球對戰即時看板</h1>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-xs bg-green-700 px-2 py-1 rounded-full border border-green-400 flex items-center space-x-1">
              <span className="w-2 h-2 rounded-full bg-green-300"></span>
              <span>{isSynced ? '即時同步中' : '連線中'}</span>
            </span>
            <button
              onClick={copyShareLink}
              className="bg-green-700 hover:bg-green-800 text-xs px-2.5 py-1.5 rounded-lg flex items-center space-x-1 font-medium shadow-sm transition"
            >
              <i className="fa-solid fa-share-nodes"></i>
              <span>分享</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 mt-4 space-y-5">
        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 border-b border-gray-200 px-4 py-3 flex justify-between items-center">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500"></span>
              <h2 className="font-bold text-gray-700 text-base">目前賽況</h2>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  isPlaying ? 'bg-green-100 text-green-700 font-bold' : 'bg-gray-100 text-gray-500'
                }`}
              >
                {isPlaying ? `第 ${state.currentMatch.matchNumber} 場進行中` : '準備就緒'}
              </span>
            </div>
            {isPlaying && (
              <div className="flex space-x-2">
                <button
                  onClick={openSwapModal}
                  className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold px-3 py-1.5 rounded-lg transition"
                >
                  替換球員
                </button>
              </div>
            )}
          </div>

          <div className="p-5">
            {isPlaying ? (
              <div>
                <div className="bg-green-800 rounded-xl p-4 text-white relative shadow-inner">
                  <div className="grid grid-cols-2 gap-4 relative">
                    <div className="court-net"></div>

                    <div className="bg-green-900 bg-opacity-60 p-3 rounded-lg flex flex-col items-center justify-center min-h-24 border border-green-700">
                      <div className="text-xs text-green-300 font-semibold mb-1">組合 A</div>
                      <div className="text-lg md:text-xl font-black tracking-wide text-center">
                        {`${getName(state.currentMatch.teamA[0])}  &  ${getName(state.currentMatch.teamA[1])}`}
                      </div>
                    </div>

                    <div className="bg-green-900 bg-opacity-60 p-3 rounded-lg flex flex-col items-center justify-center min-h-24 border border-green-700">
                      <div className="text-xs text-green-300 font-semibold mb-1">組合 B</div>
                      <div className="text-lg md:text-xl font-black tracking-wide text-center">
                        {`${getName(state.currentMatch.teamB[0])}  &  ${getName(state.currentMatch.teamB[1])}`}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center space-x-2 text-xs text-gray-500 bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <i className="fa-solid fa-mug-hot text-yellow-500"></i>
                  <span className="font-bold">本場輪休：</span>
                  <span className="text-gray-700 font-medium">
                    {restingPlayers.length > 0 ? restingPlayers.map(p => p.name).join('、') : '無人輪休'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center">
                <i className="fa-solid fa-people-arrows text-3xl text-gray-300 mb-2"></i>
                <p className="text-gray-500 text-sm font-medium">尚未開賽，請點擊下方按鈕開始第一場</p>
              </div>
            )}

            {state.upcomingMatch && (
              <div className="mt-4 p-4 rounded-xl border border-blue-200 bg-blue-50/60">
                <div className="flex items-center space-x-2 mb-2">
                  <i className="fa-solid fa-forward text-blue-600 text-sm"></i>
                  <h3 className="text-sm font-bold text-blue-900">下一場預排陣容</h3>
                  <span className="text-[11px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">即時聯動</span>
                </div>

                <div className="bg-white rounded-lg p-3 border border-blue-100 relative shadow-sm">
                  <div className="grid grid-cols-2 gap-4 relative">
                    <div className="court-net-sub"></div>
                    <div className="text-center p-2">
                      <div className="text-[11px] text-gray-400 font-semibold mb-0.5">預定 A 組</div>
                      <div className="text-base font-bold text-gray-800">
                        {`${getName(state.upcomingMatch.teamA[0])}  &  ${getName(state.upcomingMatch.teamA[1])}`}
                      </div>
                    </div>
                    <div className="text-center p-2">
                      <div className="text-[11px] text-gray-400 font-semibold mb-0.5">預定 B 組</div>
                      <div className="text-base font-bold text-gray-800">
                        {`${getName(state.upcomingMatch.teamB[0])}  &  ${getName(state.upcomingMatch.teamB[1])}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={handleFinishAndNext}
              className={`mt-4 w-full py-3.5 rounded-xl font-bold flex items-center justify-center space-x-2 shadow-sm transition text-white ${
                isPlaying ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-green-600 hover:bg-green-700'
              }`}
            >
              <i className={`fa-solid ${isPlaying ? 'fa-forward-step' : 'fa-play'}`}></i>
              <span>{isPlaying ? '完成本場並進入下一場' : '開始第一場賽事'}</span>
            </button>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="font-bold text-gray-800 text-base">球員名冊與出勤管理</h2>
            <p className="text-xs text-gray-400">點擊左側鉛筆圖示可修改名字；點擊下方「+ 新增球員」可批次加入新成員</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-gray-400 border-b border-gray-100 pb-2">
                  <th className="py-2 font-medium pl-1">球員名稱</th>
                  <th className="py-2 font-medium text-center px-1">已出賽</th>
                  <th className="py-2 font-medium text-center px-1">連打</th>
                  <th className="py-2 font-medium text-center px-1">連休</th>
                  <th className="py-2 font-medium text-right pr-1">出勤狀態</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {players.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-6 text-center text-gray-400 text-xs">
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
                      <tr key={p.id} className="hover:bg-gray-50 transition">
                        <td className="py-2">
                          {/* 手機版最佳化：淡色鉛筆放最左側垂直對齊，防止滑動誤觸名字 */}
                          <div className="flex items-center space-x-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  title="確認改名"
                                  onClick={() => confirmUpdatePlayerName(p.id)}
                                  className="w-7 h-7 shrink-0 bg-green-600 hover:bg-green-700 active:bg-green-800 text-white rounded-md transition shadow-sm flex items-center justify-center"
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
                                  className="w-24 sm:w-32 font-bold text-gray-800 px-2 py-1 rounded-md border border-green-500 bg-white ring-2 ring-green-100 focus:outline-none transition"
                                />
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  title="修改名字"
                                  onClick={() => startEditingPlayer(p)}
                                  className="w-7 h-7 shrink-0 text-gray-300 hover:text-green-600 active:bg-green-50 rounded-md transition flex items-center justify-center"
                                >
                                  <i className="fa-solid fa-pen text-[11px]"></i>
                                </button>
                                <span className="font-bold text-gray-800 py-1 max-w-[96px] sm:max-w-[140px] truncate select-none">
                                  {p.name}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-2 text-center font-bold text-green-600 px-1">{realPlayed}</td>
                        <td className="py-2 text-center px-1">
                          {realCPlay > 0 ? (
                            <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full text-xs">
                              {realCPlay}
                            </span>
                          ) : (
                            <span className="text-gray-300">0</span>
                          )}
                        </td>
                        <td className="py-2 text-center px-1">
                          {realCRest > 0 ? (
                            <span className="bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full text-xs">
                              {realCRest}
                            </span>
                          ) : (
                            <span className="text-gray-300">0</span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <select
                            value={p.status}
                            onChange={(e) => changePlayerStatus(p.id, e.target.value)}
                            className={`text-xs font-bold px-2 py-1 rounded-lg border focus:outline-none ${
                              isActive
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

          <div className="mt-3 pt-3 border-t border-dashed border-gray-200">
            {!showAddBox ? (
              <button
                type="button"
                onClick={openBatchAddBox}
                className="w-full py-2.5 rounded-xl border-2 border-dashed border-green-300 hover:border-green-500 hover:bg-green-50 text-green-700 text-xs font-bold flex items-center justify-center space-x-1.5 transition"
              >
                <i className="fa-solid fa-plus"></i>
                <span>新增球員（批次輸入）</span>
              </button>
            ) : (
              <div className="p-3 bg-gray-50 rounded-xl border border-green-200">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-gray-700">批次新增球員（一行一位）：</label>
                  <span className="text-[11px] text-gray-400">將接續加在現有名單後方</span>
                </div>
                <textarea
                  ref={batchTextareaRef}
                  rows="4"
                  value={batchAddText}
                  onChange={(e) => setBatchAddText(e.target.value)}
                  placeholder={"請輸入要加入的球員名字，一行一人\n王小明\n李小美\n陳大華\n張志豪"}
                  className="w-full text-sm font-medium p-2.5 border rounded-lg focus:outline-none transition bg-white border-green-500 ring-2 ring-green-100 text-gray-800"
                ></textarea>
                <div className="mt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddBox(false);
                      setBatchAddText('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-gray-200 hover:bg-gray-300 rounded-lg transition"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchAddPlayers}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-green-600 hover:bg-green-700 rounded-lg shadow-sm flex items-center space-x-1 transition"
                  >
                    <i className="fa-solid fa-check"></i>
                    <span>確認新增</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 flex justify-between items-center text-xs">
            <span className="text-gray-400">{`在場球員: ${activePlayers.length} 人 / 總球員: ${players.length} 人`}</span>
          </div>
        </section>

        <div className="pt-1 pb-1">
          <button
            onClick={openEndSessionModal}
            className="w-full bg-red-600 hover:bg-red-700 active:bg-red-800 text-white py-3.5 rounded-2xl font-bold flex items-center justify-center space-x-2 shadow-md transition active:scale-[0.99]"
          >
            <i className="fa-solid fa-circle-stop text-lg text-white"></i>
            <span className="text-base tracking-wide">完成所有比賽 (清空結算)</span>
          </button>
        </div>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center space-x-2">
              <i className="fa-solid fa-clock-rotate-left text-green-600"></i>
              <h2 className="font-bold text-gray-800 text-base">已對戰組合紀錄</h2>
            </div>
            <span className="text-xs text-gray-400">{`共 ${sortedHistory.length} 場`}</span>
          </div>

          <div className="space-y-2">
            {sortedHistory.length === 0 ? (
              <div className="py-6 text-center text-gray-400 text-xs">尚無任何已完成的對戰紀錄</div>
            ) : (
              sortedHistory.map((h, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center space-x-2">
                    <span className="bg-gray-200 text-gray-700 font-bold px-2 py-0.5 rounded-md text-[11px]">
                      第 {h.matchNumber} 場
                    </span>
                    <span className="text-gray-400 text-[11px]">{h.time}</span>
                  </div>
                  <div className="font-bold text-gray-800">
                    <span className="text-green-700">{h.teamANames.join(' & ')}</span>
                    <span className="mx-2 text-gray-400 font-normal">VS</span>
                    <span className="text-blue-700">{h.teamBNames.join(' & ')}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      {showSwapModal && isPlaying && (
        <div className="fixed inset-0 bg-black bg-opacity-40 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl">
            <h3 className="text-base font-bold text-gray-800 mb-2">替換 / 調整場上球員</h3>
            <p className="text-xs text-gray-500 mb-4 leading-relaxed">
              可選擇換上<strong>場下休息</strong>球員，或直接與<strong>場上其他球員</strong>對調位置打亂搭檔（不會提前結算場次）：
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-500 block mb-1">換下 / 調整（目前場上 4 人）：</label>
                <select
                  value={swapOutId}
                  onChange={(e) => handleSwapOutChange(e.target.value)}
                  className="w-full text-sm p-2 rounded-lg border border-gray-300 bg-white"
                >
                  {swapOutOptions.map((p) => {
                    const teamLabel = state.currentMatch.teamA.includes(p.id) ? '組合 A' : '組合 B';
                    return (
                      <option key={p.id} value={p.id}>
                        {`${p.name}（目前：${teamLabel}）`}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 block mb-1">換上 / 對調（其餘在場球員）：</label>
                <select
                  value={swapInId}
                  onChange={(e) => setSwapInId(e.target.value)}
                  className="w-full text-sm p-2 rounded-lg border border-gray-300 bg-white"
                >
                  {benchCandidates.length > 0 && (
                    <optgroup label="場下休息球員（替換上場）">
                      {benchCandidates.map((p) => (
                        <option key={p.id} value={p.id}>
                          {`${p.name}（場下休息）`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {courtCandidates.length > 0 && (
                    <optgroup label="場上其他球員（互換位置 / 換搭檔）">
                      {courtCandidates.map((p) => {
                        const teamLabel = state.currentMatch.teamA.includes(p.id) ? '組合 A' : '組合 B';
                        return (
                          <option key={p.id} value={p.id}>
                            {`${p.name}（場上互換 - ${teamLabel}）`}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            <div className="mt-5 flex justify-end space-x-2">
              <button
                onClick={() => setShowSwapModal(false)}
                className="px-3 py-1.5 text-xs font-semibold text-gray-500 bg-gray-100 rounded-lg"
              >
                取消
              </button>
              <button
                onClick={confirmSwap}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-green-600 rounded-lg hover:bg-green-700"
              >
                確認替換並聯動預排
              </button>
            </div>
          </div>
        </div>
      )}

      {showEndModal && (
        <div className="fixed inset-0 bg-black bg-opacity-40 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xs rounded-2xl p-5 shadow-2xl text-center">
            <i className="fa-solid fa-flag-checkered text-red-500 text-3xl mb-2"></i>
            <h3 className="text-base font-bold text-gray-800">結束並完成所有比賽？</h3>
            <p className="text-xs text-gray-500 mt-2 mb-4 leading-relaxed">
              確認後將代表今日打球活動結束，<br />
              <span className="text-red-600 font-bold">球員名冊、場上賽況與對戰紀錄</span>將全數清空。
            </p>
            <div className="flex justify-center space-x-2">
              <button
                onClick={executeEndAllMatches}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 active:bg-green-800 rounded-lg shadow-sm transition"
              >
                確認全部清空
              </button>
              <button
                onClick={() => setShowEndModal(false)}
                className="px-4 py-1.5 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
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