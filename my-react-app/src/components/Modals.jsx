/**
 * 替換場上球員彈窗（手機與桌面版皆置中顯示）
 * - 支援與場下休息球員互換上場
 * - 支援與對面隊伍球員拆夥重組搭檔
 */
export function SwapPlayerModal({
  isOpen,
  isDark,
  isPlaying,
  currentMatch,
  currentCourtIds,
  activePlayers,
  swapOutId,
  getName,
  onClose,
  onConfirmSwap,
}) {
  if (!isOpen || !isPlaying || !currentMatch) return null;

  const benchCandidates = activePlayers.filter(
    (p) => !currentCourtIds.includes(p.id)
  );
  const isSwapOutTeamA = currentMatch.teamA.includes(swapOutId);
  const oppositeTeamIds = isSwapOutTeamA
    ? currentMatch.teamB
    : currentMatch.teamA;
  const courtCandidates = activePlayers.filter((p) =>
    oppositeTeamIds.includes(p.id)
  );

  return (
    <div
      className={`fixed inset-0 bg-black z-50 flex items-center justify-center p-4 ${
        isDark ? 'bg-opacity-70' : 'bg-opacity-40'
      }`}
    >
      <div
        className={`border w-full max-w-sm rounded-2xl p-5 shadow-2xl max-h-[85vh] overflow-y-auto ${
          isDark
            ? 'bg-gray-800 border-gray-700 text-gray-100'
            : 'bg-white border-gray-200 text-gray-800'
        }`}
      >
        <div className="flex justify-between items-center mb-3 pb-3 border-b border-gray-700 border-opacity-50">
          <div className="flex items-center space-x-2 min-w-0">
            <span
              className={`text-xs font-semibold shrink-0 ${
                isDark ? 'text-gray-400' : 'text-gray-500'
              }`}
            >
              替換球員：
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-md shrink-0 ${
                isDark
                  ? isSwapOutTeamA
                    ? 'bg-blue-900 text-blue-300 border border-blue-600'
                    : 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                  : isSwapOutTeamA
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-yellow-100 text-yellow-800'
              }`}
            >
              {isSwapOutTeamA ? '組合 A' : '組合 B'}
            </span>
            <span
              className={`text-base font-black truncate ${
                isDark ? 'text-white' : 'text-gray-900'
              }`}
            >
              {getName(swapOutId)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ml-2 ${
              isDark
                ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
          >
            <i className="fa-solid fa-xmark text-xs"></i>
          </button>
        </div>

        <div>
          <label
            className={`text-xs font-semibold block mb-2 ${
              isDark ? 'text-gray-400' : 'text-gray-500'
            }`}
          >
            點擊一位對象立即替換（自動連動預排）：
          </label>

          {benchCandidates.length > 0 && (
            <div className="mb-3">
              <div
                className={`text-[11px] font-bold mb-1.5 ${
                  isDark ? 'text-green-400' : 'text-green-700'
                }`}
              >
                場下休息球員（換上場）：
              </div>
              <div className="grid grid-cols-2 gap-2">
                {benchCandidates.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onConfirmSwap(p.id)}
                    className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition ${
                      isDark
                        ? 'border-green-700 bg-gray-900 hover:bg-green-900 hover:bg-opacity-40'
                        : 'border-green-200 bg-green-50 hover:bg-green-100'
                    }`}
                  >
                    <span
                      className={`text-sm font-bold truncate ${
                        isDark ? 'text-gray-100' : 'text-gray-800'
                      }`}
                    >
                      {p.name}
                    </span>
                    <span
                      className={`text-[10px] font-semibold shrink-0 ml-1 ${
                        isDark ? 'text-green-400' : 'text-green-700'
                      }`}
                    >
                      上場 ⇄
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {courtCandidates.length > 0 && (
            <div>
              <div
                className={`text-[11px] font-bold mb-1.5 ${
                  isDark ? 'text-gray-300' : 'text-gray-700'
                }`}
              >
                對面隊伍球員（拆夥重組搭檔）：
              </div>
              <div className="grid grid-cols-2 gap-2">
                {courtCandidates.map((p) => {
                  const isTeamA = currentMatch.teamA.includes(p.id);
                  const teamLabel = isTeamA ? 'A組' : 'B組';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onConfirmSwap(p.id)}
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
                      <span
                        className={`text-sm font-bold truncate ${
                          isDark ? 'text-gray-100' : 'text-gray-800'
                        }`}
                      >
                        {p.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ml-1 ${
                          isDark
                            ? isTeamA
                              ? 'text-blue-400'
                              : 'text-yellow-400'
                            : isTeamA
                              ? 'text-blue-700'
                              : 'text-yellow-800'
                        }`}
                      >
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
  );
}

/**
 * 清空結算確認彈窗（防誤觸全部重置）
 */
export function EndSessionModal({ isOpen, isDark, onClose, onConfirmEnd }) {
  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 bg-black z-50 flex items-center justify-center p-4 ${
        isDark ? 'bg-opacity-70' : 'bg-opacity-40'
      }`}
    >
      <div
        className={`border w-full max-w-xs rounded-2xl p-5 shadow-2xl text-center ${
          isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`}
      >
        <i
          className={`fa-solid fa-flag-checkered text-3xl mb-2 ${
            isDark ? 'text-red-400' : 'text-red-500'
          }`}
        ></i>
        <h3
          className={`text-base font-bold ${
            isDark ? 'text-white' : 'text-gray-800'
          }`}
        >
          結束並完成所有比賽？
        </h3>
        <p
          className={`text-xs mt-2 mb-4 leading-relaxed ${
            isDark ? 'text-gray-400' : 'text-gray-500'
          }`}
        >
          確認後將代表今日打球活動結束，
          <br />
          <span
            className={`font-bold ${isDark ? 'text-red-400' : 'text-red-600'}`}
          >
            球員名冊、場上賽況與對戰紀錄
          </span>
          將全數清空。
        </p>
        <div className="flex justify-center space-x-2">
          <button
            onClick={onConfirmEnd}
            className="px-4 py-1.5 text-xs font-bold text-gray-900 bg-green-500 hover:bg-green-400 rounded-lg shadow-sm transition"
          >
            確認全部清空
          </button>
          <button
            onClick={onClose}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition ${
              isDark
                ? 'text-gray-300 bg-gray-700 hover:bg-gray-600'
                : 'text-gray-600 bg-gray-100 hover:bg-gray-200'
            }`}
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
