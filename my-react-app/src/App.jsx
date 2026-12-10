import { useState } from 'react';
import './App.css';
import { useBadmintonRoom } from './hooks/useBadmintonRoom';
import HeaderBar from './components/HeaderBar';
import CourtSection from './components/CourtSection';
import RosterSection from './components/RosterSection';
import HistorySection from './components/HistorySection';
import { SwapPlayerModal, EndSessionModal } from './components/Modals';

/**
 * 羽球對戰即時看板 - 主裝配元件
 * 負責串接 useBadmintonRoom 狀態邏輯與各個畫面區塊元件
 */
function App() {
  const roomId = window.location.hash.replace('#', '') || 'main-court';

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
      {/* 固定鋪滿全螢幕的背景底層，杜絕手機版底部露白 */}
      <div
        style={{ zIndex: -1 }}
        className={`fixed inset-0 transition-colors duration-200 ${
          isDark ? 'bg-gray-900' : 'bg-gray-100'
        }`}
      ></div>

      {/* 頂部導覽列 */}
      <HeaderBar
        isDark={isDark}
        isSynced={isSynced}
        onToggleTheme={toggleTheme}
        onCopyShareLink={copyShareLink}
      />

      <main className="max-w-4xl w-full mx-auto px-4 mt-4 space-y-5">
        {/* 目前賽況卡片 */}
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

        {/* 球員名冊與出勤管理 */}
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

        {/* 清空結算按鈕 */}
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

        {/* 已對戰組合紀錄 */}
        <HistorySection isDark={isDark} sortedHistory={sortedHistory} />
      </main>

      {/* 替換球員彈窗 */}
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

      {/* 清空結算確認彈窗 */}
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
