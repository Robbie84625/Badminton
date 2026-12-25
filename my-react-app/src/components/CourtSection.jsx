import { useEffect, useState } from 'react';

// 上下翻牌 / 滾動切換名字元件
function RollingName({ name, className = '' }) {
  const [displayName, setDisplayName] = useState(name);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'out' | 'in'

  useEffect(() => {
    if (name === displayName) return;

    // 1. 舊名字往上滑出並淡出
    setPhase('out');

    const outTimer = setTimeout(() => {
      // 2. 換成新名字，先瞬移到下方準備
      setDisplayName(name);
      setPhase('in');

      // 3. 下一幀開始滑回原位並淡入
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setPhase('idle');
        });
      });
    }, 160);

    return () => clearTimeout(outTimer);
  }, [name, displayName]);

  const animClass =
    phase === 'out'
      ? '-translate-y-full opacity-0 transition-all duration-150 ease-in'
      : phase === 'in'
        ? 'translate-y-full opacity-0 transition-none'
        : 'translate-y-0 opacity-100 transition-all duration-250 ease-out';

  return (
    <span className="inline-block overflow-hidden align-bottom max-w-full">
      <span className={`inline-block transform ${animClass} ${className}`}>
        {displayName}
      </span>
    </span>
  );
}

/**
 * 賽場主卡片元件
 * - 目前賽況（電競藍 vs 輝煌金黃雙欄名牌）
 * - 本場輪休名單
 * - 下一場預排陣容（雙欄預定 A/B 組）
 * - 開始第一場 / 完成本場並進入下一場按鈕
 */
export default function CourtSection({
  isDark,
  isPlaying,
  currentMatch,
  upcomingMatch,
  restingPlayers,
  getName,
  onOpenSwapModal,
  onFinishAndNext,
}) {
  return (
    <section
      className={`rounded-2xl overflow-hidden transition-colors duration-200 ${
        isDark
          ? 'bg-gray-800 shadow-lg border border-gray-700'
          : 'bg-white shadow-sm border border-gray-200'
      }`}
    >
      <div
        className={`px-4 py-3 flex justify-between items-center border-b ${
          isDark
            ? 'bg-gray-900 bg-opacity-50 border-gray-700'
            : 'bg-gray-50 border-gray-200'
        }`}
      >
        <div className="flex items-center space-x-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isDark ? 'bg-green-400' : 'bg-green-500'
            }`}
          ></span>
          <h2
            className={`font-bold text-base ${
              isDark ? 'text-gray-100' : 'text-gray-700'
            }`}
          >
            目前賽況
          </h2>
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
            {isPlaying ? `第 ${currentMatch.matchNumber} 場進行中` : '準備就緒'}
          </span>
        </div>
      </div>

      <div className="p-5">
        {isPlaying ? (
          <div>
            {/* 賽場主視覺：電競藍 vs 輝煌金黃（扁平化現代質感） */}
            <div
              className={`rounded-2xl p-3.5 sm:p-4 relative border transition-colors duration-200 ${
                isDark
                  ? 'bg-gray-900 text-white shadow-inner border-gray-700'
                  : 'bg-gray-100 text-gray-800 border-gray-200'
              }`}
            >
              <div className="grid grid-cols-2 gap-3 sm:gap-4 relative">
                <div className={isDark ? 'court-net' : 'court-net-sub'}></div>

                {/* 組合 A：電競藍 */}
                <div
                  className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                    isDark
                      ? 'bg-gray-800 border-blue-800'
                      : 'bg-white border-blue-200 shadow-sm'
                  }`}
                >
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2.5 ${
                      isDark
                        ? 'bg-blue-900 text-blue-300 border border-blue-600'
                        : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    組合 A
                  </span>
                  <div className="w-full space-y-2.5">
                    {currentMatch.teamA.map((pid, idx) => (
                      <button
                        key={`current-A-${idx}`}
                        type="button"
                        onClick={() => onOpenSwapModal(pid)}
                        className="w-full py-3 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white border border-blue-500 shadow-sm flex items-center justify-center transition-colors duration-150"
                      >
                        <RollingName
                          name={getName(pid)}
                          className="text-base sm:text-lg font-extrabold tracking-wide truncate"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* 組合 B：電競輝煌金黃 */}
                <div
                  className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                    isDark
                      ? 'bg-gray-800 border-yellow-700'
                      : 'bg-white border-yellow-300 shadow-sm'
                  }`}
                >
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2.5 ${
                      isDark
                        ? 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                        : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    組合 B
                  </span>
                  <div className="w-full space-y-2.5">
                    {currentMatch.teamB.map((pid, idx) => (
                      <button
                        key={`current-B-${idx}`}
                        type="button"
                        onClick={() => onOpenSwapModal(pid)}
                        className="w-full py-3 px-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 active:bg-yellow-500 text-gray-900 border border-yellow-300 shadow-sm flex items-center justify-center transition-colors duration-150"
                      >
                        <RollingName
                          name={getName(pid)}
                          className="text-base sm:text-lg font-extrabold tracking-wide truncate"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className={`mt-3 text-center text-[11px] flex items-center justify-center space-x-1 ${
                  isDark ? 'text-gray-400' : 'text-gray-500'
                }`}
              >
                <i
                  className={`fa-regular fa-hand-pointer ${
                    isDark ? 'text-gray-300' : 'text-gray-600'
                  }`}
                ></i>
                <span>點擊球員按鈕即可替換或與對面換搭檔</span>
              </div>
            </div>

            {/* 本場輪休列 */}
            <div
              className={`mt-3 flex items-center space-x-2 text-xs p-2.5 rounded-lg border ${
                isDark
                  ? 'text-gray-400 bg-gray-900 border-gray-700'
                  : 'text-gray-600 bg-gray-50 border-gray-200'
              }`}
            >
              <i
                className={`fa-solid fa-mug-hot ${
                  isDark ? 'text-yellow-400' : 'text-yellow-500'
                }`}
              ></i>
              <span
                className={`font-bold ${
                  isDark ? 'text-gray-300' : 'text-gray-700'
                }`}
              >
                本場輪休：
              </span>
              <span
                className={`font-medium ${
                  isDark ? 'text-gray-200' : 'text-gray-800'
                }`}
              >
                {restingPlayers.length > 0
                  ? restingPlayers.map((p) => p.name).join('、')
                  : '無人輪休'}
              </span>
            </div>
          </div>
        ) : (
          <div className="py-10 text-center">
            <i
              className={`fa-solid fa-people-arrows text-3xl mb-2 ${
                isDark ? 'text-gray-600' : 'text-gray-300'
              }`}
            ></i>
            <p
              className={`text-sm font-medium ${
                isDark ? 'text-gray-400' : 'text-gray-500'
              }`}
            >
              尚未開賽，請點擊下方按鈕開始第一場
            </p>
          </div>
        )}

        {/* 下一場預排陣容（雙欄分上下排列，與上方賽況視覺對齊） */}
        {upcomingMatch && (
          <div
            className={`mt-4 p-3.5 sm:p-4 rounded-2xl border ${
              isDark
                ? 'border-indigo-800 bg-gray-900'
                : 'border-blue-200 bg-blue-50 bg-opacity-60'
            }`}
          >
            <div className="flex items-center space-x-2 mb-2.5">
              <i
                className={`fa-solid fa-forward text-sm ${
                  isDark ? 'text-indigo-400' : 'text-blue-600'
                }`}
              ></i>
              <h3
                className={`text-sm font-bold ${
                  isDark ? 'text-indigo-300' : 'text-blue-900'
                }`}
              >
                下一場預排陣容
              </h3>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full font-medium border ${
                  isDark
                    ? 'bg-indigo-900 text-indigo-200 border-indigo-700'
                    : 'bg-blue-100 text-blue-700 border-blue-200'
                }`}
              >
                即時聯動
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4 relative">
              <div className={isDark ? 'court-net' : 'court-net-sub'}></div>

              {/* 預定 A 組 */}
              <div
                className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                  isDark
                    ? 'bg-gray-800 border-blue-900'
                    : 'bg-white border-blue-200 shadow-sm'
                }`}
              >
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2 ${
                    isDark
                      ? 'bg-blue-900 bg-opacity-60 text-blue-300 border border-blue-700'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  預定 A 組
                </span>
                <div className="w-full space-y-1.5">
                  {upcomingMatch.teamA.map((pid, idx) => (
                    <div
                      key={`upcoming-A-${idx}`}
                      className={`w-full py-2 px-2.5 rounded-lg text-center border ${
                        isDark
                          ? 'bg-gray-900 text-blue-300 border-blue-800'
                          : 'bg-blue-50 text-blue-900 border-blue-200'
                      }`}
                    >
                      <RollingName
                        name={getName(pid)}
                        className="text-sm sm:text-base font-bold tracking-wide truncate block"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 預定 B 組 */}
              <div
                className={`p-2.5 sm:p-3 rounded-xl flex flex-col items-center justify-center border ${
                  isDark
                    ? 'bg-gray-800 border-yellow-800'
                    : 'bg-white border-yellow-300 shadow-sm'
                }`}
              >
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full tracking-wider mb-2 ${
                    isDark
                      ? 'bg-yellow-900 bg-opacity-60 text-yellow-300 border border-yellow-700'
                      : 'bg-yellow-100 text-yellow-800'
                  }`}
                >
                  預定 B 組
                </span>
                <div className="w-full space-y-1.5">
                  {upcomingMatch.teamB.map((pid, idx) => (
                    <div
                      key={`upcoming-B-${idx}`}
                      className={`w-full py-2 px-2.5 rounded-lg text-center border ${
                        isDark
                          ? 'bg-gray-900 text-yellow-300 border-yellow-800'
                          : 'bg-yellow-50 text-yellow-900 border-yellow-200'
                      }`}
                    >
                      <RollingName
                        name={getName(pid)}
                        className="text-sm sm:text-base font-bold tracking-wide truncate block"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 主行動按鈕 */}
        <button
          onClick={onFinishAndNext}
          className={`mt-4 w-full py-3.5 rounded-xl font-bold flex items-center justify-center space-x-2 shadow-lg transition ${
            isPlaying
              ? 'bg-green-500 hover:bg-green-400 text-gray-900'
              : 'bg-green-600 hover:bg-green-500 text-white'
          }`}
        >
          <i
            className={`fa-solid ${isPlaying ? 'fa-forward-step' : 'fa-play'}`}
          ></i>
          <span>{isPlaying ? '完成本場並進入下一場' : '開始第一場賽事'}</span>
        </button>
      </div>
    </section>
  );
}