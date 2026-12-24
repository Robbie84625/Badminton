import { useState, useEffect } from 'react';
import './App.css';
import { useBadmintonRoom } from './hooks/useBadmintonRoom';
import { ensureDefaultSession } from './services/supabaseService';
import HeaderBar from './components/HeaderBar';
import CourtSection from './components/CourtSection';
import RosterSection from './components/RosterSection';
import HistorySection from './components/HistorySection';
import { SwapPlayerModal, EndSessionModal } from './components/Modals';

function App() {
  const [roomId, setRoomId] = useState(() => {
    const hash = window.location.hash.replace('#', '');
    return hash || '';
  });

  // 啟動時檢查網址 hash，沒有有效場次 UUID 就由程式自動在 Supabase 建立一間
  useEffect(() => {
    let active = true;
    const hash = window.location.hash.replace('#', '');

    ensureDefaultSession(hash)
      .then((validId) => {
        if (!active) return;
        if (window.location.hash !== `#${validId}`) {
          window.location.hash = validId;
        }
        setRoomId(validId);
      })
      .catch((err) => {
        console.error('初始化房間失敗:', err);
      });

    return () => {
      active = false;
    };
  }, []);

  // 等待房間 ID 準備好之前，先顯示簡單載入畫面，避免拿空字串去查 Supabase
  if (!roomId) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-gray-900 text-gray-200">
        正在準備房間...
      </div>
    );
  }

  return <BadmintonBoard roomId={roomId} />;
}

function BadmintonBoard({ roomId }) {
  const {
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
  } = useBadmintonRoom(roomId);

  const [showSwapModal, setShowSwapModal] = useState(false);
  const [swapOutId, setSwapOutId] = useState('');
  const [showEndModal, setShowEndModal] = useState(false);
  const [rosterResetKey, setRosterResetKey] = useState(0);

  const handleOpenSwapModal = (targetPlayerId) => {
    if (!state.currentMatch || !targetPlayerId) return;
    if (activePlayers.length <= 1) {
      alert('目前沒有其他在場球員可供替換或調整！');
      return;
    }

    setSwapOutId(targetPlayerId);
    setShowSwapModal(true);
  };

  const handleConfirmSwap = (targetInId) => {
    swapPlayer(swapOutId, targetInId, () => {
      setShowSwapModal(false);
    });
  };

  const handleConfirmEndAllMatches = () => {
    endAllMatches(() => {
      setRosterResetKey((prev) => prev + 1);
      setShowEndModal(false);
    });
  };

  return (
    <div
      className={`min-h-screen w-full pb-6 relative transition-colors duration-200 ${
        isDark ? 'text-gray-100' : 'text-gray-800'
      }`}
    >
      <div
        style={{ zIndex: -1 }}
        className={`fixed inset-0 transition-colors duration-200 ${
          isDark ? 'bg-gray-900' : 'bg-gray-100'
        }`}
      ></div>

      <HeaderBar
        isDark={isDark}
        isSynced={isSynced}
        onToggleTheme={toggleTheme}
        onCopyShareLink={copyShareLink}
      />

      <main className="max-w-4xl w-full mx-auto px-4 mt-4 space-y-5">
        <CourtSection
          isDark={isDark}
          isPlaying={isPlaying}
          currentMatch={state.currentMatch}
          upcomingMatch={state.upcomingMatch}
          restingPlayers={restingPlayers}
          getName={getName}
          onOpenSwapModal={handleOpenSwapModal}
          onFinishAndNext={finishAndNextMatch}
        />

        <RosterSection
          key={rosterResetKey}
          isDark={isDark}
          players={players}
          activePlayers={activePlayers}
          playerStatsMap={playerStatsMap}
          onBatchAddPlayers={batchAddPlayers}
          onUpdatePlayerName={updatePlayerName}
          onChangePlayerStatus={changePlayerStatus}
        />

        <div className="pt-1 pb-1">
          <button
            onClick={() => setShowEndModal(true)}
            className="w-full bg-red-600 hover:bg-red-500 active:bg-red-700 text-white py-3.5 rounded-2xl font-bold flex items-center justify-center space-x-2 shadow-lg transition active:scale-[0.99]"
          >
            <i className="fa-solid fa-circle-stop text-lg text-white"></i>
            <span className="text-base tracking-wide">
              完成所有比賽 (清空結算)
            </span>
          </button>
        </div>

        <HistorySection isDark={isDark} sortedHistory={sortedHistory} />
      </main>

      <SwapPlayerModal
        isOpen={showSwapModal}
        isDark={isDark}
        isPlaying={isPlaying}
        currentMatch={state.currentMatch}
        currentCourtIds={currentCourtIds}
        activePlayers={activePlayers}
        swapOutId={swapOutId}
        getName={getName}
        onClose={() => setShowSwapModal(false)}
        onConfirmSwap={handleConfirmSwap}
      />

      <EndSessionModal
        isOpen={showEndModal}
        isDark={isDark}
        onClose={() => setShowEndModal(false)}
        onConfirmEnd={handleConfirmEndAllMatches}
      />
    </div>
  );
}

export default App;